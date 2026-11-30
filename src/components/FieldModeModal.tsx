"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  ShieldCheck,
  Square,
  Sun,
  Volume2,
  X,
} from "lucide-react";
import {
  isSpeechSynthesisSupported,
  speakThaiText,
  stopSpeaking,
} from "@/lib/speech";
import {
  createWakeLockController,
  isWakeLockSupported,
  WakeLockController,
} from "@/lib/wake-lock";
import { DiagnosticResponse } from "@/types/repair";

interface FieldModeModalProps {
  data: DiagnosticResponse;
  messageId?: string;
  initialStepIndex?: number;
  completedSteps?: Record<string, boolean>;
  onToggleStep?: (stepKey: string) => void;
  onQuickSend?: (text: string) => void;
  onQuickReply?: (prefix: string) => void;
  onTriggerCamera?: () => void;
  onClose: () => void;
}

const emptySubscribe = () => () => {};

export default function FieldModeModal({
  data,
  messageId,
  initialStepIndex = 0,
  completedSteps,
  onToggleStep,
  onQuickSend,
  onQuickReply,
  onTriggerCamera,
  onClose,
}: FieldModeModalProps) {
  const steps = data.inspectionSteps || [];
  const [stepIdx, setStepIdx] = useState(() =>
    Math.max(0, Math.min(initialStepIndex, Math.max(0, steps.length - 1)))
  );
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockRef = useRef<WakeLockController | null>(null);

  const ttsSupported = useSyncExternalStore(
    emptySubscribe,
    isSpeechSynthesisSupported,
    () => false
  );
  const wakeLockSupported = useSyncExternalStore(
    emptySubscribe,
    isWakeLockSupported,
    () => false
  );

  useEffect(() => {
    const controller = createWakeLockController((active) => {
      setWakeLockActive(active);
    });
    wakeLockRef.current = controller;
    void controller.acquire();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      stopSpeaking();
      void controller.release();
      wakeLockRef.current = null;
    };
  }, [onClose]);

  if (steps.length === 0) return null;

  const currentStep = steps[stepIdx] || steps[0];
  const stepKey = messageId ? `${messageId}:${currentStep.stepNumber}` : "";
  const isDone = Boolean(stepKey && completedSteps?.[stepKey]);

  const handleToggleWakeLock = () => {
    const ctrl = wakeLockRef.current;
    if (!ctrl) return;
    if (wakeLockActive) {
      void ctrl.release();
    } else {
      void ctrl.acquire();
    }
  };

  const handleSpeakStep = () => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      return;
    }
    const text = `ขั้นตอนที่ ${currentStep.stepNumber} ${currentStep.title} เป้าหมาย ${currentStep.goal} วิธีทำ ${currentStep.steps.join(" ")} ค่าปกติที่ควรเห็น ${currentStep.standard} ข้อควรระวัง ${currentStep.safety}`;
    setIsSpeaking(true);
    const started = speakThaiText(text, () => setIsSpeaking(false));
    if (!started) setIsSpeaking(false);
  };

  const handleStepNormal = () => {
    if (stepKey && onToggleStep && !isDone) {
      onToggleStep(stepKey);
    }
    if (stepIdx < steps.length - 1) {
      stopSpeaking();
      setIsSpeaking(false);
      setStepIdx((i) => Math.min(steps.length - 1, i + 1));
    } else {
      onQuickSend?.(
        `ทำขั้นตอนที่ ${currentStep.stepNumber} (${currentStep.title}) เสร็จแล้วครับ: ผลตรวจปกติตามค่ามาตรฐาน`
      );
      onClose();
    }
  };

  const handleStepAbnormal = () => {
    onQuickReply?.(
      `ทำขั้นตอนที่ ${currentStep.stepNumber} (${currentStep.title}) แล้วพบความผิดปกติ: `
    );
    onClose();
  };

  const handleCaptureForStep = () => {
    onClose();
    setTimeout(() => {
      onTriggerCamera?.();
    }, 80);
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-950 text-slate-50 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="โหมดลงมือซ่อมหน้างาน"
    >
      {/* Top Field Bar */}
      <header className="px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b border-slate-800 bg-slate-900 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-600 text-white">
              โหมดซ่อมหน้างาน
            </span>
            <span className="text-xs font-semibold text-slate-300">
              ขั้นที่ {stepIdx + 1} / {steps.length}
            </span>
          </div>
          <p className="text-xs text-slate-400 truncate mt-1">
            {data.headline}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {wakeLockSupported && (
            <button
              type="button"
              onClick={handleToggleWakeLock}
              className={`inline-flex items-center gap-1 min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                wakeLockActive
                  ? "bg-amber-500/20 border-amber-500/50 text-amber-300"
                  : "bg-slate-800 border-slate-700 text-slate-400"
              }`}
              title="ป้องกันหน้าจอดับระหว่างดูขั้นตอนซ่อม"
            >
              <Sun className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {wakeLockActive ? "จอกันดับ: เปิด" : "จอกันดับ: ปิด"}
              </span>
            </button>
          )}

          {ttsSupported && (
            <button
              type="button"
              onClick={handleSpeakStep}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                isSpeaking
                  ? "bg-orange-600 border-orange-500 text-white"
                  : "bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700"
              }`}
            >
              {isSpeaking ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>หยุดอ่าน</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4" />
                  <span>อ่านขั้นนี้</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:text-white"
            aria-label="ออกจากโหมดซ่อมหน้างาน"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Progress dots */}
      <div className="px-4 py-2 bg-slate-900/60 border-b border-slate-800/80 flex items-center gap-1.5 shrink-0">
        {steps.map((st, idx) => {
          const stKey = messageId ? `${messageId}:${st.stepNumber}` : "";
          const stDone = Boolean(stKey && completedSteps?.[stKey]);
          const active = idx === stepIdx;
          return (
            <button
              key={st.stepNumber}
              type="button"
              onClick={() => {
                stopSpeaking();
                setIsSpeaking(false);
                setStepIdx(idx);
              }}
              className={`flex-1 h-2.5 rounded-full transition-all ${
                active
                  ? "bg-orange-500 ring-2 ring-orange-400/40"
                  : stDone
                  ? "bg-emerald-500"
                  : "bg-slate-700 hover:bg-slate-600"
              }`}
              aria-label={`ไปยังขั้นตอนที่ ${st.stepNumber}`}
            />
          );
        })}
      </div>

      {/* Main High-Contrast Scrollable Step Card */}
      <main className="flex-1 overflow-y-auto px-4 py-5 space-y-5 max-w-2xl w-full mx-auto">
        {data.riskLevel === "danger" && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/60 p-3.5 flex items-start gap-2.5 text-sm text-rose-100">
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{data.riskSummary}</p>
          </div>
        )}

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={() => stepKey && onToggleStep?.(stepKey)}
              className={`w-10 h-10 rounded-2xl text-base font-bold flex items-center justify-center shrink-0 transition-colors ${
                isDone
                  ? "bg-emerald-600 text-white"
                  : "bg-orange-600 text-white"
              }`}
              aria-label={`สลับสถานะขั้นตอนที่ ${currentStep.stepNumber}`}
            >
              {isDone ? (
                <Check className="w-5 h-5" />
              ) : (
                currentStep.stepNumber
              )}
            </button>
            <div className="space-y-1 min-w-0">
              <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug">
                {currentStep.title}
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                <span className="font-semibold text-orange-400">เป้าหมาย: </span>
                {currentStep.goal}
              </p>
            </div>
          </div>
        </div>

        <ol className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
          {currentStep.steps.map((item, idx) => (
            <li
              key={idx}
              className="flex items-start gap-3 text-base sm:text-lg text-slate-100 leading-relaxed"
            >
              <span className="w-7 h-7 rounded-xl bg-orange-600/20 text-orange-400 font-bold text-sm flex items-center justify-center shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ol>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/40 p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <span>ค่าปกติที่ควรเห็น</span>
            </div>
            <p className="text-sm sm:text-base text-emerald-100 leading-relaxed">
              {currentStep.standard}
            </p>
          </div>

          <div className="rounded-2xl border border-amber-500/30 bg-amber-950/40 p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-sm font-bold text-amber-400">
              <AlertTriangle className="w-4 h-4" />
              <span>ข้อควรระวัง</span>
            </div>
            <p className="text-sm sm:text-base text-amber-100 leading-relaxed">
              {currentStep.safety}
            </p>
          </div>
        </div>

        {/* Step Navigation */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={stepIdx === 0}
            onClick={() => {
              stopSpeaking();
              setIsSpeaking(false);
              setStepIdx((i) => Math.max(0, i - 1));
            }}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm font-semibold text-slate-200 disabled:opacity-35"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>ขั้นก่อนหน้า</span>
          </button>

          <button
            type="button"
            disabled={stepIdx >= steps.length - 1}
            onClick={() => {
              stopSpeaking();
              setIsSpeaking(false);
              setStepIdx((i) => Math.min(steps.length - 1, i + 1));
            }}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm font-semibold text-slate-200 disabled:opacity-35"
          >
            <span>ขั้นถัดไป</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </main>

      {/* Thumb-Zone Action Footer */}
      <footer className="border-t border-slate-800 bg-slate-900 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0">
        <div className="max-w-2xl mx-auto grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleStepNormal}
            className="min-h-[48px] px-2 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {stepIdx < steps.length - 1 ? "ปกติ • ขั้นถัดไป" : "ปกติ • ส่งผล"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleStepAbnormal}
            className="min-h-[48px] px-2 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>พบผิดปกติ</span>
          </button>

          <button
            type="button"
            onClick={handleCaptureForStep}
            className="min-h-[48px] px-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
          >
            <Camera className="w-4 h-4 shrink-0 text-orange-400" />
            <span>ถ่ายรูปจุดนี้</span>
          </button>
        </div>
      </footer>
    </div>
  );
}
