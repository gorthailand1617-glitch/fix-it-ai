"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Copy,
  ExternalLink,
  GitBranch,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Package,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Square,
  Volume2,
  Wrench,
} from "lucide-react";
import {
  buildShopeeAffiliateLink,
  hasActiveAffiliateConfig,
} from "@/lib/affiliate";
import { getModelDisplayName, isGemini4Model } from "@/lib/models";
import {
  isSpeechSynthesisSupported,
  speakThaiText,
  stopSpeaking,
} from "@/lib/speech";
import { DiagnosticResponse, RepairCategory, RiskLevel } from "@/types/repair";
import MermaidDiagram from "./MermaidDiagram";

type CardTab = "steps" | "visual" | "parts";

interface DiagnosticCardProps {
  data: DiagnosticResponse;
  category?: RepairCategory;
  isDemo?: boolean;
  modelUsed?: string;
  messageId?: string;
  completedSteps?: Record<string, boolean>;
  onToggleStep?: (stepKey: string) => void;
  safetyAcknowledged?: boolean;
  onToggleSafetyAck?: (messageId: string) => void;
  onQuickReply?: (text: string) => void;
  onQuickSend?: (text: string) => void;
  isLoading?: boolean;
  wizardQuestionCount?: number;
  onFocusWizard?: () => void;
  onOpenFieldMode?: (
    data: DiagnosticResponse,
    messageId?: string,
    initialStepIndex?: number
  ) => void;
}

const emptySubscribe = () => () => {};

const RISK_CONFIG: Record<
  RiskLevel,
  {
    label: string;
    badge: string;
    bg: string;
    border: string;
    text: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  safe: {
    label: "ทำเองได้ปลอดภัย",
    badge: "bg-emerald-600 text-white",
    bg: "bg-emerald-50/90 dark:bg-emerald-950/35",
    border: "border-emerald-200 dark:border-emerald-800/80",
    text: "text-emerald-900 dark:text-emerald-200",
    icon: ShieldCheck,
  },
  caution: {
    label: "ทำได้ — ต้องระวังพิเศษ",
    badge: "bg-amber-500 text-white",
    bg: "bg-amber-50/90 dark:bg-amber-950/35",
    border: "border-amber-200 dark:border-amber-800/80",
    text: "text-amber-950 dark:text-amber-200",
    icon: AlertTriangle,
  },
  danger: {
    label: "อันตราย — ควรเรียกช่าง",
    badge: "bg-rose-600 text-white",
    bg: "bg-rose-50/90 dark:bg-rose-950/40",
    border: "border-rose-200 dark:border-rose-800/80",
    text: "text-rose-950 dark:text-rose-200",
    icon: ShieldAlert,
  },
};

function DiagnosticCard({
  data,
  category,
  isDemo,
  modelUsed,
  messageId,
  completedSteps,
  onToggleStep,
  safetyAcknowledged,
  onToggleSafetyAck,
  onQuickReply,
  onQuickSend,
  isLoading,
  wizardQuestionCount,
  onFocusWizard,
  onOpenFieldMode,
}: DiagnosticCardProps) {
  const hasSteps = Boolean(data.inspectionSteps && data.inspectionSteps.length > 0);
  const hasVisual = Boolean(
    data.mermaidChart ||
      (data.visualReferences && data.visualReferences.length > 0)
  );
  const hasPartsOrTools = Boolean(
    (data.toolsNeeded && data.toolsNeeded.length > 0) ||
      (data.recommendedParts && data.recommendedParts.length > 0)
  );

  const defaultTab: CardTab = hasSteps
    ? "steps"
    : hasPartsOrTools
    ? "parts"
    : "visual";

  const [activeTab, setActiveTab] = useState<CardTab>(defaultTab);
  const [showSummary, setShowSummary] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const ttsSupported = useSyncExternalStore(
    emptySubscribe,
    isSpeechSynthesisSupported,
    () => false
  );

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const risk = RISK_CONFIG[data.riskLevel] || RISK_CONFIG.caution;
  const RiskIcon = risk.icon;
  const showWizardCta = Boolean(
    wizardQuestionCount && wizardQuestionCount > 0 && onFocusWizard
  );

  const handleCopyKeyword = (text: string, idx: number) => {
    navigator.clipboard?.writeText(text);
    setCopiedIndex(idx);
    setTimeout(() => setCopiedIndex(null), 1500);
  };

  const handleToggleSpeak = (id: string, textToRead: string) => {
    if (speakingId === id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(id);
    const started = speakThaiText(textToRead, () => {
      setSpeakingId((curr) => (curr === id ? null : curr));
    });
    if (!started) {
      setSpeakingId(null);
    }
  };

  const totalSteps = data.inspectionSteps?.length || 0;
  const completedCount =
    messageId && data.inspectionSteps
      ? data.inspectionSteps.filter((step) =>
          Boolean(completedSteps?.[`${messageId}:${step.stepNumber}`])
        ).length
      : 0;
  const progressPct =
    totalSteps > 0 ? Math.round((completedCount / totalSteps) * 100) : 0;
  const partsAndToolsCount =
    (data.toolsNeeded?.length || 0) + (data.recommendedParts?.length || 0);

  return (
    <div className="space-y-3.5 sm:space-y-4 text-slate-800 dark:text-slate-100">
      {/* Headline, TTS, Field Mode & Model tag */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug flex-1 min-w-0">
            {data.headline}
          </h3>

          <div className="flex items-center gap-1.5 shrink-0">
            {isDemo && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                โหมดสาธิต
              </span>
            )}
            {!isDemo && modelUsed && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                  isGemini4Model(modelUsed)
                    ? "bg-violet-50 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 border-violet-200 dark:border-violet-800"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                }`}
                title={`วิเคราะห์โดย ${modelUsed}`}
              >
                {isGemini4Model(modelUsed) && (
                  <Sparkles className="w-3 h-3 text-violet-600 dark:text-violet-400" />
                )}
                <span>{getModelDisplayName(modelUsed)}</span>
              </span>
            )}
          </div>
        </div>

        {(ttsSupported || (hasSteps && onOpenFieldMode)) && (
          <div className="flex flex-wrap items-center gap-2">
            {hasSteps && onOpenFieldMode && (
              <button
                type="button"
                onClick={() => onOpenFieldMode(data, messageId, 0)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-900 dark:bg-orange-600 text-white hover:bg-orange-600 dark:hover:bg-orange-500 transition-colors"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>เริ่มซ่อมทีละขั้น (จอกันดับ)</span>
              </button>
            )}

            {ttsSupported && (
              <button
                type="button"
                onClick={() =>
                  handleToggleSpeak(
                    "card",
                    `${data.headline} ระดับความปลอดภัย ${risk.label} ${data.riskSummary}`
                  )
                }
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  speakingId === "card"
                    ? "bg-orange-600 text-white border-orange-600"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-orange-50 dark:hover:bg-slate-700"
                }`}
                title="อ่านหัวข้อและคำเตือนความปลอดภัยออกเสียง"
              >
                {speakingId === "card" ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span>หยุดฟัง</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>ฟังสรุป</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Safety Gatekeeper Banner */}
      <div
        className={`rounded-xl border ${risk.border} ${risk.bg} p-3 sm:p-3.5 space-y-2.5`}
      >
        <div className="flex items-start gap-3">
          <div className={`p-1.5 rounded-lg shrink-0 ${risk.badge}`}>
            <RiskIcon className="w-4 h-4" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-bold uppercase tracking-wide ${risk.text}`}
              >
                ระดับความปลอดภัย: {risk.label}
              </span>
            </div>
            <p className={`text-xs sm:text-sm leading-relaxed ${risk.text}`}>
              {data.riskSummary}
            </p>
          </div>
        </div>

        {(data.riskLevel === "caution" || data.riskLevel === "danger") &&
          messageId &&
          onToggleSafetyAck && (
            <button
              type="button"
              onClick={() => onToggleSafetyAck(messageId)}
              className={`w-full min-h-[44px] flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                safetyAcknowledged
                  ? "border-emerald-300 dark:border-emerald-700 bg-white/95 dark:bg-slate-900/90 text-emerald-900 dark:text-emerald-200"
                  : "border-black/10 dark:border-white/15 bg-white/75 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-900 text-slate-800 dark:text-slate-100"
              }`}
            >
              <span
                className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                  safetyAcknowledged
                    ? "bg-emerald-600 border-emerald-600 text-white"
                    : "border-slate-400 dark:border-slate-500 bg-white dark:bg-slate-800"
                }`}
              >
                {safetyAcknowledged && <Check className="w-3.5 h-3.5" />}
              </span>
              <span className="font-semibold leading-relaxed">
                {data.riskLevel === "danger"
                  ? "ยืนยัน: รับทราบความเสี่ยงสูง — จะตรวจเฉพาะจุดปลอดภัยหรือติดต่อช่างผู้เชี่ยวชาญ"
                  : "ยืนยัน: รับทราบข้อควรระวังและเตรียมความปลอดภัยแล้ว (สับเบรกเกอร์ / ดึงเบรกมือ / รอเครื่องเย็น)"}
              </span>
            </button>
          )}
      </div>

      {/* Checklist Progress Bar */}
      {messageId && totalSteps > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-600 dark:text-slate-300">
              ความคืบหน้าการตรวจเช็ก
            </span>
            <span
              className={
                completedCount === totalSteps
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-orange-700 dark:text-orange-400"
              }
            >
              เสร็จแล้ว {completedCount}/{totalSteps} ขั้น ({progressPct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                completedCount === totalSteps
                  ? "bg-emerald-500"
                  : "bg-orange-500"
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Top Guided Call-to-Action for Helper Wizard */}
      {showWizardCta && (
        <div className="rounded-xl border border-orange-200 dark:border-orange-900 bg-orange-50/80 dark:bg-orange-950/35 px-3 py-2.5 sm:px-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div className="p-1.5 rounded-lg bg-orange-600 text-white shrink-0 mt-0.5">
              <HelpCircle className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                ขั้นตอนถัดไป: ตอบคำถามช่วยวิเคราะห์ {wizardQuestionCount} ข้อ
              </div>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 leading-snug">
                กดเลือกคำตอบสั้น ๆ เพื่อให้ AI เจาะลึกสาเหตุและระบุอะไหล่ได้แม่นยำขึ้น
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onFocusWizard}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-orange-600 text-white hover:bg-orange-700 transition-colors shrink-0"
          >
            <span className="hidden md:inline">ไปตอบช่องขวา</span>
            <span className="md:hidden">ตอบคำถามเลย</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Honesty Note */}
      {data.honestyNote && (
        <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/35 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-sky-900 dark:text-sky-200">
          <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">{data.honestyNote}</p>
        </div>
      )}

      {/* Collapsible Case Summary Table */}
      {data.summaryTable && data.summaryTable.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSummary((v) => !v)}
            aria-expanded={showSummary}
            className="w-full min-h-[42px] px-3.5 py-2 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <span className="flex items-center gap-2">
              <ClipboardList className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
              <span>สรุปข้อมูลเคสซ่อม ({data.summaryTable.length} รายการ)</span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform ${
                showSummary ? "rotate-180" : ""
              }`}
            />
          </button>
          {showSummary && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
              {data.summaryTable.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-1 px-3.5 py-2 text-xs sm:text-sm"
                >
                  <div className="font-semibold text-slate-600 dark:text-slate-400">
                    {row.label}
                  </div>
                  <div className="sm:col-span-2 text-slate-900 dark:text-slate-100">
                    {row.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      {(hasSteps || hasVisual || hasPartsOrTools) && (
        <div
          className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 dark:bg-slate-800/90 p-1"
          role="tablist"
          aria-label="ส่วนข้อมูลคำแนะนำการซ่อม"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "steps"}
            disabled={!hasSteps}
            onClick={() => setActiveTab("steps")}
            className={`min-h-[44px] px-2 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 ${
              activeTab === "steps"
                ? "bg-white dark:bg-slate-900 text-orange-700 dark:text-orange-400 shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              ขั้นตอน{totalSteps > 0 ? ` (${totalSteps})` : ""}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "visual"}
            disabled={!hasVisual}
            onClick={() => setActiveTab("visual")}
            className={`min-h-[44px] px-2 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 ${
              activeTab === "visual"
                ? "bg-white dark:bg-slate-900 text-orange-700 dark:text-orange-400 shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <GitBranch className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">แผนภาพ &amp; คลิป</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "parts"}
            disabled={!hasPartsOrTools}
            onClick={() => setActiveTab("parts")}
            className={`min-h-[44px] px-2 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 ${
              activeTab === "parts"
                ? "bg-white dark:bg-slate-900 text-orange-700 dark:text-orange-400 shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              อะไหล่{partsAndToolsCount > 0 ? ` (${partsAndToolsCount})` : ""}
            </span>
          </button>
        </div>
      )}

      {/* TAB 1: Inspection Steps */}
      {activeTab === "steps" && hasSteps && (
        <div className="space-y-3">
          {data.inspectionSteps.map((step, idx) => {
            const stepKey = messageId ? `${messageId}:${step.stepNumber}` : "";
            const isDone = Boolean(stepKey && completedSteps?.[stepKey]);
            const stepSpeakId = `step-${step.stepNumber}`;
            const stepSpeakText = `ขั้นตอนที่ ${step.stepNumber} ${step.title} เป้าหมาย ${step.goal} วิธีทำ ${step.steps.join(" ")} ค่าปกติที่ควรเห็น ${step.standard} ข้อควรระวัง ${step.safety}`;

            return (
              <div
                key={step.stepNumber}
                className={`rounded-xl border p-3.5 sm:p-4 shadow-xs space-y-2.5 transition-colors ${
                  isDone
                    ? "border-emerald-200 dark:border-emerald-800 bg-emerald-50/35 dark:bg-emerald-950/20"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {messageId && onToggleStep ? (
                      <button
                        type="button"
                        onClick={() => onToggleStep(stepKey)}
                        className={`inline-flex items-center justify-center w-9 h-9 rounded-full text-xs font-bold shrink-0 transition-colors ${
                          isDone
                            ? "bg-emerald-600 text-white"
                            : "bg-orange-600 hover:bg-orange-700 text-white"
                        }`}
                        title={
                          isDone
                            ? "ทำเครื่องหมายว่ายังไม่เสร็จ"
                            : "ติ๊กทำขั้นนี้เสร็จแล้ว"
                        }
                        aria-label={`สลับสถานะขั้นตอนที่ ${step.stepNumber}`}
                      >
                        {isDone ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          step.stepNumber
                        )}
                      </button>
                    ) : (
                      <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-orange-600 text-white text-xs font-bold shrink-0">
                        {step.stepNumber}
                      </span>
                    )}
                    <h4
                      className={`font-bold text-sm sm:text-base pt-1 ${
                        isDone
                          ? "text-emerald-950 dark:text-emerald-200 line-through decoration-emerald-500/60"
                          : "text-slate-900 dark:text-white"
                      }`}
                    >
                      {step.title}
                    </h4>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {onOpenFieldMode && (
                      <button
                        type="button"
                        onClick={() => onOpenFieldMode(data, messageId, idx)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-orange-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors"
                        title="ขยายขั้นตอนนี้เต็มจอ"
                      >
                        เต็มจอ
                      </button>
                    )}

                    {ttsSupported && (
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleSpeak(stepSpeakId, stepSpeakText)
                        }
                        className={`inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-medium border shrink-0 transition-colors ${
                          speakingId === stepSpeakId
                            ? "bg-orange-600 text-white border-orange-600"
                            : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-orange-50 hover:text-orange-700"
                        }`}
                        title="อ่านขั้นตอนนี้เป็นเสียง"
                      >
                        {speakingId === stepSpeakId ? (
                          <>
                            <Square className="w-3 h-3 fill-current" />
                            <span>หยุด</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">ฟังขั้นนี้</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    เป้าหมาย:
                  </span>{" "}
                  {step.goal}
                </p>

                <ol className="space-y-1.5 pl-1">
                  {step.steps.map((s, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed"
                    >
                      <span className="text-orange-600 dark:text-orange-400 font-semibold mt-0.5">
                        {i + 1}.
                      </span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/70 p-2.5 text-xs">
                    <div className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1 mb-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>ค่าปกติที่ควรเห็น</span>
                    </div>
                    <p className="text-emerald-950 dark:text-emerald-100 leading-relaxed">
                      {step.standard}
                    </p>
                  </div>

                  <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/70 p-2.5 text-xs">
                    <div className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1 mb-0.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>ข้อควรระวัง</span>
                    </div>
                    <p className="text-amber-950 dark:text-amber-100 leading-relaxed">
                      {step.safety}
                    </p>
                  </div>
                </div>

                <div className="pt-2 space-y-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      รายงานกลับ:{" "}
                    </span>
                    {step.reportBack}
                  </div>

                  {(onQuickSend || onQuickReply) && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => {
                          if (stepKey && onToggleStep && !isDone) {
                            onToggleStep(stepKey);
                          }
                          const msg = `ทำขั้นตอนที่ ${step.stepNumber} (${step.title}) เสร็จแล้วครับ: ผลตรวจปกติตามค่ามาตรฐาน`;
                          if (onQuickSend) {
                            onQuickSend(msg);
                          } else {
                            onQuickReply?.(msg);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-40 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>ปกติ</span>
                      </button>

                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() =>
                          onQuickReply?.(
                            `ทำขั้นตอนที่ ${step.stepNumber} (${step.title}) แล้วพบความผิดปกติ: `
                          )
                        }
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-40 transition-colors"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>พบผิดปกติ</span>
                      </button>

                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => {
                          const msg = `ขั้นตอนที่ ${step.stepNumber} (${step.title}): ไม่มีเครื่องมือตามที่ระบุครับ มีวิธีตรวจเช็กด้วยตาเปล่าหรือเครื่องมือพื้นฐานแทนไหม`;
                          if (onQuickSend) {
                            onQuickSend(msg);
                          } else {
                            onQuickReply?.(msg);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 transition-colors"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>ไม่มีเครื่องมือ</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: Mermaid Decision Flow (lazy-mounted) & Visual References */}
      {activeTab === "visual" && hasVisual && (
        <div className="space-y-3">
          {data.mermaidChart && <MermaidDiagram chart={data.mermaidChart} />}

          {data.visualReferences && data.visualReferences.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 sm:p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                <PlayCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span>ตัวอย่างวิดีโอและภาพประกอบวิธีทำ (กดเปิดดูเทียบหน้างาน)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {data.visualReferences.map((ref, idx) => {
                  const isVideo = ref.mediaType === "video";
                  const href = isVideo
                    ? `https://www.youtube.com/results?search_query=${encodeURIComponent(
                        ref.searchQuery
                      )}`
                    : `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(
                        ref.searchQuery
                      )}`;
                  return (
                    <a
                      key={idx}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 hover:border-orange-300 dark:hover:border-orange-500 hover:shadow-xs transition-all flex items-start gap-3"
                    >
                      <div
                        className={`p-2 rounded-lg shrink-0 ${
                          isVideo
                            ? "bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400"
                            : "bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400"
                        }`}
                      >
                        {isVideo ? (
                          <PlayCircle className="w-5 h-5" />
                        ) : (
                          <ImageIcon className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            {isVideo ? "วิดีโอ YouTube" : "ภาพตัวอย่าง Google"}
                          </span>
                          <ExternalLink className="w-3 h-3 text-slate-400 group-hover:text-orange-600 shrink-0" />
                        </div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 group-hover:text-orange-700 dark:group-hover:text-orange-400 line-clamp-2">
                          {ref.title}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            จุดสังเกต:{" "}
                          </span>
                          {ref.whatToLookFor}
                        </p>
                      </div>
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Tools & Recommended Spare Parts */}
      {activeTab === "parts" && hasPartsOrTools && (
        <div className="rounded-xl border border-orange-200 dark:border-orange-900/70 bg-orange-50/40 dark:bg-orange-950/20 p-3 sm:p-4 space-y-3 sm:space-y-4">
          {data.toolsNeeded && data.toolsNeeded.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                เครื่องมือที่ควรเตรียม:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {data.toolsNeeded.map((tool, i) => (
                  <div
                    key={i}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2.5 text-xs flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between gap-2">
                        <span>{tool.name}</span>
                        {tool.optional && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            ถ้ามี
                          </span>
                        )}
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                        {tool.purpose}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={buildShopeeAffiliateLink(tool.name, {
                          category,
                          itemType: "tool",
                          source: "card",
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800 hover:bg-orange-100 dark:hover:bg-orange-900/50 transition-colors"
                      >
                        <span>เช็กราคา Shopee</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.recommendedParts && data.recommendedParts.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                อะไหล่ที่อาจต้องเปลี่ยน (ตรวจสอบตามสเปกเดิมก่อนสั่งซื้อ):
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {data.recommendedParts.map((part, i) => (
                  <div
                    key={i}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 sm:p-3.5 space-y-2 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Package className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {part.name}
                        </span>
                      </div>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                        ~ {part.estimatedPriceThb}
                      </span>
                    </div>

                    <div className="text-xs space-y-1 text-slate-700 dark:text-slate-300">
                      <div>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          สเปก / รหัสที่ต้องดู:{" "}
                        </span>
                        <span className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-900 dark:text-slate-100 break-words">
                          {part.specOrCode}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          วิธีเช็กให้ตรงรุ่น:{" "}
                        </span>
                        {part.howToVerify}
                      </div>
                    </div>

                    <div className="pt-1 flex flex-wrap gap-2">
                      <a
                        href={buildShopeeAffiliateLink(part.searchKeyword, {
                          category,
                          itemType: "part",
                          source: "card",
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-orange-600 text-white hover:bg-orange-700 transition-colors"
                      >
                        <span>ซื้อบน Shopee</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={`https://www.google.com/search?q=${encodeURIComponent(
                          part.searchKeyword + " ราคา"
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                      >
                        <span>ร้านอะไหล่ (Google)</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyKeyword(part.searchKeyword, i)}
                        className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                      >
                        {copiedIndex === i ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="text-emerald-700 dark:text-emerald-400">
                              คัดลอกแล้ว
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>คัดลอกคำค้น</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hasActiveAffiliateConfig() && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              * ลิงก์สั่งซื้อบางรายการเป็นลิงก์ Affiliate เพื่อช่วยสนับสนุนผู้พัฒนา Fix it AI โดยไม่บวกราคาสินค้าเพิ่ม
            </p>
          )}
        </div>
      )}

      {/* Closing Prompt */}
      {(data.closingPrompt || showWizardCta) && (
        <div className="bg-slate-100/80 dark:bg-slate-800/70 rounded-xl px-3 py-2.5 sm:px-3.5 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2.5">
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-medium flex-1 min-w-0">
            💡{" "}
            {data.closingPrompt ||
              "กดเลือกคำตอบในช่อง 'ตอบคำถามช่วยวิเคราะห์' เพื่อให้ AI วิเคราะห์ขั้นตอนถัดไปได้แม่นยำขึ้น"}
          </p>
          {showWizardCta && (
            <button
              type="button"
              onClick={onFocusWizard}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-orange-600 text-white hover:bg-orange-700 transition-colors shrink-0"
            >
              <span>ตอบคำถามช่วยวิเคราะห์ ({wizardQuestionCount} ข้อ)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default React.memo(DiagnosticCard);
