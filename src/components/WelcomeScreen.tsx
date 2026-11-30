"use client";

import React from "react";
import {
  AudioLines,
  Camera,
  Check,
  Plus,
  ShieldCheck,
  Sparkles,
  Video,
  Warehouse,
  Wrench,
} from "lucide-react";
import { CATEGORY_MAP, STARTER_CATEGORIES } from "@/lib/categories";
import {
  EquipmentAsset,
  ExplanationMode,
  RepairCategory,
} from "@/types/repair";

interface WelcomeScreenProps {
  assets?: EquipmentAsset[];
  activeCategory: RepairCategory;
  explanationMode: ExplanationMode;
  onChangeExplanationMode: (mode: ExplanationMode) => void;
  onSelectCategory: (category: RepairCategory) => void;
  onTryExample: (samplePrompt: string, category: RepairCategory) => void;
  onSelectAsset?: (asset: EquipmentAsset) => void;
  onOpenGarage?: () => void;
  onQuickCapture?: (mode: "photo" | "video" | "audio") => void;
}

export default function WelcomeScreen({
  assets,
  activeCategory,
  explanationMode,
  onChangeExplanationMode,
  onSelectCategory,
  onTryExample,
  onSelectAsset,
  onOpenGarage,
  onQuickCapture,
}: WelcomeScreenProps) {
  return (
    <div className="py-3 sm:py-7 space-y-5 sm:space-y-7">
      {/* Hero + Upfront Beginner / Technician Switch */}
      <div className="rounded-3xl border border-orange-200/80 dark:border-orange-900/60 bg-gradient-to-b from-orange-50/90 via-white to-white dark:from-orange-950/30 dark:via-slate-900 dark:to-slate-900 p-4 sm:p-6 text-center space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100 dark:bg-orange-950/80 text-orange-800 dark:text-orange-300 text-xs font-semibold">
            <Wrench className="w-3.5 h-3.5" />
            <span>ผู้ช่วยช่างอัจฉริยะหน้างาน</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>คัดกรองความปลอดภัยก่อนซ่อม</span>
          </span>
        </div>

        <div className="space-y-2">
          <h2 className="text-xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            วันนี้มีอะไรเสีย ให้ช่วยตรวจเช็กครับ?
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-xl mx-auto leading-relaxed">
            ถ่าย<span className="font-semibold text-slate-900 dark:text-white">รูป</span>{" "}
            <span className="font-semibold text-slate-900 dark:text-white">วิดีโอ</span> หรือ
            <span className="font-semibold text-slate-900 dark:text-white">อัดเสียงอาการ</span>{" "}
            ส่งเข้ามาได้เลย AI จะประเมินความปลอดภัย วางแผนตรวจทีละขั้น และบอกสเปกอะไหล่ให้ตรงรุ่น
          </p>
        </div>

        {/* Upfront Explanation Mode Selector */}
        <div className="flex flex-col items-center gap-1.5">
          <div
            className="inline-flex items-center rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold"
            role="group"
            aria-label="เลือกระดับคำอธิบายของ AI"
          >
            <button
              type="button"
              onClick={() => onChangeExplanationMode("beginner")}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl transition-all ${
                explanationMode === "beginner"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              โหมดมือใหม่ (เข้าใจง่าย)
            </button>
            <button
              type="button"
              onClick={() => onChangeExplanationMode("technician")}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl transition-all ${
                explanationMode === "technician"
                  ? "bg-orange-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              โหมดช่าง (วัดไฟ/OBD)
            </button>
          </div>
        </div>
      </div>

      {/* Quick Capture Action Cards */}
      {onQuickCapture && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              เริ่มด่วนด้วยกล้องหรือไมค์
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              ถ่ายป้ายรุ่น / Error / จุดเสีย
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => onQuickCapture("photo")}
              className="min-h-[96px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-orange-200 dark:border-orange-900/70 bg-orange-50/70 dark:bg-orange-950/30 hover:bg-orange-100/80 dark:hover:bg-orange-950/50 active:scale-[0.98] px-2 py-3 text-center transition-all"
            >
              <span className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-800 text-orange-600 dark:text-orange-400 flex items-center justify-center shadow-2xs">
                <Camera className="w-5 h-5" />
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                ถ่ายรูปจุดเสีย
              </span>
              <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                Error / ป้ายสเปก
              </span>
            </button>

            <button
              type="button"
              onClick={() => onQuickCapture("video")}
              className="min-h-[96px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-orange-200 dark:border-orange-900/70 bg-orange-50/70 dark:bg-orange-950/30 hover:bg-orange-100/80 dark:hover:bg-orange-950/50 active:scale-[0.98] px-2 py-3 text-center transition-all"
            >
              <span className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-800 text-orange-600 dark:text-orange-400 flex items-center justify-center shadow-2xs">
                <Video className="w-5 h-5" />
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                ถ่ายวิดีโออาการ
              </span>
              <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                ไฟกะพริบ / สั่น
              </span>
            </button>

            <button
              type="button"
              onClick={() => onQuickCapture("audio")}
              className="min-h-[96px] flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-orange-200 dark:border-orange-900/70 bg-orange-50/70 dark:bg-orange-950/30 hover:bg-orange-100/80 dark:hover:bg-orange-950/50 active:scale-[0.98] px-2 py-3 text-center transition-all"
            >
              <span className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-800 text-orange-600 dark:text-orange-400 flex items-center justify-center shadow-2xs">
                <AudioLines className="w-5 h-5" />
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                อัดเสียงเครื่อง
              </span>
              <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
                เสียงหึ่ง / เคาะ
              </span>
            </button>
          </div>
        </div>
      )}

      {/* My Garage Strip (Saved assets or 1-tap CTA) */}
      {onOpenGarage && (
        <div className="rounded-2xl border border-orange-200/80 dark:border-slate-800 bg-orange-50/40 dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
              <Warehouse className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              <span>
                {assets && assets.length > 0
                  ? "อุปกรณ์ของฉัน (แตะเพื่อเปิดเคสทันที)"
                  : "โรงรถส่วนตัว (My Garage)"}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenGarage}
              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-orange-700 dark:text-orange-400 hover:bg-orange-100/70 dark:hover:bg-slate-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{assets && assets.length > 0 ? "จัดการ" : "เพิ่มอุปกรณ์"}</span>
            </button>
          </div>

          {assets && assets.length > 0 && onSelectAsset ? (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {assets.map((asset) => {
                const catConfig =
                  CATEGORY_MAP[asset.category] ?? CATEGORY_MAP.automotive;
                const CatIcon = catConfig.icon;
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => onSelectAsset(asset)}
                    className="min-h-[48px] inline-flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-left hover:border-orange-400 dark:hover:border-orange-500 transition-all shrink-0"
                  >
                    <CatIcon
                      className={`w-4 h-4 shrink-0 ${catConfig.badgeColor}`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[140px]">
                        {asset.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                        {asset.brandModel}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenGarage}
              className="w-full min-h-[44px] rounded-xl border border-dashed border-orange-300 dark:border-slate-700 bg-white/80 dark:bg-slate-800/60 px-3.5 py-2.5 text-left text-xs text-slate-600 dark:text-slate-300 hover:border-orange-500 transition-colors flex items-center justify-between gap-2"
            >
              <span>
                บันทึกรถยนต์ แอร์ หรือเครื่องใช้ไฟฟ้าประจำบ้านไว้ครั้งเดียว ไม่ต้องพิมพ์รุ่นซ้ำอีก
              </span>
              <span className="font-bold text-orange-600 dark:text-orange-400 shrink-0">
                + เพิ่มเลย
              </span>
            </button>
          )}
        </div>
      )}

      {/* Category Selection (sets category & focuses composer — never auto-submits!) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            1. เลือกหมวดงานที่ต้องการตรวจเช็ก
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            แตะเลือกแล้วพิมพ์อาการด้านล่าง
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
          {STARTER_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isSelected = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`text-left rounded-2xl border p-3.5 sm:p-4 transition-all group relative ${
                  isSelected
                    ? "border-orange-500 bg-orange-50/70 dark:bg-orange-950/30 ring-1 ring-orange-500"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-orange-300 dark:hover:border-slate-700"
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className={`p-2.5 rounded-xl border shrink-0 ${cat.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-orange-700 dark:group-hover:text-orange-400 transition-colors">
                        {cat.title}
                      </span>
                      {isSelected && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-orange-600 text-white text-[10px] font-bold shrink-0">
                          <Check className="w-3 h-3" />
                          <span>เลือกอยู่</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {cat.subtitle}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Explicit Try-Example Chips */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 px-1 text-xs font-bold text-slate-600 dark:text-slate-400">
          <Sparkles className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
          <span>หรือกดลองดูตัวอย่างการวิเคราะห์</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {STARTER_CATEGORIES.map((cat) => (
            <button
              key={`example-${cat.id}`}
              type="button"
              onClick={() => onTryExample(cat.samplePrompt, cat.id)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-orange-400 hover:text-orange-700 dark:hover:text-orange-300 transition-colors"
            >
              <span>ตัวอย่าง: {cat.title}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
