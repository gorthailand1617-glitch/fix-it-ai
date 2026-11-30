import { AttachmentKind } from "@/types/repair";

export const MAX_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024;
export const MAX_VIDEO_UPLOAD_BYTES = 50 * 1024 * 1024;
export const MAX_AUDIO_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_TEXT_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_INLINE_SINGLE_BYTES = Math.floor(1.5 * 1024 * 1024);
export const MAX_INLINE_TOTAL_BYTES = Math.floor(2.2 * 1024 * 1024);
export const MAX_BATCH_UPLOAD_BYTES = 80 * 1024 * 1024;
export const MAX_AUDIO_RECORD_SECONDS = 60;

const GEMINI_FILE_NAME_PATTERN = /^files\/[a-zA-Z0-9_-]{4,128}$/;

const MIME_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/mp3": "audio/mpeg",
  "audio/x-mp3": "audio/mpeg",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/x-aac": "audio/aac",
  "audio/x-flac": "audio/flac",
  "video/x-m4v": "video/mp4",
  "video/x-msvideo": "video/avi",
};

const EXTENSION_MIME_MAP: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  pdf: "application/pdf",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  flac: "audio/flac",
  amr: "audio/amr",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  avi: "video/avi",
  mpeg: "video/mpeg",
  mpg: "video/mpeg",
  wmv: "video/wmv",
  "3gp": "video/3gpp",
  flv: "video/x-flv",
  mkv: "video/x-matroska",
  txt: "text/plain",
  log: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
};

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/wav",
  "audio/mpeg",
  "audio/mp3",
  "audio/aiff",
  "audio/aac",
  "audio/ogg",
  "audio/flac",
  "audio/webm",
  "audio/mp4",
  "audio/amr",
  "audio/opus",
]);

const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/mpeg",
  "video/mov",
  "video/quicktime",
  "video/avi",
  "video/webm",
  "video/wmv",
  "video/x-ms-wmv",
  "video/3gpp",
  "video/x-flv",
  "video/mpg",
  "video/x-matroska",
]);

const KIND_ORDER: AttachmentKind[] = ["image", "video", "audio", "pdf", "text"];

const KIND_THAI_LABELS: Record<AttachmentKind, string> = {
  image: "รูปภาพ",
  video: "วิดีโอ",
  audio: "เสียงอาการ",
  pdf: "ไฟล์ PDF",
  text: "ไฟล์เอกสาร/Log",
};

export function getMaxBytesForKind(kind: AttachmentKind): number {
  switch (kind) {
    case "video":
      return MAX_VIDEO_UPLOAD_BYTES;
    case "audio":
      return MAX_AUDIO_UPLOAD_BYTES;
    case "pdf":
      return MAX_PDF_UPLOAD_BYTES;
    case "text":
      return MAX_TEXT_UPLOAD_BYTES;
    case "image":
    default:
      return MAX_IMAGE_UPLOAD_BYTES;
  }
}

function getFileExtension(fileName?: string): string {
  if (!fileName) return "";
  const trimmed = fileName.trim().toLowerCase();
  const dotIdx = trimmed.lastIndexOf(".");
  if (dotIdx === -1 || dotIdx === trimmed.length - 1) return "";
  return trimmed.slice(dotIdx + 1);
}

function getDefaultMimeForKind(kind?: AttachmentKind): string {
  switch (kind) {
    case "audio":
      return "audio/webm";
    case "video":
      return "video/mp4";
    case "pdf":
      return "application/pdf";
    case "text":
      return "text/plain";
    case "image":
    default:
      return "image/jpeg";
  }
}

/**
 * Strips codec parameters (e.g. `audio/webm;codecs=opus` -> `audio/webm`),
 * maps non-standard aliases, and infers MIME types from filename extensions when missing.
 */
export function normalizeMediaMimeType(
  rawMime: string,
  fileName?: string,
  kind?: AttachmentKind
): string {
  const base = rawMime.split(";")[0]?.trim().toLowerCase() || "";
  if (base && base !== "application/octet-stream") {
    return MIME_ALIASES[base] || base;
  }

  const ext = getFileExtension(fileName);
  if (ext === "webm") {
    return kind === "audio" ? "audio/webm" : "video/webm";
  }
  if (ext === "mp4") {
    return kind === "audio" ? "audio/mp4" : "video/mp4";
  }
  if (ext === "ogg") {
    return kind === "video" ? "video/webm" : "audio/ogg";
  }
  if (ext && EXTENSION_MIME_MAP[ext]) {
    return EXTENSION_MIME_MAP[ext];
  }

  return getDefaultMimeForKind(kind);
}

export function isAllowedGeminiMediaMime(
  mimeType: string,
  kind: AttachmentKind
): boolean {
  const normalized = normalizeMediaMimeType(mimeType, undefined, kind);
  switch (kind) {
    case "image":
      return ALLOWED_IMAGE_MIMES.has(normalized);
    case "audio":
      return ALLOWED_AUDIO_MIMES.has(normalized);
    case "video":
      return ALLOWED_VIDEO_MIMES.has(normalized);
    case "pdf":
      return normalized === "application/pdf";
    case "text":
    default:
      return false;
  }
}

export function isValidGeminiFileName(name: string): boolean {
  return GEMINI_FILE_NAME_PATTERN.test(name.trim());
}

export function shouldUseGeminiFileUpload(
  att: { kind: AttachmentKind; size: number },
  runningInlineBytes: number
): boolean {
  if (att.kind === "text") return false;
  if (att.kind === "video") return true;
  if (att.size > MAX_INLINE_SINGLE_BYTES) return true;
  if (runningInlineBytes + att.size > MAX_INLINE_TOTAL_BYTES) return true;
  return false;
}

export function formatMediaDuration(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return "";
  }
  const totalSeconds = Math.max(1, Math.round(seconds));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function summarizeAttachmentKinds(kinds: AttachmentKind[]): string {
  const present = new Set(kinds);
  const orderedLabels = KIND_ORDER.filter((k) => present.has(k)).map(
    (k) => KIND_THAI_LABELS[k]
  );

  if (orderedLabels.length === 0) return "ไฟล์แนบ";
  if (orderedLabels.length === 1) return orderedLabels[0];
  if (orderedLabels.length === 2) {
    return `${orderedLabels[0]} และ${orderedLabels[1]}`;
  }
  return `${orderedLabels.slice(0, -1).join(", ")} และ${
    orderedLabels[orderedLabels.length - 1]
  }`;
}

export async function extractVideoMetadata(file: File): Promise<{
  durationSec?: number;
  thumbnailDataUrl?: string;
}> {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return {};
  }

  let objectUrl: string | null = null;
  let video: HTMLVideoElement | null = null;

  try {
    objectUrl = URL.createObjectURL(file);
    video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";

    const v = video;
    const url = objectUrl;

    return await new Promise((resolve) => {
      let settled = false;
      let capturedDuration: number | undefined;

      const finish = (thumbnailDataUrl?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        v.onloadedmetadata = null;
        v.onloadeddata = null;
        v.onseeked = null;
        v.onerror = null;
        v.removeAttribute("src");
        v.load();
        resolve({
          ...(capturedDuration !== undefined
            ? { durationSec: capturedDuration }
            : {}),
          ...(thumbnailDataUrl ? { thumbnailDataUrl } : {}),
        });
      };

      const captureFrame = () => {
        try {
          const width = v.videoWidth;
          const height = v.videoHeight;
          if (!width || !height) {
            finish(undefined);
            return;
          }
          const maxDim = 320;
          const scale = Math.min(1, maxDim / Math.max(width, height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            finish(undefined);
            return;
          }
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          let dataUrl = canvas.toDataURL("image/webp", 0.72);
          if (!dataUrl.startsWith("data:image/webp")) {
            dataUrl = canvas.toDataURL("image/jpeg", 0.72);
          }
          finish(dataUrl);
        } catch {
          finish(undefined);
        }
      };

      const timer = setTimeout(() => {
        finish(undefined);
      }, 4000);

      v.onerror = () => finish(undefined);

      v.onloadedmetadata = () => {
        if (Number.isFinite(v.duration) && v.duration > 0) {
          capturedDuration = Math.max(1, Math.round(v.duration));
        }
        const seekTime =
          Number.isFinite(v.duration) && v.duration > 0.2
            ? Math.min(0.5, v.duration / 2)
            : 0;

        if (seekTime > 0) {
          v.onseeked = captureFrame;
          try {
            v.currentTime = seekTime;
          } catch {
            if (v.readyState >= 2) captureFrame();
            else v.onloadeddata = captureFrame;
          }
        } else if (v.readyState >= 2) {
          captureFrame();
        } else {
          v.onloadeddata = captureFrame;
        }
      };

      v.src = url;
    });
  } catch {
    return {};
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export async function extractAudioDuration(
  file: File
): Promise<number | undefined> {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return undefined;
  }

  let objectUrl: string | null = null;

  try {
    objectUrl = URL.createObjectURL(file);
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    const url = objectUrl;

    return await new Promise<number | undefined>((resolve) => {
      let settled = false;

      const finish = (durationSec?: number) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        audio.onloadedmetadata = null;
        audio.onerror = null;
        audio.removeAttribute("src");
        audio.load();
        resolve(durationSec);
      };

      const timer = setTimeout(() => finish(undefined), 3000);
      audio.onerror = () => finish(undefined);
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          finish(Math.max(1, Math.round(audio.duration)));
        } else {
          finish(undefined);
        }
      };

      audio.src = url;
    });
  } catch {
    return undefined;
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
