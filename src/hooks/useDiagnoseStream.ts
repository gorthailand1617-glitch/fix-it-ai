"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createAssistantMessage,
  createErrorMessage,
  normalizeMessageAttachments,
} from "@/lib/case-helpers";
import { parseDiagnoseStreamLine } from "@/lib/gemini-errors";
import { prepareAttachmentsForDiagnosis } from "@/lib/workspace-media";
import {
  ChatMessage,
  DiagnoseStreamEvent,
  ExplanationMode,
  LoadingProgress,
  ModelProfileId,
  RepairCase,
  RepairCategory,
  ToastItem,
} from "@/types/repair";

interface UseDiagnoseStreamParams {
  explanationMode: ExplanationMode;
  modelProfile: ModelProfileId;
  rawFileMapRef: React.MutableRefObject<Map<string, File>>;
  setCases: React.Dispatch<React.SetStateAction<RepairCase[]>>;
  addToast: (tone: ToastItem["tone"], message: string) => void;
}

export function useDiagnoseStream({
  explanationMode,
  modelProfile,
  rawFileMapRef,
  setCases,
  addToast,
}: UseDiagnoseStreamParams) {
  const [isLoading, setIsLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] =
    useState<LoadingProgress | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const cancelRequest = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const executeDiagnosis = useCallback(
    async ({
      targetCaseId,
      userMsg,
      priorMessages,
      category,
      assetContext,
    }: {
      targetCaseId: string;
      userMsg: ChatMessage;
      priorMessages: ChatMessage[];
      category: RepairCategory;
      assetContext?: string;
    }) => {
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsLoading(true);
      setLoadingProgress({
        stage: "connecting",
        message: "กำลังส่งข้อมูลให้ AI วิเคราะห์...",
      });

      try {
        const attachmentsPayload = await prepareAttachmentsForDiagnosis({
          attachments: normalizeMessageAttachments(userMsg),
          rawFileMap: rawFileMapRef.current,
          signal: controller.signal,
          onUploadProgress: (message) => {
            setLoadingProgress({
              stage: "uploading",
              message,
            });
          },
          onAttachmentsUpdated: (snapshot) => {
            setCases((prev) =>
              prev.map((c) =>
                c.id === targetCaseId
                  ? {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === userMsg.id ? { ...m, attachments: snapshot } : m
                      ),
                    }
                  : c
              )
            );
          },
        });

        setLoadingProgress({
          stage: "connecting",
          message: "กำลังส่งข้อมูลให้ AI วิเคราะห์...",
        });

        const res = await fetch("/api/diagnose", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            message: userMsg.text,
            attachments: attachmentsPayload,
            category,
            mode: explanationMode,
            modelProfile,
            ...(assetContext ? { assetContext } : {}),
            stream: true,
            history: priorMessages.slice(-8).map((m) => ({
              role: m.role,
              text: m.text,
              diagnostic: m.diagnostic,
            })),
          }),
        });

        const contentType = res.headers.get("content-type") || "";
        if (!res.ok) {
          const rawErrText = await res.text().catch(() => "");
          let parsedErrMessage = "";
          if (rawErrText.trim()) {
            try {
              const errData = JSON.parse(rawErrText) as { error?: unknown };
              if (
                typeof errData?.error === "string" &&
                errData.error.trim()
              ) {
                parsedErrMessage = errData.error.trim();
              }
            } catch {
              // non-JSON proxy/host error body
            }
          }
          if (parsedErrMessage) {
            throw new Error(parsedErrMessage);
          }
          if (res.status === 504 || res.status === 524) {
            throw new Error(
              "เซิร์ฟเวอร์ใช้เวลานานเกินกำหนด (Timeout) กรุณากด 'ลองวิเคราะห์ใหม่' ครับ"
            );
          }
          if (res.status === 413) {
            throw new Error(
              "ขนาดข้อมูลหรือไฟล์แนบใหญ่เกินกำหนด กรุณาลดขนาดหรือจำนวนไฟล์แล้วลองใหม่ครับ"
            );
          }
          if (res.status === 502 || res.status === 503) {
            throw new Error(
              "เซิร์ฟเวอร์ไม่ว่างชั่วคราว กรุณารอสักครู่แล้วกด 'ลองวิเคราะห์ใหม่' ครับ"
            );
          }
          throw new Error(
            "ไม่สามารถเชื่อมต่อ AI ได้ในขณะนี้ กรุณาลองใหม่อีกครั้งครับ"
          );
        }

        if (contentType.includes("application/x-ndjson") && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let receivedResult = false;

          const handleEvent = (event: DiagnoseStreamEvent) => {
            if (event.type === "status") {
              setLoadingProgress((prev) => ({
                ...prev,
                stage: event.stage,
                message: event.message,
                model: event.model ?? prev?.model,
              }));
            } else if (event.type === "preview") {
              setLoadingProgress((prev) => ({
                stage: prev?.stage || "analyzing",
                message: prev?.message || "กำลังวิเคราะห์อาการ...",
                model: prev?.model,
                previewHeadline: event.headline ?? prev?.previewHeadline,
                previewRiskLevel: event.riskLevel ?? prev?.previewRiskLevel,
                previewRiskSummary:
                  event.riskSummary ?? prev?.previewRiskSummary,
                previewSummary: event.summaryTable ?? prev?.previewSummary,
                previewStepTitles: event.stepTitles ?? prev?.previewStepTitles,
              }));
            } else if (event.type === "result") {
              receivedResult = true;
              const assistantMsg = createAssistantMessage(
                event.diagnostic,
                Boolean(event.isDemo),
                typeof event.modelUsed === "string"
                  ? event.modelUsed
                  : undefined
              );
              setCases((prev) =>
                prev.map((c) =>
                  c.id === targetCaseId
                    ? {
                        ...c,
                        messages: [...c.messages, assistantMsg],
                        updatedAt: assistantMsg.timestamp,
                      }
                    : c
                )
              );
            } else if (event.type === "error") {
              throw new Error(
                event.error || "เกิดข้อผิดพลาดในการวิเคราะห์อาการ"
              );
            }
          };

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";

            for (const line of lines) {
              const event = parseDiagnoseStreamLine(line);
              if (event) {
                handleEvent(event);
              }
            }
          }

          const trailingEvent = parseDiagnoseStreamLine(buffer);
          if (trailingEvent) {
            handleEvent(trailingEvent);
          }

          if (!receivedResult && !controller.signal.aborted) {
            throw new Error(
              "ไม่ได้รับผลลัพธ์การวิเคราะห์จากเซิร์ฟเวอร์ (อาจหมดเวลาเชื่อมต่อ) กรุณากด 'ลองวิเคราะห์ใหม่' ครับ"
            );
          }
        } else {
          const rawBodyText = await res.text();
          let data: {
            diagnostic?: Parameters<typeof createAssistantMessage>[0];
            isDemo?: unknown;
            modelUsed?: unknown;
          };
          try {
            data = JSON.parse(rawBodyText) as typeof data;
          } catch {
            throw new Error(
              "การเชื่อมต่อกับเซิร์ฟเวอร์ขัดข้องหรือหมดเวลาระหว่างวิเคราะห์ กรุณากด 'ลองวิเคราะห์ใหม่' ครับ"
            );
          }
          if (!data || !data.diagnostic) {
            throw new Error(
              "การเชื่อมต่อกับเซิร์ฟเวอร์ขัดข้องหรือหมดเวลาระหว่างวิเคราะห์ กรุณากด 'ลองวิเคราะห์ใหม่' ครับ"
            );
          }
          const assistantMsg = createAssistantMessage(
            data.diagnostic,
            Boolean(data.isDemo),
            typeof data.modelUsed === "string" ? data.modelUsed : undefined
          );
          setCases((prev) =>
            prev.map((c) =>
              c.id === targetCaseId
                ? {
                    ...c,
                    messages: [...c.messages, assistantMsg],
                    updatedAt: assistantMsg.timestamp,
                  }
                : c
            )
          );
        }
      } catch (err) {
        const isAborted =
          (err instanceof DOMException && err.name === "AbortError") ||
          controller.signal.aborted;

        if (isAborted) {
          const cancelMsg = createErrorMessage(
            "ยกเลิกการวิเคราะห์แล้ว — คุณสามารถกดลองวิเคราะห์ใหม่ได้ทุกเมื่อ"
          );
          setCases((prev) =>
            prev.map((c) =>
              c.id === targetCaseId
                ? { ...c, messages: [...c.messages, cancelMsg] }
                : c
            )
          );
          addToast("info", "ยกเลิกการวิเคราะห์แล้ว");
          return;
        }

        const errorMsg = createErrorMessage(
          err instanceof Error
            ? `เกิดข้อผิดพลาด: ${err.message}`
            : "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ"
        );
        setCases((prev) =>
          prev.map((c) =>
            c.id === targetCaseId
              ? { ...c, messages: [...c.messages, errorMsg] }
              : c
          )
        );
      } finally {
        abortControllerRef.current = null;
        setIsLoading(false);
        setLoadingProgress(null);
      }
    },
    [addToast, explanationMode, modelProfile, rawFileMapRef, setCases]
  );

  return {
    isLoading,
    loadingProgress,
    executeDiagnosis,
    cancelRequest,
  };
}
