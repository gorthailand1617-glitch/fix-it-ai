export interface ApiRequestLike {
  headers: {
    get(name: string): string | null;
  };
  nextUrl?: {
    host?: string;
  };
}

const PRIVATE_HOST_PATTERN =
  /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i;

function normalizeHost(raw: string | null | undefined): string {
  return (raw || "").trim().toLowerCase();
}

function extractUrlHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).host.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Resolves the best-effort client IP address, prioritizing trusted edge proxy headers
 * before falling back to x-forwarded-for.
 */
export function getClientIp(req: ApiRequestLike): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const vercelForwarded = req.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }

  return "local";
}

/**
 * Validates that browser-originated POST requests come from the same host
 * or an explicitly configured origin in `ALLOWED_API_ORIGINS`.
 */
export function validateApiOrigin(req: ApiRequestLike): {
  ok: boolean;
  error?: string;
} {
  const originHeader = req.headers.get("origin")?.trim();
  if (!originHeader) {
    return { ok: true };
  }

  if (originHeader === "null") {
    return {
      ok: false,
      error: "ไม่อนุญาตให้เรียกใช้งาน API จากแหล่งที่มาที่ไม่ระบุตัวตน",
    };
  }

  const originHost = extractUrlHost(originHeader);
  if (!originHost) {
    return {
      ok: false,
      error: "รูปแบบ Origin header ไม่ถูกต้อง",
    };
  }

  const requestHost =
    normalizeHost(req.headers.get("x-forwarded-host")) ||
    normalizeHost(req.headers.get("host")) ||
    normalizeHost(req.nextUrl?.host);

  if (requestHost && originHost === requestHost) {
    return { ok: true };
  }

  const extraOrigins = (process.env.ALLOWED_API_ORIGINS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  for (const allowed of extraOrigins) {
    const allowedLower = allowed.toLowerCase();
    if (originHeader.toLowerCase() === allowedLower) {
      return { ok: true };
    }
    const allowedHost = extractUrlHost(allowedLower) || allowedLower;
    if (allowedHost === originHost) {
      return { ok: true };
    }
  }

  if (
    process.env.NODE_ENV !== "production" &&
    PRIVATE_HOST_PATTERN.test(originHost)
  ) {
    return { ok: true };
  }

  return {
    ok: false,
    error: "ไม่อนุญาตให้เรียกใช้งาน API ข้ามโดเมนที่ไม่ได้รับอนุญาต",
  };
}
