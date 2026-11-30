import { NextRequest, NextResponse } from "next/server";
import { getClientIp, validateApiOrigin } from "@/lib/api-security";
import { formatFriendlyApiError } from "@/lib/gemini-errors";
import {
  getMaxBytesForKind,
  isAllowedGeminiMediaMime,
  normalizeMediaMimeType,
} from "@/lib/media-helpers";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import { AttachmentKind } from "@/types/repair";

const UPLOAD_SESSION_KINDS = new Set<AttachmentKind>([
  "image",
  "video",
  "audio",
  "pdf",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(req: NextRequest) {
  try {
    const originCheck = validateApiOrigin(req);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.error }, { status: 403 });
    }

    const rateLimit = await checkRateLimitAsync(
      `media-upload:${getClientIp(req)}`,
      40,
      60_000
    );
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: "อัปโหลดไฟล์ถี่เกินไป กรุณารอสักครู่แล้วลองใหม่ครับ",
          retryAfterSeconds: rateLimit.retryAfterSeconds,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfterSeconds),
          },
        }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { error: "รูปแบบข้อมูลคำขอไม่ถูกต้อง (Invalid JSON)" },
        { status: 400 }
      );
    }

    if (!isPlainObject(rawBody)) {
      return NextResponse.json(
        { error: "รูปแบบข้อมูลคำขอไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const kind = rawBody.kind as AttachmentKind;
    if (typeof rawBody.kind !== "string" || !UPLOAD_SESSION_KINDS.has(kind)) {
      return NextResponse.json(
        { error: "ประเภทไฟล์ไม่รองรับการอัปโหลดสื่อไปยัง AI" },
        { status: 400 }
      );
    }

    const size = rawBody.size;
    if (typeof size !== "number" || !Number.isInteger(size) || size <= 0) {
      return NextResponse.json(
        { error: "ขนาดไฟล์ไม่ถูกต้อง" },
        { status: 400 }
      );
    }

    const maxBytes = getMaxBytesForKind(kind);
    if (size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      return NextResponse.json(
        { error: `ไฟล์มีขนาดใหญ่เกินกำหนดสำหรับประเภทนี้ (สูงสุด ${maxMb} MB)` },
        { status: 413 }
      );
    }

    const fileName =
      typeof rawBody.name === "string" && rawBody.name.trim()
        ? rawBody.name.trim().slice(0, 200)
        : `fixit-${kind}`;
    const rawMime = typeof rawBody.mimeType === "string" ? rawBody.mimeType : "";
    const normalizedMime = normalizeMediaMimeType(rawMime, fileName, kind);

    if (!isAllowedGeminiMediaMime(normalizedMime, kind)) {
      return NextResponse.json(
        {
          error: `รูปแบบไฟล์ "${normalizedMime}" ไม่รองรับสำหรับ${
            kind === "video"
              ? "วิดีโอ (แนะนำ .mp4, .mov, .webm)"
              : kind === "audio"
              ? "เสียง (แนะนำ .mp3, .wav, .m4a, .webm)"
              : kind === "pdf"
              ? "PDF"
              : "รูปภาพ (แนะนำ .jpg, .png, .webp)"
          }`,
        },
        { status: 400 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({
        demoMode: true,
        mimeType: normalizedMime,
      });
    }

    const clientOrigin = req.headers.get("origin")?.trim() || req.nextUrl.origin;

    const startRes = await fetch(
      "https://generativelanguage.googleapis.com/upload/v1beta/files",
      {
        method: "POST",
        signal: req.signal,
        headers: {
          Origin: clientOrigin,
          "x-goog-api-key": apiKey,
          "X-Goog-Upload-Protocol": "resumable",
          "X-Goog-Upload-Command": "start",
          "X-Goog-Upload-Header-Content-Length": String(size),
          "X-Goog-Upload-Header-Content-Type": normalizedMime,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          file: {
            display_name: fileName,
          },
        }),
      }
    );

    if (!startRes.ok) {
      const errText = await startRes.text().catch(() => "");
      throw new Error(errText || `Gemini upload session error ${startRes.status}`);
    }

    const uploadUrl = startRes.headers.get("x-goog-upload-url")?.trim() || "";
    if (
      !uploadUrl.startsWith("https://generativelanguage.googleapis.com/upload/") ||
      uploadUrl.includes(apiKey)
    ) {
      return NextResponse.json(
        { error: "ไม่สามารถสร้างช่องทางอัปโหลดไฟล์ที่ปลอดภัยได้ กรุณาลองใหม่" },
        { status: 502 }
      );
    }

    return NextResponse.json({
      uploadUrl,
      mimeType: normalizedMime,
    });
  } catch (error) {
    console.error("Media upload session error:", error);
    return NextResponse.json(
      { error: formatFriendlyApiError(error) },
      { status: 500 }
    );
  }
}
