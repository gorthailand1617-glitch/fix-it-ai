import { summarizeAttachmentKinds } from "@/lib/media-helpers";
import {
  AttachmentKind,
  CaseSummary,
  ChatMessage,
  DiagnosticResponse,
  EquipmentAsset,
  FileAttachment,
  RepairCase,
  RepairCategory,
  ToastItem,
} from "@/types/repair";

export const STORAGE_KEY = "fix-it-ai-cases-v1";

export function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function nowTimestamp(): number {
  return Date.now();
}

let caseDateFormatter: Intl.DateTimeFormat | null = null;

function getCaseDateFormatter(): Intl.DateTimeFormat {
  if (!caseDateFormatter) {
    caseDateFormatter = new Intl.DateTimeFormat("th-TH", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return caseDateFormatter;
}

export function formatCaseDate(timestamp: number): string {
  try {
    return getCaseDateFormatter().format(new Date(timestamp));
  } catch {
    return "";
  }
}

export function formatAssetSummary(asset: EquipmentAsset): string {
  const specs = asset.yearOrSpec?.trim() ? `, ${asset.yearOrSpec.trim()}` : "";
  const notes = asset.notes?.trim() ? ` — หมายเหตุ: ${asset.notes.trim()}` : "";
  return `${asset.name.trim()} (${asset.brandModel.trim()}${specs})${notes}`;
}

export function createAsset(
  input: Omit<EquipmentAsset, "id" | "createdAt">
): EquipmentAsset {
  return {
    id: generateId("asset"),
    name: input.name.trim(),
    category: input.category,
    brandModel: input.brandModel.trim(),
    ...(input.yearOrSpec?.trim() ? { yearOrSpec: input.yearOrSpec.trim() } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    createdAt: Date.now(),
  };
}

export function createEmptyCase(
  category: RepairCategory = "automotive",
  asset?: EquipmentAsset
): RepairCase {
  return {
    id: generateId("case"),
    title: asset ? `ตรวจเช็ก ${asset.name}` : "เคสซ่อมใหม่",
    category: asset ? asset.category : category,
    status: "diagnosing",
    ...(asset
      ? {
          assetId: asset.id,
          assetSummary: formatAssetSummary(asset),
        }
      : {}),
    messages: [],
    updatedAt: Date.now(),
  };
}

export function createUserMessage(
  text: string,
  attachments: FileAttachment[]
): ChatMessage {
  const defaultMediaText =
    attachments.length > 0
      ? `ช่วยวิเคราะห์${summarizeAttachmentKinds(
          attachments.map((a) => a.kind)
        )} (${attachments.length} ไฟล์) ให้หน่อยครับ`
      : "ช่วยวิเคราะห์ให้หน่อยครับ";

  return {
    id: generateId("msg-u"),
    role: "user",
    text: text || defaultMediaText,
    attachments,
    timestamp: Date.now(),
  };
}

export function createAssistantMessage(
  diagnostic: DiagnosticResponse,
  isDemo: boolean,
  modelUsed?: string
): ChatMessage {
  return {
    id: generateId("msg-a"),
    role: "assistant",
    text: diagnostic.headline || "ผลการวิเคราะห์",
    diagnostic,
    isDemo,
    ...(modelUsed ? { modelUsed } : {}),
    timestamp: Date.now(),
  };
}

export function createErrorMessage(text: string): ChatMessage {
  return {
    id: generateId("msg-err"),
    role: "assistant",
    text,
    isError: true,
    timestamp: Date.now(),
  };
}

export function createToast(
  tone: ToastItem["tone"],
  message: string,
  options?: { actionLabel?: string; onAction?: () => void }
): ToastItem {
  return {
    id: generateId("toast"),
    tone,
    message,
    ...(options?.actionLabel ? { actionLabel: options.actionLabel } : {}),
    ...(options?.onAction ? { onAction: options.onAction } : {}),
  };
}

export function normalizeMessageAttachments(msg: ChatMessage): FileAttachment[] {
  if (msg.attachments && msg.attachments.length > 0) {
    return msg.attachments;
  }
  if (msg.attachment) {
    return [msg.attachment];
  }
  if (msg.imageDataUrl) {
    return [
      {
        name: "image",
        mimeType: "image/jpeg",
        size: 0,
        dataUrl: msg.imageDataUrl,
        kind: "image",
      },
    ];
  }
  return [];
}

export function toCaseSummary(c: RepairCase): CaseSummary {
  return {
    id: c.id,
    title: c.title,
    category: c.category,
    status: c.status,
    assetId: c.assetId,
    assetSummary: c.assetSummary,
    messageCount: c.messages.length,
    updatedAt: c.updatedAt,
    repairCostThb: c.repairCostThb,
  };
}

export interface AssetPartHistoryItem {
  name: string;
  specOrCode: string;
  caseTitle: string;
  updatedAt: number;
}

export interface AssetHistorySummary {
  cases: RepairCase[];
  totalCases: number;
  resolvedCount: number;
  totalCostThb: number;
  partsHistory: AssetPartHistoryItem[];
}

export function buildAssetHistory(
  assetId: string,
  cases: RepairCase[]
): AssetHistorySummary {
  const matched = cases
    .filter((c) => c.assetId === assetId)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  let resolvedCount = 0;
  let totalCostThb = 0;
  const partsHistory: AssetPartHistoryItem[] = [];
  const seenParts = new Set<string>();

  for (const c of matched) {
    if (c.status === "resolved") {
      resolvedCount += 1;
    }
    if (typeof c.repairCostThb === "number" && Number.isFinite(c.repairCostThb) && c.repairCostThb > 0) {
      totalCostThb += c.repairCostThb;
    }

    if (c.replacedPartsNote?.trim()) {
      const noteKey = `note:${c.id}:${c.replacedPartsNote.trim().toLowerCase()}`;
      if (!seenParts.has(noteKey)) {
        seenParts.add(noteKey);
        partsHistory.push({
          name: c.replacedPartsNote.trim(),
          specOrCode: "บันทึกผู้ใช้งาน",
          caseTitle: c.title,
          updatedAt: c.updatedAt,
        });
      }
    }

    for (let i = c.messages.length - 1; i >= 0; i--) {
      const diag = c.messages[i].diagnostic;
      if (!diag?.recommendedParts) continue;
      for (const part of diag.recommendedParts) {
        const name = part.name.trim();
        if (!name) continue;
        const key = `${name.toLowerCase()}|${part.specOrCode.trim().toLowerCase()}`;
        if (seenParts.has(key)) continue;
        seenParts.add(key);
        partsHistory.push({
          name,
          specOrCode: part.specOrCode.trim() || "ตามสเปกเดิม",
          caseTitle: c.title,
          updatedAt: c.updatedAt,
        });
      }
    }
  }

  return {
    cases: matched,
    totalCases: matched.length,
    resolvedCount,
    totalCostThb,
    partsHistory,
  };
}

export function detectAttachmentKind(file: File): AttachmentKind | null {
  const mime = (file.type || "").split(";")[0]?.trim().toLowerCase() || "";
  const name = file.name.toLowerCase();

  // Check MIME prefix before extension fallback so e.g. audio/webm stays audio.
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("text/") || mime === "application/json") return "text";

  if (/\.(jpg|jpeg|png|webp|gif|heic|heif)$/.test(name)) return "image";
  if (name.endsWith(".pdf")) return "pdf";
  if (/\.(mp3|wav|m4a|ogg|aac|flac|amr|opus)$/.test(name)) return "audio";
  if (/\.(mp4|m4v|webm|mov|3gp|avi|mpeg|mpg|wmv|mkv)$/.test(name))
    return "video";
  if (/\.(txt|csv|json|log|md|xml|yaml|yml|ini)$/.test(name)) {
    return "text";
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isValidStoredCase(item: unknown): item is RepairCase {
  if (typeof item !== "object" || item === null) return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.title === "string" &&
    Array.isArray(candidate.messages)
  );
}
