import {
  isValidGeminiFileName,
  normalizeMediaMimeType,
} from "@/lib/media-helpers";
import { AttachmentKind } from "@/types/repair";

export interface UploadMediaResult {
  geminiFileName?: string;
  mimeType: string;
  demoMode?: boolean;
}

interface UploadSessionResponse {
  uploadUrl?: unknown;
  mimeType?: unknown;
  demoMode?: unknown;
  error?: unknown;
}

function uploadBlobWithProgress(params: {
  uploadUrl: string;
  file: Blob;
  mimeType: string;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}): Promise<{ name?: unknown; mimeType?: unknown }> {
  const { uploadUrl, file, mimeType, signal, onProgress } = params;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }

    const xhr = new XMLHttpRequest();
    let settled = false;

    const cleanup = () => {
      signal?.removeEventListener("abort", handleAbort);
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      xhr.abort();
      reject(new DOMException("Aborted", "AbortError"));
    };

    signal?.addEventListener("abort", handleAbort, { once: true });

    xhr.open("POST", uploadUrl, true);
    xhr.setRequestHeader("X-Goog-Upload-Command", "upload, finalize");
    xhr.setRequestHeader("X-Goog-Upload-Offset", "0");
    xhr.setRequestHeader("Content-Type", mimeType);

    xhr.upload.onprogress = (event) => {
      if (!onProgress || !event.lengthComputable || event.total <= 0) return;
      const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
      onProgress(pct);
    };

    xhr.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();

      if (xhr.status < 200 || xhr.status >= 300) {
        reject(
          new Error(
            `อัปโหลดไฟล์ไปยังระบบ AI ไม่สำเร็จ (HTTP ${xhr.status}) กรุณาลองใหม่อีกครั้ง`
          )
        );
        return;
      }

      try {
        const parsed = JSON.parse(xhr.responseText || "{}") as {
          file?: { name?: unknown; mimeType?: unknown };
        };
        if (!parsed.file || typeof parsed.file !== "object") {
          reject(new Error("ระบบอัปโหลดไม่ได้ส่งรหัสไฟล์กลับมา กรุณาลองใหม่อีกครั้ง"));
          return;
        }
        onProgress?.(100);
        resolve(parsed.file);
      } catch {
        reject(new Error("ไม่สามารถอ่านผลลัพธ์หลังอัปโหลดไฟล์ได้ กรุณาลองใหม่อีกครั้ง"));
      }
    };

    xhr.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error("การอัปโหลดไฟล์ไปยัง AI ขัดข้อง (เครือข่ายหรือการเชื่อมต่อหลุด) กรุณาลองใหม่")
      );
    };

    xhr.onabort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };

    xhr.send(file);
  });
}

export async function uploadMediaToGemini(params: {
  file: File;
  kind: AttachmentKind;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}): Promise<UploadMediaResult> {
  const { file, kind, signal, onProgress } = params;
  const normalizedMime = normalizeMediaMimeType(file.type, file.name, kind);

  const sessionRes = await fetch("/api/media/upload-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      name: file.name,
      mimeType: normalizedMime,
      size: file.size,
      kind,
    }),
  });

  const sessionData = (await sessionRes
    .json()
    .catch(() => ({}))) as UploadSessionResponse;

  if (!sessionRes.ok) {
    const errMsg =
      typeof sessionData.error === "string" && sessionData.error.trim()
        ? sessionData.error.trim()
        : `ไม่สามารถเตรียมอัปโหลดไฟล์ได้ (HTTP ${sessionRes.status})`;
    throw new Error(errMsg);
  }

  const effectiveMime =
    typeof sessionData.mimeType === "string" && sessionData.mimeType.trim()
      ? sessionData.mimeType.trim()
      : normalizedMime;

  if (sessionData.demoMode === true) {
    onProgress?.(100);
    return {
      demoMode: true,
      mimeType: effectiveMime,
    };
  }

  if (
    typeof sessionData.uploadUrl !== "string" ||
    !sessionData.uploadUrl.startsWith(
      "https://generativelanguage.googleapis.com/upload/"
    )
  ) {
    throw new Error("ไม่ได้รับลิงก์อัปโหลดไฟล์จากเซิร์ฟเวอร์");
  }

  const uploaded = await uploadBlobWithProgress({
    uploadUrl: sessionData.uploadUrl,
    file,
    mimeType: effectiveMime,
    signal,
    onProgress,
  });

  const rawName = typeof uploaded.name === "string" ? uploaded.name.trim() : "";
  if (!isValidGeminiFileName(rawName)) {
    throw new Error("รหัสไฟล์ที่อัปโหลดไม่ถูกต้อง กรุณาลองอัปโหลดใหม่อีกครั้ง");
  }

  const uploadedMime =
    typeof uploaded.mimeType === "string" && uploaded.mimeType.trim()
      ? uploaded.mimeType.trim()
      : effectiveMime;

  return {
    geminiFileName: rawName,
    mimeType: uploadedMime,
  };
}

export function dataUrlToFile(
  dataUrl: string,
  fileName: string,
  mimeType: string
): File {
  const match = dataUrl.match(/^data:([^;,]+)(?:;[^;,]+)*;base64,(.+)$/);
  if (!match) {
    throw new Error("ข้อมูลไฟล์ไม่ถูกต้อง");
  }
  const base64 = match[2];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const normalizedMime = normalizeMediaMimeType(mimeType || match[1], fileName);
  return new File([bytes], fileName || "attachment", { type: normalizedMime });
}
