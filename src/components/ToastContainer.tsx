"use client";

import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { ToastItem } from "@/types/repair";

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const TONE_STYLES: Record<
  ToastItem["tone"],
  {
    wrapper: string;
    icon: React.ComponentType<{ className?: string }>;
    iconColor: string;
    actionBtn: string;
  }
> = {
  info: {
    wrapper:
      "border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/95 dark:text-sky-100",
    icon: Info,
    iconColor: "text-sky-600 dark:text-sky-400",
    actionBtn:
      "bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950",
  },
  success: {
    wrapper:
      "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/95 dark:text-emerald-100",
    icon: CheckCircle2,
    iconColor: "text-emerald-600 dark:text-emerald-400",
    actionBtn:
      "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950",
  },
  warning: {
    wrapper:
      "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/95 dark:text-amber-100",
    icon: AlertTriangle,
    iconColor: "text-amber-600 dark:text-amber-400",
    actionBtn:
      "bg-amber-600 text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950",
  },
  error: {
    wrapper:
      "border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/95 dark:text-rose-100",
    icon: AlertCircle,
    iconColor: "text-rose-600 dark:text-rose-400",
    actionBtn:
      "bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-500 dark:text-slate-950",
  },
};

export default function ToastContainer({
  toasts,
  onDismiss,
}: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 z-[70] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm pointer-events-none"
    >
      {toasts.map((toast) => {
        const style = TONE_STYLES[toast.tone];
        const Icon = style.icon;
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs sm:text-sm shadow-lg backdrop-blur-xs ${style.wrapper}`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${style.iconColor}`} />
            <p className="flex-1 leading-relaxed">{toast.message}</p>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  toast.onAction?.();
                  onDismiss(toast.id);
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-colors ${style.actionBtn}`}
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl opacity-70 hover:opacity-100 transition-opacity shrink-0"
              aria-label="ปิดการแจ้งเตือน"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
