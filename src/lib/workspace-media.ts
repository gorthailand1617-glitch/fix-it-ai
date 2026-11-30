import {
  detectAttachmentKind,
  formatFileSize,
  generateId,
} from "@/lib/case-helpers";
import { compressImageFile, readFileAsDataUrl } from "@/lib/image-compress";
import {
  extractAudioDuration,
  extractVideoMetadata,
  getMaxBytesForKind,
  isAllowedGeminiMediaMime,
  MAX_BATCH_UPLOAD_BYTES,
  normalizeMediaMimeType,
  shouldUseGeminiFileUpload,
  summarizeAttachmentKinds,
} from "@/lib/media-helpers";
import { dataUrlToFile, uploadMediaToGemini } from "@/lib/media-upload";
import { AttachmentKind, FileAttachment, ToastItem } from "@/types/repair";

export const MAX_RAW_IMAGE_BYTES = 30 * 1024 * 1024;

type ToastFn = (tone: ToastItem["tone"], message: string) => void;

interface ProcessMediaState {
  existingCount: number;
  runningBatchBytes: number;
  runningInlineBytes: number;
  totalBytesSaved: number;
  rawFileMap: Map<string, File>;
  registerPreviewUrl: (file: File) => string;
  onToast: ToastFn;
}

async function processImageAttachment(
  file: File,
  indexOffset: number,
  state: ProcessMediaState
): Promise<{ attachment?: FileAttachment; stopBatch?: boolean }> {
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    state.onToast("warning", `รูปภาพ "${file.name}" มีขนาดเกิน 30 MB ครับ`);
    return {};
  }

  try {
    const compressed = await compressImageFile(file);
    const maxImageBytes = getMaxBytesForKind("image");
    if (compressed.size > maxImageBytes) {
      const maxMb = Math.round(maxImageBytes / (1024 * 1024));
      state.onToast(
        "warning",
        `รูปภาพ "${file.name}" มีขนาดเกิน ${maxMb} MB ครับ`
      );
      return {};
    }

    const normalizedImageMime = normalizeMediaMimeType(
      compressed.mimeType,
      file.name,
      "image"
    );
    if (!isAllowedGeminiMediaMime(normalizedImageMime, "image")) {
      state.onToast(
        "error",
        `รูปแบบรูปภาพ "${file.name}" (${normalizedImageMime}) ยังไม่รองรับ แนะนำ JPG, PNG หรือ WebP`
      );
      return {};
    }

    if (state.runningBatchBytes + compressed.size > MAX_BATCH_UPLOAD_BYTES) {
      state.onToast("warning", "ขนาดไฟล์รวมทั้งหมดต่อครั้งไม่ควรเกิน 80 MB ครับ");
      return { stopBatch: true };
    }

    state.runningBatchBytes += compressed.size;
    if (compressed.wasCompressed) {
      state.totalBytesSaved += Math.max(
        0,
        compressed.originalSize - compressed.size
      );
    }

    const attId = generateId("att");
    const imageName = file.name || `pasted-image-${indexOffset}.png`;
    const needsUpload = shouldUseGeminiFileUpload(
      { kind: "image", size: compressed.size },
      state.runningInlineBytes
    );

    if (needsUpload) {
      const uploadFile = dataUrlToFile(
        compressed.dataUrl,
        imageName,
        normalizedImageMime
      );
      state.rawFileMap.set(attId, uploadFile);
      return {
        attachment: {
          id: attId,
          name: imageName,
          mimeType: normalizedImageMime,
          size: compressed.size,
          kind: "image",
          previewUrl: state.registerPreviewUrl(uploadFile),
        },
      };
    }

    state.runningInlineBytes += compressed.size;
    return {
      attachment: {
        id: attId,
        name: imageName,
        mimeType: normalizedImageMime,
        size: compressed.size,
        dataUrl: compressed.dataUrl,
        kind: "image",
      },
    };
  } catch {
    state.onToast("error", `ไม่สามารถอ่านรูปภาพ "${file.name}" ได้`);
    return {};
  }
}

async function processNonImageAttachment(
  file: File,
  kind: Exclude<AttachmentKind, "image">,
  indexOffset: number,
  state: ProcessMediaState
): Promise<{ attachment?: FileAttachment; stopBatch?: boolean }> {
  const normalizedMime = normalizeMediaMimeType(file.type, file.name, kind);
  if (kind !== "text" && !isAllowedGeminiMediaMime(normalizedMime, kind)) {
    state.onToast(
      "error",
      `ไฟล์ "${file.name}" (${normalizedMime}) ยังไม่รองรับ แนะนำ MP4/MOV/WebM สำหรับวิดีโอ หรือ MP3/WAV/M4A/WebM สำหรับเสียง`
    );
    return {};
  }

  const maxKindBytes = getMaxBytesForKind(kind);
  if (file.size > maxKindBytes) {
    const maxMb = Math.round(maxKindBytes / (1024 * 1024));
    state.onToast(
      "warning",
      `ไฟล์ "${file.name}" มีขนาดเกินกำหนดสำหรับประเภทนี้ (สูงสุด ${maxMb} MB)`
    );
    return {};
  }

  if (state.runningBatchBytes + file.size > MAX_BATCH_UPLOAD_BYTES) {
    state.onToast("warning", "ขนาดไฟล์รวมทั้งหมดต่อครั้งไม่ควรเกิน 80 MB ครับ");
    return { stopBatch: true };
  }

  const attId = generateId("att");

  if (kind === "video") {
    state.runningBatchBytes += file.size;
    state.rawFileMap.set(attId, file);
    const previewUrl = state.registerPreviewUrl(file);
    const meta = await extractVideoMetadata(file);
    return {
      attachment: {
        id: attId,
        name: file.name || `video-${indexOffset}.mp4`,
        mimeType: normalizedMime,
        size: file.size,
        kind: "video",
        previewUrl,
        ...(meta.thumbnailDataUrl
          ? { thumbnailDataUrl: meta.thumbnailDataUrl }
          : {}),
        ...(meta.durationSec !== undefined
          ? { durationSec: meta.durationSec }
          : {}),
      },
    };
  }

  if (kind === "audio") {
    state.runningBatchBytes += file.size;
    state.rawFileMap.set(attId, file);
    const previewUrl = state.registerPreviewUrl(file);
    const durationSec = await extractAudioDuration(file);
    const canInline = !shouldUseGeminiFileUpload(
      { kind: "audio", size: file.size },
      state.runningInlineBytes
    );

    let dataUrl: string | undefined;
    if (canInline) {
      try {
        dataUrl = await readFileAsDataUrl(file);
        state.runningInlineBytes += file.size;
      } catch {
        dataUrl = undefined;
      }
    }

    return {
      attachment: {
        id: attId,
        name: file.name || `audio-${indexOffset}.webm`,
        mimeType: normalizedMime,
        size: file.size,
        kind: "audio",
        previewUrl,
        ...(dataUrl ? { dataUrl } : {}),
        ...(durationSec !== undefined ? { durationSec } : {}),
      },
    };
  }

  if (kind === "pdf") {
    state.runningBatchBytes += file.size;
    const canInline = !shouldUseGeminiFileUpload(
      { kind: "pdf", size: file.size },
      state.runningInlineBytes
    );
    if (!canInline) {
      state.rawFileMap.set(attId, file);
      return {
        attachment: {
          id: attId,
          name: file.name,
          mimeType: normalizedMime,
          size: file.size,
          kind: "pdf",
        },
      };
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      state.runningInlineBytes += file.size;
      return {
        attachment: {
          id: attId,
          name: file.name,
          mimeType: normalizedMime,
          size: file.size,
          dataUrl,
          kind: "pdf",
        },
      };
    } catch {
      state.onToast("error", `ไม่สามารถอ่านไฟล์ "${file.name}" ได้`);
      return {};
    }
  }

  // Text / Log files
  try {
    const dataUrl = await readFileAsDataUrl(file);
    state.runningBatchBytes += file.size;
    return {
      attachment: {
        id: attId,
        name: file.name,
        mimeType: normalizedMime,
        size: file.size,
        dataUrl,
        kind: "text",
      },
    };
  } catch {
    state.onToast("error", `ไม่สามารถอ่านไฟล์ "${file.name}" ได้`);
    return {};
  }
}

export async function processIncomingFiles(params: {
  files: FileList | File[];
  existingAttachments: FileAttachment[];
  rawFileMap: Map<string, File>;
  registerPreviewUrl: (file: File) => string;
  onToast: ToastFn;
}): Promise<FileAttachment[]> {
  const {
    files,
    existingAttachments,
    rawFileMap,
    registerPreviewUrl,
    onToast,
  } = params;
  const fileArray = Array.from(files);
  if (fileArray.length === 0) return [];

  const remainingSlots = 6 - existingAttachments.length;
  if (remainingSlots <= 0) {
    onToast("warning", "แนบได้สูงสุด 6 ไฟล์ต่อครั้งครับ");
    return [];
  }

  const toRead = fileArray.slice(0, remainingSlots);
  if (fileArray.length > remainingSlots) {
    onToast(
      "warning",
      `แนบได้สูงสุด 6 ไฟล์ต่อครั้ง (เลือกเพิ่มได้อีก ${remainingSlots} ไฟล์)`
    );
  }

  const state: ProcessMediaState = {
    existingCount: existingAttachments.length,
    runningBatchBytes: existingAttachments.reduce((sum, a) => sum + a.size, 0),
    runningInlineBytes: existingAttachments.reduce(
      (sum, a) => sum + (a.dataUrl ? a.size : 0),
      0
    ),
    totalBytesSaved: 0,
    rawFileMap,
    registerPreviewUrl,
    onToast,
  };

  const newAttachments: FileAttachment[] = [];

  for (const file of toRead) {
    const kind = detectAttachmentKind(file);
    if (!kind) {
      onToast(
        "error",
        `ไม่รองรับไฟล์ "${file.name}" ครับ รองรับ: รูปภาพ, วิดีโอ, เสียง, PDF และไฟล์ข้อความ/Log`
      );
      continue;
    }

    const indexOffset = state.existingCount + newAttachments.length + 1;
    const outcome =
      kind === "image"
        ? await processImageAttachment(file, indexOffset, state)
        : await processNonImageAttachment(file, kind, indexOffset, state);

    if (outcome.attachment) {
      newAttachments.push(outcome.attachment);
    }
    if (outcome.stopBatch) {
      break;
    }
  }

  if (state.totalBytesSaved >= 500 * 1024) {
    onToast(
      "info",
      `บีบอัดรูปภาพอัตโนมัติ ช่วยประหยัดขนาดไฟล์ ${formatFileSize(
        state.totalBytesSaved
      )}`
    );
  }

  return newAttachments;
}

export async function prepareAttachmentsForDiagnosis(params: {
  attachments: FileAttachment[];
  rawFileMap: Map<string, File>;
  signal: AbortSignal;
  onUploadProgress: (message: string) => void;
  onAttachmentsUpdated: (snapshot: FileAttachment[]) => void;
}): Promise<FileAttachment[]> {
  const {
    attachments,
    rawFileMap,
    signal,
    onUploadProgress,
    onAttachmentsUpdated,
  } = params;
  const resolvedAttachments: FileAttachment[] = [...attachments];

  for (let i = 0; i < resolvedAttachments.length; i++) {
    const att = resolvedAttachments[i];
    const needsGeminiUpload =
      att.kind !== "text" &&
      !att.geminiFileName &&
      (!att.dataUrl || att.kind === "video");

    if (!needsGeminiUpload) continue;

    const rawFile =
      (att.id ? rawFileMap.get(att.id) : undefined) ??
      (att.dataUrl
        ? dataUrlToFile(att.dataUrl, att.name, att.mimeType)
        : undefined);

    if (!rawFile) {
      throw new Error(
        `ไฟล์ "${att.name}" ไม่พบข้อมูลต้นฉบับหลังโหลดหน้าใหม่ กรุณาแนบไฟล์ใหม่อีกครั้งครับ`
      );
    }

    const kindLabel = summarizeAttachmentKinds([att.kind]);
    onUploadProgress(`กำลังอัปโหลด${kindLabel} (${att.name})... 0%`);

    const uploaded = await uploadMediaToGemini({
      file: rawFile,
      kind: att.kind,
      signal,
      onProgress: (percent) => {
        onUploadProgress(`กำลังอัปโหลด${kindLabel} (${att.name})... ${percent}%`);
      },
    });

    if (uploaded.geminiFileName) {
      resolvedAttachments[i] = {
        ...att,
        mimeType: uploaded.mimeType,
        geminiFileName: uploaded.geminiFileName,
      };
      onAttachmentsUpdated([...resolvedAttachments]);
    }
  }

  return resolvedAttachments.map((att) => {
    const { previewUrl: _p, thumbnailDataUrl: _t, dataUrl, ...rest } = att;
    void _p;
    void _t;
    return {
      ...rest,
      ...(!att.geminiFileName && dataUrl ? { dataUrl } : {}),
    };
  });
}
