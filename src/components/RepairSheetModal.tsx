"use client";

import React, { useEffect } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  Package,
  Printer,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import {
  buildShopeeAffiliateLink,
  hasActiveAffiliateConfig,
} from "@/lib/affiliate";
import {
  buildRepairSheetData,
  formatPartsListForCopy,
  formatRepairSheetForLine,
} from "@/lib/repair-sheet";
import { RepairCase, RiskLevel } from "@/types/repair";

interface RepairSheetModalProps {
  repairCase: RepairCase;
  onClose: () => void;
  onCopySuccess: (message: string) => void;
  onUpdateCaseResolution?: (
    caseId: string,
    patch: { repairCostThb?: number; replacedPartsNote?: string }
  ) => void;
}

const RISK_STYLES: Record<
  RiskLevel,
  {
    label: string;
    box: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  safe: {
    label: "ทำเองได้ปลอดภัย",
    box: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200 print:border-emerald-200 print:bg-emerald-50 print:text-emerald-900",
    icon: ShieldCheck,
  },
  caution: {
    label: "ทำได้ — ต้องระวังพิเศษ",
    box: "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 print:border-amber-200 print:bg-amber-50 print:text-amber-950",
    icon: AlertTriangle,
  },
  danger: {
    label: "อันตราย — ควรเรียกช่าง",
    box: "border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200 print:border-rose-200 print:bg-rose-50 print:text-rose-950",
    icon: ShieldAlert,
  },
};

export default function RepairSheetModal({
  repairCase,
  onClose,
  onCopySuccess,
  onUpdateCaseResolution,
}: RepairSheetModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const data = buildRepairSheetData(repairCase);
  const riskStyle = RISK_STYLES[data.riskLevel];
  const RiskIcon = riskStyle.icon;

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onCopySuccess(label);
    } catch {
      onCopySuccess("ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาลองใหม่อีกครั้ง");
    }
  };

  const handleShareSheet = async () => {
    const text = formatRepairSheetForLine(repairCase);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `ใบสรุปงานซ่อม — ${data.title}`,
          text,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
      }
    }
    await handleCopyText(text, "คัดลอกใบสรุปส่ง LINE / ช่างแล้วครับ");
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 print:static print:inset-auto print:bg-white print:p-0 print:block"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl max-w-3xl w-full max-h-[90dvh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 animate-sheet-up print:bg-white print:text-slate-900 print:shadow-none print:max-w-none print:max-h-none print:overflow-visible print:rounded-none print:border-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center print:hidden">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Top Action Bar (hidden when printing) */}
        <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm sm:text-base">
            <Wrench className="w-4 h-4 text-orange-600 dark:text-orange-400" />
            <span>ใบสรุปงานซ่อม &amp; รายการอะไหล่</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleShareSheet}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>แชร์ส่ง LINE / ช่าง</span>
            </button>

            <button
              type="button"
              onClick={() =>
                handleCopyText(
                  formatPartsListForCopy(repairCase),
                  "คัดลอกรายการอะไหล่แล้วครับ"
                )
              }
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              <Package className="w-3.5 h-3.5" />
              <span>คัดลอกอะไหล่</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-orange-600 text-white hover:bg-orange-700 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">พิมพ์ / PDF</span>
              <span className="sm:hidden">PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="ปิดหน้าต่าง"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="p-4 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5 text-slate-800 dark:text-slate-100 print:text-slate-800">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                Fix it AI — ใบสรุปงานตรวจเช็กและอะไหล่
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white print:text-slate-900">
                {data.title}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 print:text-slate-600">
                {data.headline}
              </p>
            </div>
            <div className="sm:text-right space-y-1 text-xs">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold text-slate-700 dark:text-slate-200 print:bg-slate-100 print:text-slate-700">
                <span>{data.categoryTitle}</span>
                <span>•</span>
                <span>{data.statusLabel}</span>
              </div>
              {data.updatedDateText && (
                <div className="text-slate-500 dark:text-slate-400 print:text-slate-500">
                  อัปเดตล่าสุด: {data.updatedDateText}
                </div>
              )}
            </div>
          </div>

          <div
            className={`rounded-xl border px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm ${riskStyle.box}`}
          >
            <RiskIcon className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">
                ระดับความปลอดภัย: {riskStyle.label} —{" "}
              </span>
              <span>{data.riskSummary}</span>
            </div>
          </div>

          {/* Optional Cost & Replaced Parts Recorder */}
          {onUpdateCaseResolution && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5 print:hidden">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                บันทึกสรุปหลังซ่อม (แสดงในประวัติ My Garage)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    ค่าใช้จ่ายจริง (บาท)
                  </span>
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={repairCase.repairCostThb ?? ""}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      onUpdateCaseResolution(repairCase.id, {
                        repairCostThb:
                          raw === "" ? undefined : Math.max(0, Number(raw)),
                      });
                    }}
                    placeholder="เช่น 350"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-base sm:text-xs text-slate-900 dark:text-white"
                  />
                </label>

                <label className="sm:col-span-2 space-y-1 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    อะไหล่ที่เปลี่ยนจริง / สรุปการซ่อม
                  </span>
                  <input
                    type="text"
                    value={repairCase.replacedPartsNote ?? ""}
                    onChange={(e) =>
                      onUpdateCaseResolution(repairCase.id, {
                        replacedPartsNote: e.target.value,
                      })
                    }
                    placeholder="เช่น เปลี่ยนแคปรัน 35uF 450V ของเดิมบวม"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-base sm:text-xs text-slate-900 dark:text-white"
                  />
                </label>
              </div>
            </div>
          )}

          {data.summaryTable.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden print:border-slate-200">
              <div className="bg-slate-50 dark:bg-slate-800/70 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800 print:bg-slate-50 print:text-slate-700">
                สรุปข้อมูลเคสซ่อม
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.summaryTable.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-1 px-4 py-2 text-xs sm:text-sm"
                  >
                    <div className="font-semibold text-slate-600 dark:text-slate-400 print:text-slate-600">
                      {row.label}
                    </div>
                    <div className="sm:col-span-2 text-slate-900 dark:text-slate-100 print:text-slate-900">
                      {row.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.steps.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                ความคืบหน้าการตรวจเช็ก ({data.steps.filter((s) => s.done).length}/
                {data.steps.length} ขั้น)
              </h3>
              <div className="space-y-1.5">
                {data.steps.map((step) => (
                  <div
                    key={step.stepNumber}
                    className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 text-xs sm:text-sm print:border-slate-200"
                  >
                    {step.done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white print:text-slate-900">
                        ขั้นที่ {step.stepNumber}: {step.title}
                      </span>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 print:text-slate-500">
                        จุดสังเกต/รายงานผล: {step.reportBack}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.toolsNeeded.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                เครื่องมือที่ต้องใช้
              </h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {data.toolsNeeded.map((tool, idx) => (
                  <li
                    key={idx}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 flex flex-col justify-between gap-1.5 print:border-slate-200"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white print:text-slate-900">
                        {tool.name}
                        {tool.optional ? " (ถ้ามี)" : ""}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 mt-0.5 print:text-slate-600">
                        {tool.purpose}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 print:hidden">
                      <a
                        href={buildShopeeAffiliateLink(tool.name, {
                          category: repairCase.category,
                          itemType: "tool",
                          source: "sheet",
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 dark:text-orange-400 hover:underline"
                      >
                        <span>เช็กราคา Shopee</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.recommendedParts.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                รายการสเปกอะไหล่ (เทียบของเดิมก่อนสั่งซื้อ)
              </h3>

              {/* Mobile Card View (< sm) */}
              <div className="grid grid-cols-1 gap-2.5 sm:hidden print:hidden">
                {data.recommendedParts.map((part, idx) => {
                  const searchKw = part.searchKeyword || part.name;
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {part.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-semibold shrink-0">
                          {part.estimatedPriceThb}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-500 dark:text-slate-400">
                          สเปก / รหัส:{" "}
                        </span>
                        <span className="font-mono text-slate-800 dark:text-slate-200">
                          {part.specOrCode}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        <span className="font-semibold">วิธีเช็ก: </span>
                        {part.howToVerify}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <a
                          href={buildShopeeAffiliateLink(searchKw, {
                            category: repairCase.category,
                            itemType: "part",
                            source: "sheet",
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold bg-orange-600 text-white"
                        >
                          <span>สั่งซื้อ Shopee</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(searchKw, "คัดลอกคำค้นอะไหล่แล้วครับ")
                          }
                          className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                        >
                          <Copy className="w-3 h-3" />
                          <span>คัดลอกคำค้น</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop & Print Table View */}
              <div className="hidden sm:block print:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 print:border-slate-200">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 print:bg-slate-50 print:text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-semibold">อะไหล่</th>
                      <th className="px-3 py-2 font-semibold">สเปก / รหัส</th>
                      <th className="px-3 py-2 font-semibold">
                        วิธีเช็กให้ตรงรุ่น
                      </th>
                      <th className="px-3 py-2 font-semibold">ราคาประมาณ</th>
                      <th className="px-3 py-2 font-semibold print:hidden">
                        สั่งซื้อ
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.recommendedParts.map((part, idx) => {
                      const searchKw = part.searchKeyword || part.name;
                      return (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white print:text-slate-900">
                            {part.name}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-800 dark:text-slate-200 print:text-slate-800">
                            {part.specOrCode}
                          </td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300 print:text-slate-600">
                            {part.howToVerify}
                          </td>
                          <td className="px-3 py-2 text-emerald-800 dark:text-emerald-300 font-semibold whitespace-nowrap print:text-emerald-800">
                            {part.estimatedPriceThb}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap print:hidden">
                            <a
                              href={buildShopeeAffiliateLink(searchKw, {
                                category: repairCase.category,
                                itemType: "part",
                                source: "sheet",
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-orange-600 text-white hover:bg-orange-700 transition-colors"
                            >
                              <span>Shopee</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {hasActiveAffiliateConfig() && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 print:hidden">
                  * ลิงก์สั่งซื้อบางรายการเป็นลิงก์ Affiliate เพื่อช่วยสนับสนุนผู้พัฒนา Fix it AI โดยไม่บวกราคาสินค้าเพิ่ม
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
