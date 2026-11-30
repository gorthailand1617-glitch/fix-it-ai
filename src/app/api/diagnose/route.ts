import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Part } from "@google/genai";
import { getClientIp, validateApiOrigin } from "@/lib/api-security";
import { getDemoDiagnosticResponse } from "@/lib/demo-responses";
import {
  buildConversationContents,
  buildFinalUserPrompt,
  buildGenerateConfig,
  getFallbackTtftTimeoutMs,
  getInitialAnalysisMessage,
  getRequestDeadlineMs,
  IncomingHistoryItem,
  PendingGeminiFile,
  resolveGeminiFileParts,
  runModelCandidates,
  waitWithAbort,
} from "@/lib/diagnose-engine";
import {
  detectStreamStage,
  extractPartialPreview,
} from "@/lib/diagnose-stream";
import { extractAndNormalizeDiagnostic } from "@/lib/diagnostic-schema";
import {
  formatFriendlyApiError,
  isHighDemandError,
  isQuotaExhaustedError,
  isTimeoutError,
} from "@/lib/gemini-errors";
import {
  getMaxBytesForKind,
  isAllowedGeminiMediaMime,
  isValidGeminiFileName,
  normalizeMediaMimeType,
} from "@/lib/media-helpers";
import { prioritizeHealthyModels } from "@/lib/model-health";
import {
  ALLOWED_MODEL_PROFILES,
  resolveCandidateModels,
} from "@/lib/models";
import { buildSystemPrompt } from "@/lib/prompts";
import { checkRateLimitAsync } from "@/lib/rate-limit";
import {
  AttachmentKind,
  DiagnoseStreamEvent,
  ExplanationMode,
  FileAttachment,
  ModelProfileId,
  RepairCategory,
} from "@/types/repair";

export const maxDuration = 120;

const MAX_MESSAGE_CHARS = 10_000;
const MAX_ATTACHMENTS = 6;
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_FILES_BYTES = 15 * 1024 * 1024;
const DEFAULT_RATE_LIMIT_PER_MIN = 30;
const ALLOWED_KINDS = new Set<AttachmentKind>([
  "image",
  "pdf",
  "text",
  "audio",
  "video",
]);
const ALLOWED_CATEGORIES = new Set<RepairCategory>([
  "automotive",
  "appliance",
  "electronics",
  "home_office",
]);

function parseDataUrl(
  dataUrl: string
): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;,]+)(?:;[^;,]+)*;base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1].trim().toLowerCase(), data: match[2] };
}

function estimateBase64Bytes(base64: string): number {
  return Math.floor((base64.length * 3) / 4);
}

function decodeBase64Utf8(base64: string, maxChars = 60000): string {
  const text = Buffer.from(base64, "base64").toString("utf-8");
  if (text.length <= maxChars) return text;
  return (
    text.slice(0, maxChars) +
    `\n\n...[ตัดทอนเนื้อหาบางส่วน เนื่องจากไฟล์ยาวเกิน ${maxChars.toLocaleString()} ตัวอักษร]...`
  );
}

function getRateLimitPerMin(): number {
  const raw = process.env.DIAGNOSE_RATE_LIMIT_PER_MIN;
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_RATE_LIMIT_PER_MIN;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_RATE_LIMIT_PER_MIN;
  }
  return Math.floor(parsed);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(req: NextRequest) {
  try {
    const originCheck = validateApiOrigin(req);
    if (!originCheck.ok) {
      return NextResponse.json({ error: originCheck.error }, { status: 403 });
    }

    const rateLimitMax = getRateLimitPerMin();
    if (rateLimitMax > 0) {
      const rateLimit = await checkRateLimitAsync(
        getClientIp(req),
        rateLimitMax
      );
      if (!rateLimit.allowed) {
        return NextResponse.json(
          {
            error: "ส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่ครับ",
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

    if (
      rawBody.message !== undefined &&
      rawBody.message !== null &&
      typeof rawBody.message !== "string"
    ) {
      return NextResponse.json(
        { error: "ข้อความต้องเป็นตัวอักษรเท่านั้น" },
        { status: 400 }
      );
    }

    const message: string =
      typeof rawBody.message === "string" ? rawBody.message : "";
    if (message.length > MAX_MESSAGE_CHARS) {
      return NextResponse.json(
        {
          error: `ข้อความยาวเกินไป (สูงสุด ${MAX_MESSAGE_CHARS.toLocaleString()} ตัวอักษร)`,
        },
        { status: 400 }
      );
    }

    const category: RepairCategory | undefined =
      typeof rawBody.category === "string" &&
      ALLOWED_CATEGORIES.has(rawBody.category as RepairCategory)
        ? (rawBody.category as RepairCategory)
        : undefined;
    const mode: ExplanationMode =
      rawBody.mode === "technician" ? "technician" : "beginner";
    const modelProfile: ModelProfileId =
      typeof rawBody.modelProfile === "string" &&
      ALLOWED_MODEL_PROFILES.has(rawBody.modelProfile as ModelProfileId)
        ? (rawBody.modelProfile as ModelProfileId)
        : "auto";
    const assetContext =
      typeof rawBody.assetContext === "string"
        ? rawBody.assetContext.trim().slice(0, 600)
        : "";
    const systemInstruction = buildSystemPrompt(mode);
    const wantsStream = rawBody.stream === true;

    const baseCandidateModels = resolveCandidateModels({
      requestedProfile: modelProfile,
      envModels: process.env.GEMINI_MODELS,
    });
    const candidateModels = prioritizeHealthyModels(baseCandidateModels, {
      pinFirst: modelProfile !== "auto",
    });

    const imageDataUrl: string | undefined =
      typeof rawBody.imageDataUrl === "string" ? rawBody.imageDataUrl : undefined;
    const singleAttachment = rawBody.attachment as FileAttachment | undefined;
    const attachments: FileAttachment[] = Array.isArray(rawBody.attachments)
      ? (rawBody.attachments as FileAttachment[])
      : singleAttachment
      ? [singleAttachment]
      : [];

    if (attachments.length > MAX_ATTACHMENTS) {
      return NextResponse.json(
        { error: `แนบไฟล์ได้สูงสุด ${MAX_ATTACHMENTS} ไฟล์ต่อครั้ง` },
        { status: 400 }
      );
    }

    const rawHistory = Array.isArray(rawBody.history) ? rawBody.history : [];
    const history: IncomingHistoryItem[] = rawHistory
      .filter((item): item is IncomingHistoryItem => {
        if (!isPlainObject(item)) return false;
        return (
          (item.role === "user" || item.role === "assistant") &&
          typeof item.text === "string"
        );
      })
      .slice(-8);

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const inlineParts: Part[] = [];
    const pendingGeminiFiles: PendingGeminiFile[] = [];
    let extraFileText = "";
    let totalInlineBytes = 0;
    const validAttachmentNames: string[] = [];
    const attachedKinds: AttachmentKind[] = [];

    if (attachments.length > 0) {
      for (const att of attachments) {
        if (!att || typeof att !== "object") {
          continue;
        }
        if (!ALLOWED_KINDS.has(att.kind)) {
          return NextResponse.json(
            { error: `ไม่รองรับประเภทไฟล์ "${String(att.kind)}"` },
            { status: 400 }
          );
        }

        const displayName =
          typeof att.name === "string" && att.name.trim()
            ? att.name.trim().slice(0, 200)
            : `fixit-${att.kind}`;
        const normalizedMime = normalizeMediaMimeType(
          typeof att.mimeType === "string" ? att.mimeType : "",
          displayName,
          att.kind
        );

        if (
          att.kind !== "text" &&
          !isAllowedGeminiMediaMime(normalizedMime, att.kind)
        ) {
          return NextResponse.json(
            {
              error: `ไฟล์ "${displayName}" (${normalizedMime}) ยังไม่รองรับการวิเคราะห์ด้วย AI`,
            },
            { status: 400 }
          );
        }

        const geminiFileName =
          typeof att.geminiFileName === "string" ? att.geminiFileName.trim() : "";

        if (geminiFileName) {
          if (!isValidGeminiFileName(geminiFileName)) {
            return NextResponse.json(
              { error: `รหัสไฟล์ "${displayName}" ไม่ถูกต้อง` },
              { status: 400 }
            );
          }
          const maxBytes = getMaxBytesForKind(att.kind);
          if (typeof att.size === "number" && att.size > maxBytes) {
            const maxMb = Math.round(maxBytes / (1024 * 1024));
            return NextResponse.json(
              {
                error: `ไฟล์ "${displayName}" มีขนาดเกินกำหนด (สูงสุด ${maxMb} MB)`,
              },
              { status: 413 }
            );
          }
          validAttachmentNames.push(displayName);
          attachedKinds.push(att.kind);
          pendingGeminiFiles.push({
            name: geminiFileName,
            mimeType: normalizedMime,
            displayName,
            kind: att.kind,
          });
          continue;
        }

        if (typeof att.dataUrl === "string" && att.dataUrl.length > 0) {
          const parsed = parseDataUrl(att.dataUrl);
          if (!parsed) {
            return NextResponse.json(
              { error: `ข้อมูลไฟล์ "${displayName}" ไม่ถูกต้อง` },
              { status: 400 }
            );
          }

          const decodedBytes = estimateBase64Bytes(parsed.data);
          if (decodedBytes > MAX_SINGLE_FILE_BYTES) {
            return NextResponse.json(
              { error: `ไฟล์ "${displayName}" มีขนาดเกิน 10 MB` },
              { status: 413 }
            );
          }
          totalInlineBytes += decodedBytes;
          if (totalInlineBytes > MAX_TOTAL_FILES_BYTES) {
            return NextResponse.json(
              { error: "ขนาดไฟล์รวมทั้งหมดต่อครั้งเกิน 15 MB" },
              { status: 413 }
            );
          }

          validAttachmentNames.push(displayName);
          attachedKinds.push(att.kind);
          if (att.kind === "text") {
            const decoded = decodeBase64Utf8(parsed.data);
            extraFileText += `\n\n[เนื้อหาจากไฟล์แนบ: ${displayName}]\n\`\`\`\n${decoded}\n\`\`\``;
          } else {
            const partMime = normalizeMediaMimeType(
              typeof att.mimeType === "string" && att.mimeType
                ? att.mimeType
                : parsed.mimeType,
              displayName,
              att.kind
            );
            inlineParts.push({
              inlineData: {
                mimeType: partMime,
                data: parsed.data,
              },
            });
          }
          continue;
        }

        if (!apiKey && att.kind !== "text") {
          validAttachmentNames.push(displayName);
          attachedKinds.push(att.kind);
          continue;
        }

        return NextResponse.json(
          {
            error: `กรุณาแนบไฟล์ "${displayName}" ให้สมบูรณ์ก่อนส่งวิเคราะห์ครับ`,
          },
          { status: 400 }
        );
      }
    } else if (imageDataUrl) {
      const parsed = parseDataUrl(imageDataUrl);
      if (!parsed) {
        return NextResponse.json(
          { error: "ข้อมูลรูปภาพที่ส่งมาไม่ถูกต้อง" },
          { status: 400 }
        );
      }
      const decodedBytes = estimateBase64Bytes(parsed.data);
      if (decodedBytes > MAX_SINGLE_FILE_BYTES) {
        return NextResponse.json(
          { error: "รูปภาพมีขนาดเกิน 10 MB" },
          { status: 413 }
        );
      }
      validAttachmentNames.push("image");
      attachedKinds.push("image");
      inlineParts.push({
        inlineData: {
          mimeType: normalizeMediaMimeType(parsed.mimeType, "image.jpg", "image"),
          data: parsed.data,
        },
      });
    }

    if (!message.trim() && validAttachmentNames.length === 0) {
      return NextResponse.json(
        { error: "กรุณาพิมพ์อาการที่พบ หรือแนบไฟล์อย่างน้อย 1 รายการ" },
        { status: 400 }
      );
    }

    const hasHeavyMedia = attachedKinds.some(
      (k) => k === "video" || k === "audio"
    );
    const initialAnalysisMessage = getInitialAnalysisMessage(attachedKinds);
    const promptText = buildFinalUserPrompt({
      message,
      validAttachmentNames,
      attachedKinds,
      extraFileText,
      history,
      category,
      assetContext,
    });

    if (wantsStream) {
      const encoder = new TextEncoder();
      let streamClosed = false;

      const readable = new ReadableStream<Uint8Array>({
        async start(controller) {
          const emit = (event: DiagnoseStreamEvent) => {
            if (streamClosed || req.signal.aborted) return;
            try {
              controller.enqueue(
                encoder.encode(`${JSON.stringify(event)}\n`)
              );
            } catch {
              streamClosed = true;
            }
          };

          const closeStream = () => {
            if (streamClosed) return;
            streamClosed = true;
            try {
              controller.close();
            } catch {
              // stream already closed
            }
          };

          try {
            if (!apiKey) {
              emit({
                type: "status",
                stage: "demo",
                message: "กำลังวิเคราะห์อาการเบื้องต้น (โหมดสาธิต)...",
                model: "demo",
              });
              await waitWithAbort(500, req.signal);
              if (req.signal.aborted) {
                closeStream();
                return;
              }
              emit({
                type: "result",
                diagnostic: getDemoDiagnosticResponse(message, attachedKinds),
                isDemo: true,
                modelUsed: "demo",
              });
              closeStream();
              return;
            }

            const ai = new GoogleGenAI({ apiKey });
            const useGoogleSearch = process.env.ENABLE_GOOGLE_SEARCH === "true";
            const requestDeadlineMs = getRequestDeadlineMs(hasHeavyMedia);
            const fallbackTtftMs = getFallbackTtftTimeoutMs(
              mode,
              hasHeavyMedia
            );
            const requestStartMs = Date.now();
            const getRemainingMs = () =>
              requestDeadlineMs - (Date.now() - requestStartMs);

            const resolvedFileParts =
              pendingGeminiFiles.length > 0
                ? await resolveGeminiFileParts({
                    ai,
                    pendingFiles: pendingGeminiFiles,
                    signal: req.signal,
                    getRemainingMs,
                    onStatus: (statusMessage) => {
                      emit({
                        type: "status",
                        stage: "processing_media",
                        message: statusMessage,
                      });
                    },
                  })
                : [];

            if (req.signal.aborted) {
              closeStream();
              return;
            }

            const contents = buildConversationContents({
              history,
              mediaParts: [...inlineParts, ...resolvedFileParts],
              promptText,
            });

            const outcome = await runModelCandidates({
              candidateModels,
              useGoogleSearch,
              hasHeavyMedia,
              signal: req.signal,
              getRemainingMs,
              initialAnalysisMessage,
              fallbackTtftMs,
              onStatus: (info) => {
                emit({
                  type: "status",
                  stage: info.stage,
                  message: info.message,
                  model: info.model,
                });
              },
              invokeModel: async (model, options) => {
                let rawText = "";
                let lastPreviewSig = "";
                let lastStage = "";
                let firstTokenSeen = false;

                const responseStream = await ai.models.generateContentStream({
                  model,
                  contents,
                  config: buildGenerateConfig({
                    model,
                    systemInstruction,
                    mode,
                    useGoogleSearch,
                    useSchema: options.useSchema,
                    useThinking: options.useThinking,
                    abortSignal: options.attemptSignal,
                  }),
                });

                for await (const chunk of responseStream) {
                  if (options.attemptSignal.aborted) break;
                  const chunkText = chunk.text || "";
                  if (!chunkText) continue;

                  if (!firstTokenSeen) {
                    firstTokenSeen = true;
                    options.markFirstToken();
                  }

                  rawText += chunkText;

                  const preview = extractPartialPreview(rawText);
                  const previewSig = JSON.stringify(preview);
                  if (
                    previewSig !== "{}" &&
                    previewSig !== lastPreviewSig
                  ) {
                    lastPreviewSig = previewSig;
                    emit({
                      type: "preview",
                      ...preview,
                    });
                  }

                  if (lastStage !== "parts") {
                    const stageInfo = detectStreamStage(rawText);
                    if (stageInfo && stageInfo.stage !== lastStage) {
                      lastStage = stageInfo.stage;
                      emit({
                        type: "status",
                        stage: stageInfo.stage,
                        message: stageInfo.message,
                        model,
                      });
                    }
                  }
                }

                return rawText.trim() ? rawText : null;
              },
            });

            if (req.signal.aborted) {
              closeStream();
              return;
            }

            if (!outcome.rawText?.trim()) {
              const msg =
                outcome.lastError instanceof Error
                  ? outcome.lastError.message
                  : String(outcome.lastError);
              if (isQuotaExhaustedError(msg)) {
                const fallback = getDemoDiagnosticResponse(message, attachedKinds);
                fallback.honestyNote =
                  "โควต้าฟรีของ Gemini API วันนี้เต็มชั่วคราว ระบบจึงสลับมาแสดงคำแนะนำเบื้องต้นให้ก่อนโดยอัตโนมัติครับ";
                emit({
                  type: "result",
                  diagnostic: fallback,
                  isDemo: true,
                  modelUsed: "demo",
                });
                closeStream();
                return;
              }
              throw outcome.lastError ?? new Error("Empty response from Gemini");
            }

            const diagnostic = extractAndNormalizeDiagnostic(outcome.rawText);
            emit({
              type: "result",
              diagnostic,
              isDemo: false,
              modelUsed: outcome.modelUsed,
            });
            closeStream();
          } catch (err) {
            if (!req.signal.aborted) {
              console.error("Diagnose stream error:", err);
              emit({
                type: "error",
                error: formatFriendlyApiError(err),
              });
            }
            closeStream();
          }
        },
        cancel() {
          streamClosed = true;
        },
      });

      return new Response(readable, {
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
        },
      });
    }

    if (!apiKey) {
      await waitWithAbort(600, req.signal);
      return NextResponse.json({
        diagnostic: getDemoDiagnosticResponse(message, attachedKinds),
        isDemo: true,
        modelUsed: "demo",
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const useGoogleSearch = process.env.ENABLE_GOOGLE_SEARCH === "true";
    const requestDeadlineMs = getRequestDeadlineMs(hasHeavyMedia);
    const requestStartMs = Date.now();
    const getRemainingMs = () =>
      requestDeadlineMs - (Date.now() - requestStartMs);

    const resolvedFileParts =
      pendingGeminiFiles.length > 0
        ? await resolveGeminiFileParts({
            ai,
            pendingFiles: pendingGeminiFiles,
            signal: req.signal,
            getRemainingMs,
          })
        : [];

    const contents = buildConversationContents({
      history,
      mediaParts: [...inlineParts, ...resolvedFileParts],
      promptText,
    });

    const outcome = await runModelCandidates({
      candidateModels,
      useGoogleSearch,
      hasHeavyMedia,
      signal: req.signal,
      getRemainingMs,
      initialAnalysisMessage,
      invokeModel: async (model, options) => {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: buildGenerateConfig({
            model,
            systemInstruction,
            mode,
            useGoogleSearch,
            useSchema: options.useSchema,
            useThinking: options.useThinking,
            abortSignal: options.attemptSignal,
          }),
        });
        return response.text || null;
      },
    });

    if (!outcome.rawText) {
      const msg =
        outcome.lastError instanceof Error
          ? outcome.lastError.message
          : String(outcome.lastError);
      if (isQuotaExhaustedError(msg)) {
        const fallback = getDemoDiagnosticResponse(message, attachedKinds);
        fallback.honestyNote =
          "โควต้าฟรีของ Gemini API วันนี้เต็มชั่วคราว ระบบจึงสลับมาแสดงคำแนะนำเบื้องต้นให้ก่อนโดยอัตโนมัติครับ";
        return NextResponse.json({
          diagnostic: fallback,
          isDemo: true,
          modelUsed: "demo",
        });
      }
      throw outcome.lastError ?? new Error("Empty response from Gemini");
    }

    const diagnostic = extractAndNormalizeDiagnostic(outcome.rawText);
    return NextResponse.json({
      diagnostic,
      isDemo: false,
      modelUsed: outcome.modelUsed,
    });
  } catch (error) {
    console.error("Diagnose API error:", error);
    const rawMsg = error instanceof Error ? error.message : String(error);
    const status = isHighDemandError(rawMsg)
      ? 503
      : isQuotaExhaustedError(rawMsg)
      ? 429
      : isTimeoutError(rawMsg)
      ? 504
      : 500;
    return NextResponse.json(
      {
        error: formatFriendlyApiError(error),
      },
      { status }
    );
  }
}
