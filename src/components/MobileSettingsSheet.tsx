"use client";

import React, { useEffect } from "react";
import {
  Download,
  Monitor,
  Moon,
  Sparkles,
  Sun,
  Wrench,
  X,
} from "lucide-react";
import { CASE_STATUS_META } from "@/lib/categories";
import { GEMINI_MODEL_OPTIONS } from "@/lib/models";
import {
  CaseStatus,
  ExplanationMode,
  ModelProfileId,
  RepairCase,
  ThemePreference,
} from "@/types/repair";

interface MobileSettingsSheetProps {
  isOpen: boolean;
  activeCase?: RepairCase;
  explanationMode: ExplanationMode;
  modelProfile: ModelProfileId;
  themePreference: ThemePreference;
  canInstallPwa: boolean;
  onClose: () => void;
  onChangeCaseStatus: (status: CaseStatus) => void;
  onUpdateCaseResolution: (
    caseId: string,
    patch: { repairCostThb?: number; replacedPartsNote?: string }
  ) => void;
  onChangeExplanationMode: (mode: ExplanationMode) => void;
  onChangeModelProfile: (profile: ModelProfileId) => void;
  onChangeTheme: (theme: ThemePreference) => void;
  onInstallPwa: () => void;
}

export default function MobileSettingsSheet({
  isOpen,
  activeCase,
  explanationMode,
  modelProfile,
  themePreference,
  canInstallPwa,
  onClose,
  onChangeCaseStatus,
  onUpdateCaseResolution,
  onChangeExplanationMode,
  onChangeModelProfile,
  onChangeTheme,
  onInstallPwa,
}: MobileSettingsSheetProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentStatus: CaseStatus = activeCase?.status ?? "diagnosing";

  return (
    <div
      className="md:hidden fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end justify-center"
      onClick={onClose}
    >
      <div
        className="w-full max-h-[85dvh] rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shadow-2xl overflow-y-auto animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-base text-slate-900 dark:text-white">
            <Wrench className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <span>ตั้งค่าการวิเคราะห์ &amp; เคสนี้</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label="ปิดหน้าต่างตั้งค่า"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
          {/* Explanation Mode */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
              ระดับคำอธิบายของ AI
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeExplanationMode("beginner")}
                className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                  explanationMode === "beginner"
                    ? "border-orange-500 bg-orange-50 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                โหมดมือใหม่ (เข้าใจง่าย)
              </button>
              <button
                type="button"
                onClick={() => onChangeExplanationMode("technician")}
                className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                  explanationMode === "technician"
                    ? "border-orange-500 bg-orange-600 text-white"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                }`}
              >
                โหมดช่าง (วัดไฟ/OBD)
              </button>
            </div>
          </div>

          {/* Model Speed/Depth Profile */}
          <div className="space-y-2">
            <label
              htmlFor="mobile-model-select"
              className="block text-xs font-bold text-slate-600 dark:text-slate-300"
            >
              ระดับความเร็วและความละเอียดของ AI
            </label>
            <select
              id="mobile-model-select"
              value={modelProfile}
              onChange={(e) =>
                onChangeModelProfile(e.target.value as ModelProfileId)
              }
              className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-base sm:text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-orange-500"
            >
              {GEMINI_MODEL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {
                GEMINI_MODEL_OPTIONS.find((o) => o.id === modelProfile)
                  ?.description
              }
            </p>
          </div>

          {/* Active Case Status & Cost Recording */}
          {activeCase && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                สถานะเคสปัจจุบัน: {activeCase.title}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(["diagnosing", "waiting_parts", "resolved"] as CaseStatus[]).map(
                  (st) => {
                    const meta = CASE_STATUS_META[st];
                    const active = currentStatus === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onChangeCaseStatus(st)}
                        className={`min-h-[42px] px-2 py-1.5 rounded-xl border text-[11px] font-bold transition-all ${
                          active
                            ? "border-orange-500 bg-orange-600 text-white"
                            : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  }
                )}
              </div>

              {currentStatus === "resolved" && (
                <div className="grid grid-cols-1 gap-2 pt-1">
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      บันทึกค่าซ่อมจริง (บาท)
                    </span>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={activeCase.repairCostThb ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        onUpdateCaseResolution(activeCase.id, {
                          repairCostThb:
                            raw === "" ? undefined : Math.max(0, Number(raw)),
                        });
                      }}
                      placeholder="เช่น 450"
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-base sm:text-xs text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      อะไหล่ที่เปลี่ยนจริง (เก็บเข้าประวัติโรงรถ)
                    </span>
                    <input
                      type="text"
                      value={activeCase.replacedPartsNote ?? ""}
                      onChange={(e) =>
                        onUpdateCaseResolution(activeCase.id, {
                          replacedPartsNote: e.target.value,
                        })
                      }
                      placeholder="เช่น เปลี่ยนแคปรัน 35uF + ล้างคอยล์"
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-base sm:text-xs text-slate-900 dark:text-white"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Theme Switcher */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
              ธีมการแสดงผล (เหมาะกับงานกลางคืน / ใต้ท้องรถ)
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "system", label: "ตามระบบ", icon: Monitor },
                  { id: "light", label: "สว่าง", icon: Sun },
                  { id: "dark", label: "มืด (โรงรถ)", icon: Moon },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = themePreference === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeTheme(t.id)}
                    className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                      active
                        ? "border-orange-500 bg-orange-50 dark:bg-orange-950/50 text-orange-800 dark:text-orange-300"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-orange-600 text-white text-sm font-bold hover:bg-slate-800 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>ติดตั้ง Fix it AI เป็นแอปบนหน้าจอหลัก</span>
            </button>
          )}

          <div className="pt-2 text-center text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
            <span>พัฒนาโดย Dev. By Kru.Gorthailand</span>
          </div>
        </div>
      </div>
    </div>
  );
}
