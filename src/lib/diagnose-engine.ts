import {
  Content,
  FileState,
  GoogleGenAI,
  Part,
  ThinkingLevel,
} from "@google/genai";
import { DIAGNOSTIC_RESPONSE_JSON_SCHEMA } from "@/lib/diagnostic-schema";
import {
  classifyModelFailureReason,
  isHighDemandError,
  isRetryableModelError,
  isSchemaWithSearchError,
} from "@/lib/gemini-errors";
import {
  compactDiagnosticForHistory,
  compactUserHistoryText,
} from "@/lib/history-compact";
import { findRelevantTechNotes } from "@/lib/knowledge-base";
import {
  normalizeMediaMimeType,
  summarizeAttachmentKinds,
} from "@/lib/media-helpers";
import { markModelHealthy, markModelUnhealthy } from "@/lib/model-health";
import {
  getModelDisplayName,
  isGemini4Model,
  supportsThinkingLevel,
} from "@/lib/models";
import {
  AttachmentKind,
  DiagnosticResponse,
  ExplanationMode,
  RepairCategory,
} from "@/types/repair";

export const REQUEST_DEADLINE_MS = 50_000;
export const MEDIA_REQUEST_DEADLINE_MS = 95_000;
export const FALLBACK_TTFT_TIMEOUT_BEGINNER_MS = 12_000;
export const FALLBACK_TTFT_TIMEOUT_TECHNICIAN_MS = 18_000;
export const MEDIA_FALLBACK_TTFT_BEGINNER_MS = 28_000;
export const MEDIA_FALLBACK_TTFT_TECHNICIAN_MS = 35_000;
export const FALLBACK_ATTEMPT_TIMEOUT_MS = 28_000;
export const MEDIA_FALLBACK_ATTEMPT_TIMEOUT_MS = 48_000;
export const MIN_REMAINING_FOR_ATTEMPT_MS = 3_000;
export const HIGH_DEMAND_RETRY_DELAY_MS = 800;
export const FILE_POLL_INTERVAL_MS = 1_200;

export interface IncomingHistoryItem {
  role: "user" | "assistant";
  text: string;
  diagnostic?: DiagnosticResponse;
}

export interface PendingGeminiFile {
  name: string;
  mimeType: string;
  displayName: string;
  kind: AttachmentKind;
}

export function waitWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function resolveThinkingLevel(mode: ExplanationMode): ThinkingLevel {
  const envLevel = process.env.GEMINI_THINKING_LEVEL?.trim().toUpperCase();
  if (envLevel === "MINIMAL") return ThinkingLevel.MINIMAL;
  if (envLevel === "LOW") return ThinkingLevel.LOW;
  if (envLevel === "MEDIUM") return ThinkingLevel.MEDIUM;
  if (envLevel === "HIGH") return ThinkingLevel.HIGH;
  return mode === "technician" ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW;
}

function resolveTimeoutMs(
  envValue: string | undefined,
  fallbackMs: number
): number {
  if (!envValue || envValue.trim() === "") return fallbackMs;
  const parsed = Number(envValue);
  if (!Number.isFinite(parsed) || parsed < 1000) return fallbackMs;
  return Math.floor(parsed);
}

export function getRequestDeadlineMs(hasHeavyMedia: boolean): number {
  return resolveTimeoutMs(
    process.env.GEMINI_REQUEST_TIMEOUT_MS,
    hasHeavyMedia ? MEDIA_REQUEST_DEADLINE_MS : REQUEST_DEADLINE_MS
  );
}

export function getFallbackTtftTimeoutMs(
  mode: ExplanationMode,
  hasHeavyMedia: boolean
): number {
  const defaultMs = hasHeavyMedia
    ? mode === "technician"
      ? MEDIA_FALLBACK_TTFT_TECHNICIAN_MS
      : MEDIA_FALLBACK_TTFT_BEGINNER_MS
    : mode === "technician"
    ? FALLBACK_TTFT_TIMEOUT_TECHNICIAN_MS
    : FALLBACK_TTFT_TIMEOUT_BEGINNER_MS;
  return resolveTimeoutMs(process.env.GEMINI_MODEL_TTFT_TIMEOUT_MS, defaultMs);
}

export function getInitialAnalysisMessage(
  attachedKinds: AttachmentKind[]
): string {
  const hasVideo = attachedKinds.includes("video");
  const hasAudio = attachedKinds.includes("audio");
  const hasImage = attachedKinds.includes("image");

  if (hasVideo && hasAudio) {
    return "กำลังวิเคราะห์ภาพเคลื่อนไหว วิดีโอ และเสียงอาการ...";
  }
  if (hasVideo) {
    return "กำลังวิเคราะห์วิดีโออาการ (ทั้งภาพเคลื่อนไหวและเสียงในคลิป)...";
  }
  if (hasAudio) {
    return "กำลังฟังและวิเคราะห์ลักษณะเสียงอาการที่แนบมา...";
  }
  if (hasImage) {
    return "กำลังตรวจสอบรูปภาพและประเมินความปลอดภัย...";
  }
  return "กำลังวิเคราะห์อาการและประเมินความปลอดภัย...";
}

export function buildFinalUserPrompt(params: {
  message: string;
  validAttachmentNames: string[];
  attachedKinds: AttachmentKind[];
  extraFileText: string;
  history: IncomingHistoryItem[];
  category?: RepairCategory;
  assetContext: string;
}): string {
  const {
    message,
    validAttachmentNames,
    attachedKinds,
    extraFileText,
    history,
    category,
    assetContext,
  } = params;

  const combinedQuery = [
    assetContext,
    message,
    ...history.map((h) => h.text),
  ]
    .filter(Boolean)
    .join(" ");

  const techNotes = findRelevantTechNotes(combinedQuery, { category });
  const techNotesBlock =
    techNotes.length > 0
      ? `\n\n[ข้อมูลเทคนิคเฉพาะรุ่นที่ตรวจสอบแล้ว — ต้องยึดข้อมูลนี้เป็นหลัก ห้ามตอบขัดแย้ง]\n${techNotes
          .map(
            (n) =>
              `• ${n.modelName}:\n${n.facts.map((f) => `  - ${f}`).join("\n")}`
          )
          .join("\n")}`
      : "";

  const attachedNames = validAttachmentNames.join(", ");
  const hasImage = attachedKinds.includes("image");
  const hasVideo = attachedKinds.includes("video");
  const hasAudio = attachedKinds.includes("audio");
  const mediaSummary = summarizeAttachmentKinds(attachedKinds);

  const basePrompt =
    message.trim() ||
    (validAttachmentNames.length > 0
      ? `ช่วยวิเคราะห์${mediaSummary}ที่แนบมา (${attachedNames}) ว่ามีความผิดปกติ สาเหตุที่เป็นไปได้ และควรตรวจเช็กจุดไหนต่ออย่างปลอดภัย`
      : "ช่วยวิเคราะห์อาการนี้ให้หน่อยว่ามีความผิดปกติอะไร และต้องตรวจเช็กอะไรต่อ");

  const mediaHints: string[] = [];
  if (hasImage) {
    mediaHints.push(
      "รูปภาพ (ให้อ่าน Error Code ตัวเลขสเปก รอยไหม้ คราบน้ำมัน หรือชิ้นส่วนที่เห็นจริง)"
    );
  }
  if (hasVideo) {
    mediaHints.push(
      "วิดีโอ (ให้วิเคราะห์ทั้งภาพเคลื่อนไหว การกะพริบ การสั่น/การหมุน และเสียงในคลิป พร้อมระบุช่วงเวลาที่พบถ้าชัดเจน)"
    );
  }
  if (hasAudio) {
    mediaHints.push(
      "ไฟล์เสียง (ให้จำแนกลักษณะเสียงเครื่องจักร/ไฟฟ้า/อาการสั่นเคาะ หรือถอดความคำอธิบายเสียงพูดอาการ)"
    );
  }

  const mediaGuidanceBlock =
    mediaHints.length > 0
      ? `\n\n[สื่อที่ผู้ใช้แนบมาในรอบนี้: ${mediaHints.join("; ")}]`
      : "";

  const assetPrefix = assetContext
    ? `[ข้อมูลอุปกรณ์ที่ผู้ใช้บันทึกไว้]\n${assetContext}\n\n`
    : "";

  return `${assetPrefix}${basePrompt}${mediaGuidanceBlock}${extraFileText}${techNotesBlock}`;
}

export function buildConversationContents(params: {
  history: IncomingHistoryItem[];
  mediaParts: Part[];
  promptText: string;
}): Content[] {
  const { history, mediaParts, promptText } = params;
  const contents: Content[] = history.map((item) => ({
    role: item.role === "assistant" ? "model" : "user",
    parts: [
      {
        text:
          item.role === "assistant" && item.diagnostic
            ? compactDiagnosticForHistory(item.diagnostic)
            : compactUserHistoryText(item.text),
      },
    ],
  }));

  contents.push({
    role: "user",
    parts: [...mediaParts, { text: promptText }],
  });

  return contents;
}

export function buildGenerateConfig(params: {
  model: string;
  systemInstruction: string;
  mode: ExplanationMode;
  useGoogleSearch: boolean;
  useSchema: boolean;
  useThinking: boolean;
  abortSignal: AbortSignal;
}) {
  const {
    model,
    systemInstruction,
    mode,
    useGoogleSearch,
    useSchema,
    useThinking,
    abortSignal,
  } = params;
  return {
    systemInstruction,
    responseMimeType: "application/json",
    ...(useSchema ? { responseJsonSchema: DIAGNOSTIC_RESPONSE_JSON_SCHEMA } : {}),
    ...(!isGemini4Model(model) ? { temperature: 0.2 } : {}),
    ...(useThinking && supportsThinkingLevel(model)
      ? { thinkingConfig: { thinkingLevel: resolveThinkingLevel(mode) } }
      : {}),
    abortSignal,
    ...(useGoogleSearch ? { tools: [{ googleSearch: {} }] } : {}),
  };
}

export async function resolveGeminiFileParts(params: {
  ai: GoogleGenAI;
  pendingFiles: PendingGeminiFile[];
  signal: AbortSignal;
  getRemainingMs: () => number;
  onStatus?: (message: string) => void;
}): Promise<Part[]> {
  const { ai, pendingFiles, signal, getRemainingMs, onStatus } = params;
  const resolvedParts: Part[] = [];
  let notifiedProcessing = false;

  for (const pending of pendingFiles) {
    while (!signal.aborted) {
      const remaining = getRemainingMs();
      if (remaining < MIN_REMAINING_FOR_ATTEMPT_MS) {
        throw new Error(
          "การประมวลผลไฟล์วิดีโอ/เสียงบนเซิร์ฟเวอร์ใช้เวลานานเกินกำหนด (timeout) กรุณาลองส่งคลิปที่สั้นลงหรือลองใหม่ครับ"
        );
      }

      let remote;
      try {
        remote = await ai.files.get({ name: pending.name });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("404") ||
          msg.includes("403") ||
          msg.toLowerCase().includes("not found") ||
          msg.toLowerCase().includes("permission")
        ) {
          throw new Error(
            `ไฟล์ "${pending.displayName}" หมดอายุหรือไม่พบในระบบ AI แล้ว กรุณาแนบไฟล์ใหม่อีกครั้งครับ`
          );
        }
        throw err;
      }

      if (remote.state === FileState.FAILED) {
        const detail = remote.error?.message?.trim();
        throw new Error(
          detail
            ? `ระบบ AI ไม่สามารถถอดรหัสไฟล์ "${pending.displayName}" ได้ (${detail})`
            : `ระบบ AI ไม่สามารถถอดรหัสไฟล์ "${pending.displayName}" ได้ กรุณาลองแปลงเป็น .mp4 หรือ .mp3 แล้วส่งใหม่ครับ`
        );
      }

      if (
        remote.state === FileState.PROCESSING ||
        remote.state === FileState.STATE_UNSPECIFIED
      ) {
        if (!notifiedProcessing) {
          notifiedProcessing = true;
          onStatus?.("กำลังประมวลผลไฟล์วิดีโอ/เสียงบน AI...");
        }
        const waitMs = Math.min(
          FILE_POLL_INTERVAL_MS,
          Math.max(200, remaining - MIN_REMAINING_FOR_ATTEMPT_MS)
        );
        await waitWithAbort(waitMs, signal);
        continue;
      }

      if (!remote.uri) {
        throw new Error(
          `ไฟล์ "${pending.displayName}" ยังไม่พร้อมใช้งานบนระบบ AI กรุณาลองใหม่อีกครั้ง`
        );
      }

      const resolvedMime = normalizeMediaMimeType(
        remote.mimeType || pending.mimeType,
        pending.displayName,
        pending.kind
      );

      resolvedParts.push({
        fileData: {
          fileUri: remote.uri,
          mimeType: resolvedMime,
        },
      });
      break;
    }

    if (signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
  }

  return resolvedParts;
}

function createAttemptSignal(params: {
  parentSignal: AbortSignal;
  attemptTimeoutMs: number;
  ttftTimeoutMs?: number;
}) {
  const { parentSignal, attemptTimeoutMs, ttftTimeoutMs } = params;
  const controller = new AbortController();
  let timedOutReason: "ttft" | "attempt" | null = null;

  const onParentAbort = () => {
    controller.abort();
  };

  if (parentSignal.aborted) {
    controller.abort();
  } else {
    parentSignal.addEventListener("abort", onParentAbort, { once: true });
  }

  const attemptTimer = setTimeout(() => {
    timedOutReason = "attempt";
    controller.abort();
  }, Math.max(1, attemptTimeoutMs));

  let ttftTimer: ReturnType<typeof setTimeout> | null = null;
  if (ttftTimeoutMs && ttftTimeoutMs > 0) {
    ttftTimer = setTimeout(() => {
      timedOutReason = "ttft";
      controller.abort();
    }, Math.max(1, ttftTimeoutMs));
  }

  return {
    signal: controller.signal,
    isTimedOut: () => timedOutReason !== null && !parentSignal.aborted,
    timedOutReason: () => timedOutReason,
    markFirstToken: () => {
      if (ttftTimer) {
        clearTimeout(ttftTimer);
        ttftTimer = null;
      }
    },
    clear: () => {
      clearTimeout(attemptTimer);
      if (ttftTimer) {
        clearTimeout(ttftTimer);
        ttftTimer = null;
      }
      parentSignal.removeEventListener("abort", onParentAbort);
    },
  };
}

async function executeModelWithTransientRetry<T>(params: {
  model: string;
  useGoogleSearch: boolean;
  signal: AbortSignal;
  allowHighDemandRetry: boolean;
  attemptTimeoutMs: number;
  ttftTimeoutMs?: number;
  getRemainingMs: () => number;
  onHighDemandRetry?: () => void;
  invoke: (options: {
    useSchema: boolean;
    useThinking: boolean;
    attemptSignal: AbortSignal;
    markFirstToken: () => void;
  }) => Promise<T | null>;
}): Promise<{ value: T } | { retryableError: unknown }> {
  const {
    model,
    useGoogleSearch,
    signal,
    allowHighDemandRetry,
    attemptTimeoutMs,
    ttftTimeoutMs,
    getRemainingMs,
    onHighDemandRetry,
    invoke,
  } = params;
  let highDemandRetried = false;

  while (!signal.aborted) {
    try {
      let useSchema = true;
      let useThinking = true;
      let result: T | null = null;

      while (!signal.aborted) {
        const remainingForAttempt = getRemainingMs();
        if (remainingForAttempt < MIN_REMAINING_FOR_ATTEMPT_MS) {
          return {
            retryableError: new Error(
              `Request deadline reached before invoking ${model} (timeout)`
            ),
          };
        }

        const effectiveAttemptMs = Math.min(attemptTimeoutMs, remainingForAttempt);
        const effectiveTtftMs = ttftTimeoutMs
          ? Math.min(ttftTimeoutMs, effectiveAttemptMs)
          : undefined;
        const attempt = createAttemptSignal({
          parentSignal: signal,
          attemptTimeoutMs: effectiveAttemptMs,
          ttftTimeoutMs: effectiveTtftMs,
        });

        try {
          result = await invoke({
            useSchema,
            useThinking,
            attemptSignal: attempt.signal,
            markFirstToken: attempt.markFirstToken,
          });
          if (attempt.isTimedOut()) {
            throw new Error(
              `Model ${model} timed out (${attempt.timedOutReason()})`
            );
          }
          break;
        } catch (err) {
          if (signal.aborted) {
            throw err;
          }
          if (attempt.isTimedOut()) {
            throw new Error(
              `Model ${model} timed out (${attempt.timedOutReason()})`
            );
          }
          const msg = err instanceof Error ? err.message : String(err);
          const lower = msg.toLowerCase();
          if (useGoogleSearch && useSchema && isSchemaWithSearchError(msg)) {
            useSchema = false;
            continue;
          }
          if (
            useThinking &&
            isSchemaWithSearchError(msg) &&
            lower.includes("thinking")
          ) {
            useThinking = false;
            continue;
          }
          throw err;
        } finally {
          attempt.clear();
        }
      }

      if (result !== null) {
        return { value: result };
      }
      return { retryableError: new Error(`Empty response from ${model}`) };
    } catch (err) {
      if (signal.aborted) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : String(err);

      if (
        allowHighDemandRetry &&
        isHighDemandError(msg) &&
        !highDemandRetried &&
        getRemainingMs() > HIGH_DEMAND_RETRY_DELAY_MS + MIN_REMAINING_FOR_ATTEMPT_MS
      ) {
        highDemandRetried = true;
        onHighDemandRetry?.();
        await waitWithAbort(HIGH_DEMAND_RETRY_DELAY_MS, signal);
        continue;
      }

      if (isRetryableModelError(msg)) {
        return { retryableError: err };
      }
      throw err;
    }
  }

  return { retryableError: new DOMException("Aborted", "AbortError") };
}

export async function runModelCandidates(params: {
  candidateModels: string[];
  useGoogleSearch: boolean;
  hasHeavyMedia: boolean;
  signal: AbortSignal;
  getRemainingMs: () => number;
  initialAnalysisMessage: string;
  fallbackTtftMs?: number;
  onStatus?: (info: { stage: string; message: string; model: string }) => void;
  invokeModel: (
    model: string,
    options: {
      useSchema: boolean;
      useThinking: boolean;
      attemptSignal: AbortSignal;
      markFirstToken: () => void;
    }
  ) => Promise<string | null>;
}): Promise<{ rawText?: string; modelUsed?: string; lastError?: unknown }> {
  const {
    candidateModels,
    useGoogleSearch,
    hasHeavyMedia,
    signal,
    getRemainingMs,
    initialAnalysisMessage,
    fallbackTtftMs,
    onStatus,
    invokeModel,
  } = params;

  const fallbackAttemptMs = hasHeavyMedia
    ? MEDIA_FALLBACK_ATTEMPT_TIMEOUT_MS
    : FALLBACK_ATTEMPT_TIMEOUT_MS;

  let lastError: unknown;

  for (let i = 0; i < candidateModels.length; i++) {
    if (signal.aborted) {
      break;
    }

    const remainingMs = getRemainingMs();
    if (remainingMs < MIN_REMAINING_FOR_ATTEMPT_MS) {
      lastError ??= new Error("504 Request deadline exceeded (timeout)");
      break;
    }

    const model = candidateModels[i];
    const displayName = getModelDisplayName(model);
    const hasFallback = i < candidateModels.length - 1;
    const attemptTimeoutMs = hasFallback
      ? Math.min(fallbackAttemptMs, remainingMs)
      : remainingMs;
    const ttftTimeoutMs =
      hasFallback && fallbackTtftMs
        ? Math.min(fallbackTtftMs, attemptTimeoutMs)
        : undefined;
    const allowHighDemandRetry = !hasFallback && remainingMs > 6_000;

    onStatus?.({
      stage: i === 0 ? "analyzing" : "fallback",
      message:
        i === 0
          ? initialAnalysisMessage
          : `โมเดลหลักไม่ว่างชั่วคราว กำลังสลับไปใช้ ${displayName}...`,
      model,
    });

    const attempt = await executeModelWithTransientRetry({
      model,
      useGoogleSearch,
      signal,
      allowHighDemandRetry,
      attemptTimeoutMs,
      ttftTimeoutMs,
      getRemainingMs,
      onHighDemandRetry: () => {
        onStatus?.({
          stage: "retrying",
          message: `${displayName} มีผู้ใช้งานหนาแน่น กำลังลองใหม่อีกครั้ง...`,
          model,
        });
      },
      invoke: (options) => invokeModel(model, options),
    });

    if (signal.aborted) {
      break;
    }

    if ("value" in attempt) {
      markModelHealthy(model);
      return {
        rawText: attempt.value,
        modelUsed: model,
      };
    }

    lastError = attempt.retryableError;
    const errMsg =
      lastError instanceof Error ? lastError.message : String(lastError);
    const failureReason = classifyModelFailureReason(errMsg);
    if (failureReason) {
      markModelUnhealthy(model, failureReason);
    }
    console.warn(
      `Model ${model} unavailable/quota/timeout, trying next fallback...`
    );
  }

  return { lastError };
}
