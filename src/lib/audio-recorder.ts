import {
  MAX_AUDIO_RECORD_SECONDS,
  normalizeMediaMimeType,
} from "@/lib/media-helpers";

const AUDIO_FORMAT_CANDIDATES: ReadonlyArray<{
  mimeType: string;
  extension: string;
}> = [
  { mimeType: "audio/webm;codecs=opus", extension: "webm" },
  { mimeType: "audio/webm", extension: "webm" },
  { mimeType: "audio/mp4", extension: "m4a" },
  { mimeType: "audio/ogg;codecs=opus", extension: "ogg" },
  { mimeType: "audio/ogg", extension: "ogg" },
];

export interface AudioSymptomRecorderHandle {
  stop: () => void;
  cancel: () => void;
}

export interface AudioSymptomRecorderCallbacks {
  maxSeconds?: number;
  onDuration: (seconds: number) => void;
  onLevel?: (level: number) => void;
  onComplete: (file: File, durationSec: number) => void;
  onError: (message: string) => void;
}

export function isAudioRecordingSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined"
  );
}

export function pickSupportedAudioRecorderFormat(): {
  mimeType: string;
  extension: string;
} {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return { mimeType: "", extension: "webm" };
  }

  for (const candidate of AUDIO_FORMAT_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate;
      }
    } catch {
      // ignore unsupported type check error
    }
  }

  return { mimeType: "", extension: "webm" };
}

function extensionFromNormalizedMime(mime: string, fallbackExt: string): string {
  if (mime === "audio/mp4") return "m4a";
  if (mime === "audio/ogg") return "ogg";
  if (mime === "audio/mpeg" || mime === "audio/mp3") return "mp3";
  if (mime === "audio/wav") return "wav";
  if (mime === "audio/webm") return "webm";
  return fallbackExt;
}

function mapRecorderError(err: unknown): string {
  const name =
    typeof err === "object" && err !== null && "name" in err
      ? String((err as { name: unknown }).name)
      : "";

  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน กรุณาอนุญาตสิทธิ์ไมโครโฟนในเบราว์เซอร์แล้วลองใหม่ครับ";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "ไม่พบอุปกรณ์ไมโครโฟนบนเครื่องนี้ครับ";
    case "NotReadableError":
    case "TrackStartError":
      return "ไมโครโฟนถูกใช้งานโดยแอปอื่นอยู่ กรุณาปิดแอปอื่นแล้วลองใหม่อีกครั้งครับ";
    case "SecurityError":
      return "เบราว์เซอร์ไม่อนุญาตให้อัดเสียงบนการเชื่อมต่อที่ไม่ปลอดภัย (ต้องใช้ HTTPS)";
    default:
      return "ไม่สามารถเริ่มอัดเสียงได้ในขณะนี้ ลองใหม่อีกครั้งหรือแนบไฟล์เสียงจากเครื่องครับ";
  }
}

function formatTimeDigits(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}${mm}${ss}`;
}

export async function startAudioSymptomRecorder(
  callbacks: AudioSymptomRecorderCallbacks
): Promise<AudioSymptomRecorderHandle | null> {
  if (!isAudioRecordingSupported()) {
    callbacks.onError("เบราว์เซอร์นี้ไม่รองรับการอัดเสียงโดยตรง แนะนำให้อัปโหลดไฟล์เสียงแทนครับ");
    return null;
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        // Keep raw mechanical noises intact so motor hum, rattles, and clicks are not filtered out as background noise.
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true,
      },
    });
  } catch (err) {
    const errName =
      typeof err === "object" && err !== null && "name" in err
        ? String((err as { name: unknown }).name)
        : "";
    if (
      errName === "NotAllowedError" ||
      errName === "PermissionDeniedError" ||
      errName === "NotFoundError" ||
      errName === "DevicesNotFoundError" ||
      errName === "SecurityError"
    ) {
      callbacks.onError(mapRecorderError(err));
      return null;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (fallbackErr) {
      callbacks.onError(mapRecorderError(fallbackErr));
      return null;
    }
  }

  const maxSeconds = callbacks.maxSeconds ?? MAX_AUDIO_RECORD_SECONDS;
  const format = pickSupportedAudioRecorderFormat();
  let recorder: MediaRecorder;

  try {
    recorder = format.mimeType
      ? new MediaRecorder(stream, { mimeType: format.mimeType })
      : new MediaRecorder(stream);
  } catch {
    try {
      recorder = new MediaRecorder(stream);
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      callbacks.onError(mapRecorderError(err));
      return null;
    }
  }

  const chunks: BlobPart[] = [];
  const startedAt = Date.now();
  let isCancelled = false;
  let isStopped = false;
  let cleanedUp = false;

  let audioCtx: AudioContext | null = null;
  let levelTimer: ReturnType<typeof setInterval> | null = null;

  if (callbacks.onLevel) {
    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioContextCtor) {
        audioCtx = new AudioContextCtor();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        levelTimer = setInterval(() => {
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          callbacks.onLevel?.(Math.min(1, rms * 3.5));
        }, 80);
      }
    } catch {
      // Visualizer level meter is optional; recording continues cleanly without it
    }
  }

  const durationTimer = setInterval(() => {
    const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
    callbacks.onDuration(elapsedSec);
    if (elapsedSec >= maxSeconds && !isStopped) {
      stopRecording();
    }
  }, 500);

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    clearInterval(durationTimer);
    if (levelTimer) {
      clearInterval(levelTimer);
      levelTimer = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore track stop error
      }
    });
  };

  const stopRecording = () => {
    if (isStopped) return;
    isStopped = true;
    try {
      if (recorder.state !== "inactive") {
        recorder.stop();
      } else {
        cleanup();
      }
    } catch {
      cleanup();
    }
  };

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  recorder.onerror = () => {
    cleanup();
    if (!isCancelled) {
      callbacks.onError("เกิดข้อผิดพลาดระหว่างบันทึกเสียง กรุณาลองใหม่อีกครั้งครับ");
    }
  };

  recorder.onstop = () => {
    cleanup();
    if (isCancelled) return;

    const elapsedSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const rawMime = recorder.mimeType || format.mimeType || "audio/webm";
    const normalizedMime = normalizeMediaMimeType(rawMime, undefined, "audio");
    const ext = extensionFromNormalizedMime(normalizedMime, format.extension);
    const blob = new Blob(chunks, { type: normalizedMime });

    if (blob.size === 0) {
      callbacks.onError("ไม่ได้รับข้อมูลเสียง กรุณาลองอัดใหม่อีกครั้งครับ");
      return;
    }

    const fileName = `symptom-audio-${formatTimeDigits(new Date())}.${ext}`;
    const file = new File([blob], fileName, { type: normalizedMime });
    callbacks.onComplete(file, elapsedSec);
  };

  try {
    recorder.start(250);
    callbacks.onDuration(0);
  } catch (err) {
    isCancelled = true;
    cleanup();
    callbacks.onError(mapRecorderError(err));
    return null;
  }

  return {
    stop: stopRecording,
    cancel: () => {
      isCancelled = true;
      stopRecording();
    },
  };
}
