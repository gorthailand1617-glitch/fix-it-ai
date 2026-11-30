"use client";

import React from "react";
import { Check, Loader2, ShieldAlert, ShieldCheck, AlertTriangle, XCircle } from "lucide-react";
import { getModelDisplayName } from "@/lib/models";
import { LoadingProgress, RiskLevel } from "@/types/repair";

interface DiagnosticSkeletonProps {
  loadingProgress?: LoadingProgress | null;
  onCancelLoading?: () => void;
}

const PREVIEW_RISK_BADGE: Record<
  RiskLevel,
  { label: string; className: string; icon: React.ComponentType<{ className?: string }> }
> = {
  safe: {
    label: "ทำเองได้ปลอดภัย",
    className:
      "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800",
    icon: ShieldCheck,
  },
  caution: {
    label: "ต้องระวังพิเศษ",
    className:
      "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800",
    icon: AlertTriangle,
  },
  danger: {
    label: "อันตราย — ควรเรียกช่าง",
    className:
      "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800",
    icon: ShieldAlert,
  },
};

const PIPELINE_STEPS = [
  { id: "prepare", label: "เตรียมข้อมูล" },
  { id: "safety", label: "ความปลอดภัย" },
  { id: "steps", label: "ขั้นตอนซ่อม" },
  { id: "parts", label: "สเปกอะไหล่" },
] as const;

function resolvePipelineIndex(stage?: string): number {
  if (!stage) return 0;
  if (stage === "parts") return 3;
  if (stage === "steps") return 2;
  if (stage === "diagram" || stage === "summary" || stage === "analyzing") return 1;
  return 0;
}

export default function DiagnosticSkeleton({
  loadingProgress,
  onCancelLoading,
}: DiagnosticSkeletonProps) {
  const activeStepIdx = resolvePipelineIndex(loadingProgress?.stage);
  const riskMeta = loadingProgress?.previewRiskLevel
    ? PREVIEW_RISK_BADGE[loadingProgress.previewRiskLevel]
    : null;
  const RiskIcon = riskMeta?.icon;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-5 shadow-xs space-y-3.5">
      {/* Top status bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-orange-50 dark:bg-orange-950/60 border border-orange-200 dark:border-orange-900 flex items-center justify-center shrink-0">
            <Loader2 className="w-4 h-4 text-orange-600 dark:text-orange-400 animate-spin" />
          </div>
          <div className="min-w-0">
            <p className="text-sm text-slate-800 dark:text-slate-100 font-semibold truncate">
              {loadingProgress?.message ||
                "กำลังวิเคราะห์อาการ จัดทำแผนภาพและขั้นตอนตรวจเช็ก..."}
            </p>
            {loadingProgress?.model && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                กำลังประมวลผลด้วย {getModelDisplayName(loadingProgress.model)}
              </p>
            )}
          </div>
        </div>

        {onCancelLoading && (
          <button
            type="button"
            onClick={onCancelLoading}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 border border-slate-200 dark:border-slate-700 transition-colors shrink-0"
          >
            <XCircle className="w-4 h-4" />
            <span>ยกเลิก</span>
          </button>
        )}
      </div>

      {/* 4-stage pipeline indicator */}
      <div className="grid grid-cols-4 gap-1.5">
        {PIPELINE_STEPS.map((st, idx) => {
          const done = idx < activeStepIdx;
          const active = idx === activeStepIdx;
          return (
            <div key={st.id} className="space-y-1">
              <div
                className={`h-1.5 rounded-full transition-colors ${
                  done
                    ? "bg-emerald-500"
                    : active
                    ? "bg-orange-500 animate-pulse"
                    : "bg-slate-200 dark:bg-slate-800"
                }`}
              />
              <div className="flex items-center gap-1 text-[10px] font-semibold">
                {done && <Check className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                <span
                  className={
                    done
                      ? "text-emerald-700 dark:text-emerald-400"
                      : active
                      ? "text-orange-700 dark:text-orange-400"
                      : "text-slate-400 dark:text-slate-500"
                  }
                >
                  {st.label}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live streaming preview */}
      {loadingProgress?.previewHeadline ? (
        <div className="rounded-xl border border-orange-200/80 dark:border-orange-900/70 bg-orange-50/60 dark:bg-orange-950/30 p-3 space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {loadingProgress.previewHeadline}
            </span>
            {riskMeta && RiskIcon && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${riskMeta.className}`}
              >
                <RiskIcon className="w-3 h-3" />
                <span>{riskMeta.label}</span>
              </span>
            )}
          </div>

          {loadingProgress.previewRiskSummary && (
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {loadingProgress.previewRiskSummary}
            </p>
          )}

          {loadingProgress.previewSummary &&
            loadingProgress.previewSummary.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                {loadingProgress.previewSummary.slice(0, 4).map((row, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-orange-100 dark:border-slate-800 px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="font-semibold text-slate-500 dark:text-slate-400">
                      {row.label}:{" "}
                    </span>
                    <span className="text-slate-800 dark:text-slate-200">
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            )}

          {loadingProgress.previewStepTitles &&
            loadingProgress.previewStepTitles.length > 0 && (
              <div className="pt-1 space-y-1">
                <div className="text-[11px] font-semibold text-orange-800 dark:text-orange-300">
                  กำลังเรียบเรียงขั้นตอน:
                </div>
                <ul className="space-y-1">
                  {loadingProgress.previewStepTitles.map((title, idx) => (
                    <li
                      key={idx}
                      className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
                    >
                      <span className="w-4 h-4 rounded-full bg-orange-600 text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="truncate">{title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
        </div>
      ) : (
        <div className="space-y-2 pt-1 animate-pulse">
          <div className="h-4 w-2/3 rounded-lg bg-slate-200 dark:bg-slate-800" />
          <div className="h-12 w-full rounded-xl bg-slate-100 dark:bg-slate-800/70" />
          <div className="grid grid-cols-2 gap-2">
            <div className="h-9 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
            <div className="h-9 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
          </div>
        </div>
      )}
    </div>
  );
}
