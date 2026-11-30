"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ClipboardCheck,
  Download,
  Menu,
  Moon,
  Sun,
  UploadCloud,
  Warehouse,
  WifiOff,
} from "lucide-react";
import CaseSidebar from "@/components/CaseSidebar";
import ChatComposer, { ChatComposerHandle } from "@/components/ChatComposer";
import ChatMessageList from "@/components/ChatMessageList";
import FieldModeModal from "@/components/FieldModeModal";
import GarageModal from "@/components/GarageModal";
import ImageLightbox from "@/components/ImageLightbox";
import MobileBottomNav, { MobileNavTab } from "@/components/MobileBottomNav";
import MobileSettingsSheet from "@/components/MobileSettingsSheet";
import RepairSheetModal from "@/components/RepairSheetModal";
import ToastContainer from "@/components/ToastContainer";
import WelcomeScreen from "@/components/WelcomeScreen";
import WizardBottomSheet from "@/components/WizardBottomSheet";
import WizardPanel from "@/components/WizardPanel";
import { useDiagnoseStream } from "@/hooks/useDiagnoseStream";
import { usePwaStatus } from "@/hooks/usePwaStatus";
import { useRepairCases } from "@/hooks/useRepairCases";
import { useTheme } from "@/hooks/useTheme";
import {
  createEmptyCase,
  createToast,
  createUserMessage,
  normalizeMessageAttachments,
} from "@/lib/case-helpers";
import { CASE_STATUS_META } from "@/lib/categories";
import { GEMINI_MODEL_OPTIONS } from "@/lib/models";
import { processIncomingFiles } from "@/lib/workspace-media";
import {
  CaseStatus,
  ChatMessage,
  DiagnosticResponse,
  EquipmentAsset,
  FileAttachment,
  ModelProfileId,
  RepairCategory,
  ToastItem,
} from "@/types/repair";

export default function FixItWorkspace() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);
  const [wizardDismissedForMsgId, setWizardDismissedForMsgId] = useState<
    string | null
  >(null);
  const [wizardSheetOpen, setWizardSheetOpen] = useState(false);
  const [wizardHighlighted, setWizardHighlighted] = useState(false);
  const [showMobileSettings, setShowMobileSettings] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    name: string;
  } | null>(null);
  const [showRepairSheet, setShowRepairSheet] = useState(false);
  const [showGarageModal, setShowGarageModal] = useState(false);
  const [fieldModeState, setFieldModeState] = useState<{
    data: DiagnosticResponse;
    messageId?: string;
    initialStepIndex: number;
  } | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const lastAssistantMsgIdRef = useRef<string | null>(null);
  const wizardAsideRef = useRef<HTMLElement | null>(null);
  const wizardHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const sendMessageRef = useRef<
    (overrideText?: string, overrideCategory?: RepairCategory) => void
  >(() => {});
  const retryMessageRef = useRef<(errorMessageId: string) => void>(() => {});
  const dragCounterRef = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composerRef = useRef<ChatComposerHandle | null>(null);
  const attachmentsRef = useRef<FileAttachment[]>([]);
  const rawFileMapRef = useRef<Map<string, File>>(new Map());
  const objectUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (
      tone: ToastItem["tone"],
      message: string,
      options?: { actionLabel?: string; onAction?: () => void }
    ) => {
      const toast = createToast(tone, message, options);
      setToasts((prev) => [...prev.slice(-3), toast]);
      const durationMs = options?.onAction ? 6000 : 4500;
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, durationMs);
    },
    []
  );

  const { themePreference, isDark, setThemePreference, toggleDarkLight } =
    useTheme();
  const { isOnline, canInstall, triggerInstall } = usePwaStatus();

  const {
    cases,
    setCases,
    activeCase,
    setActiveCaseId,
    assets,
    explanationMode,
    modelProfile,
    selectCase,
    createNewCase,
    startCaseWithAsset,
    deleteCaseWithUndo,
    renameCase,
    changeCaseStatus,
    changeActiveCaseCategory,
    updateCaseResolution,
    toggleStep,
    toggleSafetyAck,
    saveAsset,
    deleteAsset,
    changeExplanationMode,
    changeModelProfile,
  } = useRepairCases(addToast);

  const { isLoading, loadingProgress, executeDiagnosis, cancelRequest } =
    useDiagnoseStream({
      explanationMode,
      modelProfile,
      rawFileMapRef,
      setCases,
      addToast,
    });

  useEffect(() => {
    const objectUrls = objectUrlsRef.current;
    const rawFiles = rawFileMapRef.current;
    return () => {
      if (wizardHighlightTimerRef.current) {
        clearTimeout(wizardHighlightTimerRef.current);
      }
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
      objectUrls.clear();
      rawFiles.clear();
    };
  }, []);

  const handleCloseSidebar = useCallback(() => {
    setSidebarOpen(false);
  }, []);

  const handleOpenGarage = useCallback(() => {
    setSidebarOpen(false);
    setShowGarageModal(true);
  }, []);

  const handleSelectCase = useCallback(
    (id: string) => {
      selectCase(id);
      setWizardSheetOpen(false);
      setSidebarOpen(false);
    },
    [selectCase]
  );

  const handleNewCase = useCallback(
    (category: RepairCategory = "automotive") => {
      createNewCase(category);
      setWizardDismissedForMsgId(null);
      setWizardSheetOpen(false);
      setSidebarOpen(false);
    },
    [createNewCase]
  );

  const handleStartCaseWithAsset = useCallback(
    (asset: EquipmentAsset) => {
      startCaseWithAsset(asset);
      setWizardDismissedForMsgId(null);
      setWizardSheetOpen(false);
      setShowGarageModal(false);
      setSidebarOpen(false);
      requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    },
    [startCaseWithAsset]
  );

  const handleDeleteCase = useCallback(
    (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      deleteCaseWithUndo(id);
    },
    [deleteCaseWithUndo]
  );

  const handleQuickReply = useCallback((prefix: string) => {
    setInput(prefix);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(prefix.length, prefix.length);
      }
    });
  }, []);

  const stableOnQuickSend = useCallback((msg: string) => {
    sendMessageRef.current(msg);
  }, []);

  const stableOnRetryMessage = useCallback((errorMessageId: string) => {
    retryMessageRef.current(errorMessageId);
  }, []);

  const handleRemoveAttachment = useCallback((idx: number) => {
    const target = attachmentsRef.current[idx];
    if (target) {
      if (target.id) {
        rawFileMapRef.current.delete(target.id);
      }
      if (target.previewUrl && objectUrlsRef.current.has(target.previewUrl)) {
        URL.revokeObjectURL(target.previewUrl);
        objectUrlsRef.current.delete(target.previewUrl);
      }
    }
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const registerPreviewUrl = useCallback((file: File): string => {
    const url = URL.createObjectURL(file);
    objectUrlsRef.current.add(url);
    return url;
  }, []);

  const processFiles = useCallback(
    async (files: FileList | File[]) => {
      const newAttachments = await processIncomingFiles({
        files,
        existingAttachments: attachmentsRef.current,
        rawFileMap: rawFileMapRef.current,
        registerPreviewUrl,
        onToast: addToast,
      });
      if (newAttachments.length > 0) {
        setAttachments((prev) => [...prev, ...newAttachments].slice(0, 6));
      }
    },
    [addToast, registerPreviewUrl]
  );

  const sendMessage = async (
    overrideText?: string,
    overrideCategory?: RepairCategory
  ) => {
    if (isLoading) return;
    if (!isOnline) {
      addToast(
        "warning",
        "ขณะนี้กำลังออฟไลน์ — ยังเปิดอ่านประวัติเคสเก่าได้ แต่ต้องต่อเน็ตเพื่อวิเคราะห์อาการใหม่ครับ"
      );
      return;
    }

    const textToSend = (overrideText ?? input).trim();
    if (!textToSend && attachments.length === 0) return;

    let targetCase = activeCase;
    let isBrandNewCase = false;
    if (!targetCase) {
      targetCase = createEmptyCase(overrideCategory ?? "automotive");
      isBrandNewCase = true;
      setCases([targetCase]);
      setActiveCaseId(targetCase.id);
    }

    const currentAttachments = attachments;
    const userMsg = createUserMessage(textToSend, currentAttachments);

    if (!overrideText) setInput("");
    setAttachments([]);
    setWizardDismissedForMsgId(null);
    setWizardSheetOpen(false);

    const updatedTitle =
      targetCase.messages.length === 0
        ? (
            textToSend ||
            currentAttachments[0]?.name ||
            "วิเคราะห์จากไฟล์แนบ"
          ).slice(0, 36)
        : targetCase.title;

    const updatedCategory =
      targetCase.messages.length === 0 && overrideCategory
        ? overrideCategory
        : targetCase.category;

    const priorMessages = targetCase.messages;

    if (!isBrandNewCase) {
      setCases((prev) =>
        prev.map((c) =>
          c.id === targetCase.id
            ? {
                ...c,
                title: updatedTitle,
                category: updatedCategory,
                messages: [...c.messages, userMsg],
                updatedAt: userMsg.timestamp,
              }
            : c
        )
      );
    } else {
      setCases([
        {
          ...targetCase,
          title: updatedTitle,
          category: updatedCategory,
          messages: [userMsg],
          updatedAt: userMsg.timestamp,
        },
      ]);
    }

    await executeDiagnosis({
      targetCaseId: targetCase.id,
      userMsg,
      priorMessages,
      category: updatedCategory,
      assetContext: targetCase.assetSummary,
    });
  };

  const handleRetryMessage = async (errorMessageId: string) => {
    if (isLoading || !activeCase) return;

    const errIdx = activeCase.messages.findIndex(
      (m) => m.id === errorMessageId
    );
    if (errIdx === -1) return;

    let userIdx = -1;
    for (let i = errIdx - 1; i >= 0; i--) {
      if (activeCase.messages[i].role === "user") {
        userIdx = i;
        break;
      }
    }
    if (userIdx === -1) return;

    const rawUserMsg = activeCase.messages[userIdx];
    const normalizedUserMsg: ChatMessage = {
      ...rawUserMsg,
      attachments: normalizeMessageAttachments(rawUserMsg),
    };
    const priorMessages = activeCase.messages.slice(0, userIdx);

    setCases((prev) =>
      prev.map((c) =>
        c.id === activeCase.id
          ? {
              ...c,
              messages: c.messages.filter((m) => m.id !== errorMessageId),
            }
          : c
      )
    );

    await executeDiagnosis({
      targetCaseId: activeCase.id,
      userMsg: normalizedUserMsg,
      priorMessages,
      category: activeCase.category,
      assetContext: activeCase.assetSummary,
    });
  };

  useEffect(() => {
    sendMessageRef.current = sendMessage;
    retryMessageRef.current = handleRetryMessage;
  });

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingFiles(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processFiles(e.dataTransfer.files);
    }
  };

  const lastAssistantMsg = activeCase?.messages
    .slice()
    .reverse()
    .find((m) => m.role === "assistant");

  const lastAssistantMsgId = lastAssistantMsg?.id ?? null;

  useEffect(() => {
    lastAssistantMsgIdRef.current = lastAssistantMsgId;
  }, [lastAssistantMsgId]);

  const handleDismissWizard = useCallback(() => {
    if (lastAssistantMsgIdRef.current) {
      setWizardDismissedForMsgId(lastAssistantMsgIdRef.current);
    }
    setWizardSheetOpen(false);
  }, []);

  const stableOnWizardSubmit = useCallback((formatted: string) => {
    setWizardSheetOpen(false);
    sendMessageRef.current(formatted);
  }, []);

  const handleFocusWizard = useCallback(() => {
    setWizardDismissedForMsgId(null);
    setWizardSheetOpen(true);
    setWizardHighlighted(true);
    if (wizardHighlightTimerRef.current) {
      clearTimeout(wizardHighlightTimerRef.current);
    }
    wizardHighlightTimerRef.current = setTimeout(() => {
      wizardHighlightTimerRef.current = null;
      setWizardHighlighted(false);
    }, 1500);
    requestAnimationFrame(() => {
      wizardAsideRef.current?.focus({ preventScroll: true });
    });
  }, []);

  const handleOpenFieldMode = useCallback(
    (
      data: DiagnosticResponse,
      messageId?: string,
      initialStepIndex: number = 0
    ) => {
      setFieldModeState({ data, messageId, initialStepIndex });
    },
    []
  );

  const handleMobileNavTab = (tab: MobileNavTab) => {
    if (tab === "diagnose") {
      setSidebarOpen(false);
      setShowGarageModal(false);
      setShowMobileSettings(false);
    } else if (tab === "cases") {
      setShowGarageModal(false);
      setShowMobileSettings(false);
      setSidebarOpen(true);
    } else if (tab === "garage") {
      setSidebarOpen(false);
      setShowMobileSettings(false);
      setShowGarageModal(true);
    } else if (tab === "settings") {
      setSidebarOpen(false);
      setShowGarageModal(false);
      setShowMobileSettings(true);
    }
  };

  const activeMobileTab: MobileNavTab = sidebarOpen
    ? "cases"
    : showGarageModal
    ? "garage"
    : showMobileSettings
    ? "settings"
    : "diagnose";

  const availableWizardQuestions =
    lastAssistantMsg &&
    activeCase?.messages[activeCase.messages.length - 1]?.id ===
      lastAssistantMsg.id
      ? lastAssistantMsg.diagnostic?.wizardQuestions || []
      : [];

  const isWizardDismissed = Boolean(
    lastAssistantMsg && lastAssistantMsg.id === wizardDismissedForMsgId
  );
  const activeWizardQuestions = isWizardDismissed
    ? []
    : availableWizardQuestions;
  const hasActiveWizard = activeWizardQuestions.length > 0;

  const hasAnyDiagnostic = Boolean(
    activeCase?.messages.some((m) => m.role === "assistant" && m.diagnostic)
  );
  const currentStatus: CaseStatus = activeCase?.status ?? "diagnosing";
  const statusMeta = CASE_STATUS_META[currentStatus];

  return (
    <>
      <div
        className={`flex h-dvh overflow-hidden bg-slate-50 dark:bg-slate-950 ${
          showRepairSheet || showGarageModal || fieldModeState
            ? "print:hidden"
            : ""
        }`}
      >
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />

        <CaseSidebar
          cases={cases}
          activeCaseId={activeCase?.id || ""}
          assetCount={assets.length}
          isOpen={sidebarOpen}
          isDark={isDark}
          onToggleTheme={toggleDarkLight}
          onClose={handleCloseSidebar}
          onNewCase={handleNewCase}
          onOpenGarage={handleOpenGarage}
          onSelectCase={handleSelectCase}
          onDeleteCase={handleDeleteCase}
          onRenameCase={renameCase}
        />

        <div
          className="flex-1 flex flex-col min-w-0 relative"
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {isDraggingFiles && (
            <div className="absolute inset-0 z-30 bg-orange-50/90 dark:bg-orange-950/90 backdrop-blur-xs border-2 border-dashed border-orange-500 m-3 rounded-2xl flex flex-col items-center justify-center gap-2 pointer-events-none">
              <UploadCloud className="w-10 h-10 text-orange-600 dark:text-orange-400" />
              <p className="text-sm font-bold text-orange-900 dark:text-orange-100">
                วางรูปภาพหรือไฟล์แนบที่นี่
              </p>
              <p className="text-xs text-orange-700 dark:text-orange-300">
                รองรับรูปภาพ, วิดีโอ (สูงสุด 50 MB), เสียง (สูงสุด 20 MB), PDF
                และไฟล์ Log (สูงสุด 6 ไฟล์)
              </p>
            </div>
          )}

          <header className="h-12 md:h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 md:px-4 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="min-w-[40px] min-h-[40px] -ml-1 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden shrink-0"
                aria-label="เปิดแถบเมนูเคสซ่อม"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate min-w-0 flex-1 md:flex-none md:max-w-[220px] lg:max-w-xs">
                {activeCase?.title || "Fix it AI"}
              </span>

              {activeCase && (
                <select
                  aria-label="สถานะเคสซ่อม"
                  value={currentStatus}
                  onChange={(e) =>
                    changeCaseStatus(e.target.value as CaseStatus)
                  }
                  className={`hidden md:block rounded-full border px-2.5 py-1 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-orange-400 cursor-pointer shrink-0 ${statusMeta.badgeClass}`}
                >
                  <option value="diagnosing">กำลังตรวจเช็ก</option>
                  <option value="waiting_parts">รออะไหล่</option>
                  <option value="resolved">ซ่อมเสร็จแล้ว</option>
                </select>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <select
                aria-label="เลือกรุ่นโมเดล AI"
                value={modelProfile}
                onChange={(e) =>
                  changeModelProfile(e.target.value as ModelProfileId)
                }
                title="เลือกระดับความเร็วและความละเอียดของ AI"
                className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-orange-300 focus:outline-none focus:ring-2 focus:ring-orange-400 cursor-pointer"
              >
                {GEMINI_MODEL_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.shortLabel}
                  </option>
                ))}
              </select>

              <div
                className="hidden md:inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-semibold"
                role="group"
                aria-label="ระดับคำอธิบายของ AI"
              >
                <button
                  type="button"
                  onClick={() => changeExplanationMode("beginner")}
                  title="โหมดมือใหม่: อธิบายเข้าใจง่าย ไม่เน้นศัพท์เทคนิค"
                  className={`px-2.5 py-1 rounded-lg transition-colors ${
                    explanationMode === "beginner"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white"
                  }`}
                >
                  มือใหม่
                </button>
                <button
                  type="button"
                  onClick={() => changeExplanationMode("technician")}
                  title="โหมดช่าง: เจาะลึกจุดวัดไฟ ค่าความต้านทาน โค้ด OBD และลำดับวงจร"
                  className={`px-2.5 py-1 rounded-lg transition-colors ${
                    explanationMode === "technician"
                      ? "bg-orange-600 text-white shadow-2xs"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white"
                  }`}
                >
                  โหมดช่าง
                </button>
              </div>

              {canInstall && (
                <button
                  type="button"
                  onClick={() => void triggerInstall()}
                  className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800 hover:bg-orange-100 transition-colors"
                  title="ติดตั้ง Fix it AI เป็นแอป"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ติดตั้งแอป</span>
                </button>
              )}

              {hasAnyDiagnostic && (
                <button
                  type="button"
                  onClick={() => setShowRepairSheet(true)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-slate-800 text-white hover:bg-slate-800 dark:hover:bg-slate-700 border border-transparent dark:border-slate-700 transition-colors"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-orange-400" />
                  <span className="hidden sm:inline">ใบสรุปส่งช่าง</span>
                  <span className="sm:hidden">สรุป</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleDarkLight}
                className="hidden md:flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-orange-300 transition-colors"
                title={isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด (โรงรถ)"}
                aria-label="สลับโหมดสว่าง/มืด"
              >
                {isDark ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>
            </div>
          </header>

          {!isOnline && (
            <div className="bg-amber-50 dark:bg-amber-950/70 border-b border-amber-200 dark:border-amber-800 px-3 sm:px-4 py-1.5 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2 shrink-0">
              <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="truncate">
                โหมดออฟไลน์ — ยังเปิดดูประวัติเคสและ My Garage ได้ตามปกติ (ต่อเน็ตเพื่อวิเคราะห์อาการใหม่)
              </span>
            </div>
          )}

          {activeCase?.assetSummary && (
            <div className="bg-orange-50/70 dark:bg-orange-950/30 border-b border-orange-100 dark:border-slate-800 px-3 sm:px-4 py-1.5 text-xs text-orange-900 dark:text-orange-200 flex items-center gap-2 shrink-0">
              <Warehouse className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
              <span className="truncate">
                <span className="font-semibold">อุปกรณ์ที่ผูกกับเคสนี้: </span>
                {activeCase.assetSummary}
              </span>
            </div>
          )}

          <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
            <main className="flex-1 min-w-0 min-h-0 overflow-y-auto px-2.5 sm:px-5 py-3 sm:py-5">
              <div className="max-w-3xl mx-auto space-y-4 sm:space-y-6">
                {(!activeCase || activeCase.messages.length === 0) && (
                  <WelcomeScreen
                    assets={assets}
                    activeCategory={activeCase?.category ?? "automotive"}
                    explanationMode={explanationMode}
                    onChangeExplanationMode={changeExplanationMode}
                    onSelectCategory={(cat) => {
                      changeActiveCaseCategory(cat);
                      requestAnimationFrame(() => {
                        textareaRef.current?.focus();
                      });
                    }}
                    onTryExample={(prompt, category) =>
                      void sendMessage(prompt, category)
                    }
                    onSelectAsset={handleStartCaseWithAsset}
                    onOpenGarage={() => setShowGarageModal(true)}
                    onQuickCapture={(captureMode) => {
                      if (captureMode === "photo") {
                        composerRef.current?.triggerPhoto();
                      } else if (captureMode === "video") {
                        composerRef.current?.triggerVideo();
                      } else {
                        composerRef.current?.triggerAudioRecord();
                      }
                    }}
                  />
                )}

                {activeCase && activeCase.messages.length > 0 && (
                  <ChatMessageList
                    messages={activeCase.messages}
                    category={activeCase.category}
                    isLoading={isLoading}
                    loadingProgress={loadingProgress}
                    completedSteps={activeCase.completedSteps}
                    acknowledgedSafety={activeCase.acknowledgedSafety}
                    onCancelLoading={cancelRequest}
                    onRetryMessage={stableOnRetryMessage}
                    onToggleStep={toggleStep}
                    onToggleSafetyAck={toggleSafetyAck}
                    onQuickReply={handleQuickReply}
                    onQuickSend={stableOnQuickSend}
                    onPreviewImage={setLightboxImage}
                    activeWizardMsgId={
                      availableWizardQuestions.length > 0
                        ? lastAssistantMsg?.id
                        : undefined
                    }
                    activeWizardCount={availableWizardQuestions.length}
                    onFocusWizard={handleFocusWizard}
                    onOpenFieldMode={handleOpenFieldMode}
                  />
                )}
              </div>
            </main>

            {/* Desktop Wizard Aside */}
            {hasActiveWizard && (
              <aside
                ref={wizardAsideRef}
                tabIndex={-1}
                aria-label="ตอบคำถามช่วยวิเคราะห์"
                className="hidden md:flex md:flex-col md:w-[300px] lg:w-[350px] xl:w-[390px] shrink-0 md:border-l-2 md:border-orange-200/80 dark:md:border-slate-800 md:shadow-[-6px_0_20px_-12px_rgba(234,88,12,0.22)] bg-white dark:bg-slate-900 outline-none"
              >
                <WizardPanel
                  key={lastAssistantMsg?.id}
                  questions={activeWizardQuestions}
                  disabled={isLoading}
                  isHighlighted={wizardHighlighted}
                  onDismiss={handleDismissWizard}
                  onSubmit={stableOnWizardSubmit}
                />
              </aside>
            )}
          </div>

          {/* Mobile Thumb-Zone Wizard Bar & Bottom Sheet */}
          {hasActiveWizard && (
            <WizardBottomSheet
              questions={activeWizardQuestions}
              isOpen={wizardSheetOpen}
              isLoading={isLoading}
              isHighlighted={wizardHighlighted}
              onOpen={() => setWizardSheetOpen(true)}
              onClose={() => setWizardSheetOpen(false)}
              onDismiss={handleDismissWizard}
              onSubmit={stableOnWizardSubmit}
            />
          )}

          <ChatComposer
            input={input}
            onInputChange={setInput}
            textareaRef={textareaRef}
            composerRef={composerRef}
            attachments={attachments}
            onFilesSelected={processFiles}
            onRemoveAttachment={handleRemoveAttachment}
            onPreviewImage={setLightboxImage}
            onVoiceError={(msg) => addToast("warning", msg)}
            onSend={(override) => void sendMessage(override)}
            isLoading={isLoading}
            hasMessages={Boolean(activeCase && activeCase.messages.length > 0)}
            activeCategory={activeCase?.category}
          />

          <MobileBottomNav
            activeTab={activeMobileTab}
            caseCount={cases.length}
            assetCount={assets.length}
            hasCustomSettings={
              explanationMode === "technician" ||
              modelProfile !== "auto" ||
              themePreference !== "system"
            }
            onSelectTab={handleMobileNavTab}
          />
        </div>
      </div>

      <MobileSettingsSheet
        isOpen={showMobileSettings}
        activeCase={activeCase}
        explanationMode={explanationMode}
        modelProfile={modelProfile}
        themePreference={themePreference}
        canInstallPwa={canInstall}
        onClose={() => setShowMobileSettings(false)}
        onChangeCaseStatus={changeCaseStatus}
        onUpdateCaseResolution={updateCaseResolution}
        onChangeExplanationMode={changeExplanationMode}
        onChangeModelProfile={changeModelProfile}
        onChangeTheme={setThemePreference}
        onInstallPwa={() => void triggerInstall()}
      />

      {fieldModeState && (
        <FieldModeModal
          data={fieldModeState.data}
          messageId={fieldModeState.messageId}
          initialStepIndex={fieldModeState.initialStepIndex}
          completedSteps={activeCase?.completedSteps}
          onToggleStep={toggleStep}
          onQuickSend={stableOnQuickSend}
          onQuickReply={handleQuickReply}
          onTriggerCamera={() => composerRef.current?.triggerPhoto()}
          onClose={() => setFieldModeState(null)}
        />
      )}

      <ImageLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />

      {showRepairSheet && activeCase && (
        <RepairSheetModal
          repairCase={activeCase}
          onClose={() => setShowRepairSheet(false)}
          onCopySuccess={(msg) => addToast("success", msg)}
          onUpdateCaseResolution={updateCaseResolution}
        />
      )}

      {showGarageModal && (
        <GarageModal
          assets={assets}
          cases={cases}
          onClose={() => setShowGarageModal(false)}
          onSaveAsset={saveAsset}
          onDeleteAsset={deleteAsset}
          onStartCaseWithAsset={handleStartCaseWithAsset}
          onSelectCase={handleSelectCase}
        />
      )}
    </>
  );
}
