"use client";

import React, { useEffect } from "react";
import { ChevronUp, HelpCircle } from "lucide-react";
import WizardPanel from "@/components/WizardPanel";
import { WizardQuestion } from "@/types/repair";

interface WizardBottomSheetProps {
  questions: WizardQuestion[];
  isOpen: boolean;
  isLoading: boolean;
  isHighlighted?: boolean;
  onOpen: () => void;
  onClose: () => void;
  onDismiss: () => void;
  onSubmit: (formattedAnswer: string) => void;
}

export default function WizardBottomSheet({
  questions,
  isOpen,
  isLoading,
  isHighlighted,
  onOpen,
  onClose,
  onDismiss,
  onSubmit,
}: WizardBottomSheetProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (questions.length === 0) return null;

  return (
    <>
      {/* Thumb-Zone Floating CTA Bar above Composer (Mobile only) */}
      <div className="md:hidden px-2.5 py-1.5 bg-orange-50/95 dark:bg-orange-950/60 border-t border-orange-200 dark:border-orange-900 shrink-0">
        <button
          type="button"
          onClick={onOpen}
          className="w-full min-h-[42px] px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white flex items-center justify-between gap-2 shadow-xs transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
            <HelpCircle className="w-4 h-4 shrink-0" />
            <span className="text-xs font-bold truncate">
              ตอบคำถาม {questions.length} ข้อ เพื่อวิเคราะห์แม่นยำขึ้น
            </span>
          </span>
          <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold bg-white/20 px-2 py-0.5 rounded-lg shrink-0">
            <span>ตอบเลย</span>
            <ChevronUp className="w-3.5 h-3.5" />
          </span>
        </button>
      </div>

      {/* Slide-up Bottom Sheet Modal */}
      {isOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end justify-center"
          onClick={onClose}
        >
          <div
            className="w-full h-[82dvh] max-h-[85dvh] rounded-t-3xl overflow-hidden bg-white dark:bg-slate-900 shadow-2xl border-t border-slate-200 dark:border-slate-800 animate-sheet-up flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="pt-2 pb-1 flex justify-center bg-orange-50/90 dark:bg-orange-950/30 shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="flex-1 min-h-0">
              <WizardPanel
                questions={questions}
                disabled={isLoading}
                isHighlighted={isHighlighted}
                onDismiss={onDismiss}
                onSubmit={onSubmit}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
