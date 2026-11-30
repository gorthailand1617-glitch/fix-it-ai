"use client";

import React, { useEffect, useState } from "react";
import {
  ChevronDown,
  History,
  Package,
  Pencil,
  Plus,
  Trash2,
  Warehouse,
  Wrench,
  X,
} from "lucide-react";
import {
  buildAssetHistory,
  createAsset,
  formatCaseDate,
} from "@/lib/case-helpers";
import {
  CASE_STATUS_META,
  CATEGORY_MAP,
  STARTER_CATEGORIES,
} from "@/lib/categories";
import { EquipmentAsset, RepairCase, RepairCategory } from "@/types/repair";

interface GarageModalProps {
  assets: EquipmentAsset[];
  cases: RepairCase[];
  onClose: () => void;
  onSaveAsset: (asset: EquipmentAsset) => void;
  onDeleteAsset: (id: string) => void;
  onStartCaseWithAsset: (asset: EquipmentAsset) => void;
  onSelectCase?: (caseId: string) => void;
}

export default function GarageModal({
  assets,
  cases,
  onClose,
  onSaveAsset,
  onDeleteAsset,
  onStartCaseWithAsset,
  onSelectCase,
}: GarageModalProps) {
  const [showForm, setShowForm] = useState(assets.length === 0);
  const [editingAsset, setEditingAsset] = useState<EquipmentAsset | null>(null);
  const [expandedHistoryAssetId, setExpandedHistoryAssetId] = useState<
    string | null
  >(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<RepairCategory>("automotive");
  const [brandModel, setBrandModel] = useState("");
  const [yearOrSpec, setYearOrSpec] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const resetForm = () => {
    setEditingAsset(null);
    setName("");
    setCategory("automotive");
    setBrandModel("");
    setYearOrSpec("");
    setNotes("");
    setShowForm(false);
  };

  const handleOpenAdd = () => {
    setEditingAsset(null);
    setName("");
    setCategory("automotive");
    setBrandModel("");
    setYearOrSpec("");
    setNotes("");
    setShowForm(true);
  };

  const handleOpenEdit = (asset: EquipmentAsset) => {
    setEditingAsset(asset);
    setName(asset.name);
    setCategory(asset.category);
    setBrandModel(asset.brandModel);
    setYearOrSpec(asset.yearOrSpec || "");
    setNotes(asset.notes || "");
    setShowForm(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !brandModel.trim()) return;

    if (editingAsset) {
      onSaveAsset({
        ...editingAsset,
        name: name.trim(),
        category,
        brandModel: brandModel.trim(),
        yearOrSpec: yearOrSpec.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    } else {
      onSaveAsset(
        createAsset({
          name,
          category,
          brandModel,
          yearOrSpec,
          notes,
        })
      );
    }

    resetForm();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl max-w-2xl w-full max-h-[90dvh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header */}
        <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-800 shrink-0">
              <Warehouse className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-base text-slate-900 dark:text-white">
                อุปกรณ์ของฉัน (My Garage)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                บันทึกรถ/เครื่องใช้ไฟฟ้า ดูประวัติซ่อมและอะไหล่ที่เคยเปลี่ยนย้อนหลังได้
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
          {/* Add / Edit Form */}
          {showForm ? (
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-orange-200 dark:border-orange-900 bg-orange-50/40 dark:bg-orange-950/20 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {editingAsset ? "แก้ไขข้อมูลอุปกรณ์" : "เพิ่มอุปกรณ์ใหม่"}
                </h3>
                {assets.length > 0 && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="min-h-[34px] px-2.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white"
                  >
                    ยกเลิก
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    ชื่อเรียกอุปกรณ์ <span className="text-rose-600">*</span>
                  </span>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="เช่น รถ Captiva คันหลัก, แอร์ห้องนอน"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-orange-500"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    หมวดหมู่
                  </span>
                  <select
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as RepairCategory)
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-orange-500"
                  >
                    {STARTER_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    ยี่ห้อ / รุ่น <span className="text-rose-600">*</span>
                  </span>
                  <input
                    type="text"
                    required
                    value={brandModel}
                    onChange={(e) => setBrandModel(e.target.value)}
                    placeholder="เช่น Toyota Vios 1.5 / Daikin Inverter"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-orange-500"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    ปี / สเปกเพิ่มเติม
                  </span>
                  <input
                    type="text"
                    value={yearOrSpec}
                    onChange={(e) => setYearOrSpec(e.target.value)}
                    placeholder="เช่น ปี 2016 / 12000 BTU"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-orange-500"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  โน้ตประวัติซ่อม / จุดสังเกต
                </span>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="เช่น เปลี่ยนแบตล่าสุด ม.ค. 69, ล้างแอร์ล่าสุด 6 เดือนก่อน"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-orange-500"
                />
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="submit"
                  disabled={!name.trim() || !brandModel.trim()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-5 py-2 rounded-xl text-xs font-semibold bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-40 transition-colors"
                >
                  <span>
                    {editingAsset ? "บันทึกการแก้ไข" : "บันทึกอุปกรณ์"}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleOpenAdd}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-orange-600 text-white hover:bg-orange-700 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มอุปกรณ์ใหม่</span>
              </button>
            </div>
          )}

          {/* Assets List */}
          {assets.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-500 dark:text-slate-400">
              ยังไม่มีอุปกรณ์ที่บันทึกไว้ ลองเพิ่มรถหรือเครื่องใช้ไฟฟ้าที่ใช้บ่อยด้านบนครับ
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {assets.map((asset) => {
                const catConfig =
                  CATEGORY_MAP[asset.category] ?? CATEGORY_MAP.automotive;
                const CatIcon = catConfig.icon;
                const history = buildAssetHistory(asset.id, cases);
                const isExpanded = expandedHistoryAssetId === asset.id;

                return (
                  <div
                    key={asset.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3 hover:border-orange-200 dark:hover:border-slate-700 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div
                          className={`p-2 rounded-xl border shrink-0 ${catConfig.accent}`}
                        >
                          <CatIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                            {asset.name}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300">
                            {asset.brandModel}
                            {asset.yearOrSpec ? ` • ${asset.yearOrSpec}` : ""}
                          </div>
                          {asset.notes && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              หมายเหตุ: {asset.notes}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-semibold">
                              {history.totalCases} เคส
                            </span>
                            {history.resolvedCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold">
                                ซ่อมจบแล้ว {history.resolvedCount}
                              </span>
                            )}
                            {history.totalCostThb > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 font-semibold">
                                ค่าซ่อมสะสม {history.totalCostThb.toLocaleString()} บ.
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onStartCaseWithAsset(asset)}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-orange-600 text-white hover:bg-orange-600 dark:hover:bg-orange-500 transition-colors"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          <span>เปิดเคสซ่อม</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(asset)}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-orange-600 dark:hover:text-orange-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          title="แก้ไขอุปกรณ์"
                          aria-label={`แก้ไข ${asset.name}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteAsset(asset.id)}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                          title="ลบอุปกรณ์"
                          aria-label={`ลบ ${asset.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Garage 2.0 Expandable Repair & Parts History */}
                    {history.totalCases > 0 && (
                      <div className="border-t border-slate-100 dark:border-slate-800 pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedHistoryAssetId(
                              isExpanded ? null : asset.id
                            )
                          }
                          className="w-full min-h-[34px] flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-orange-700 dark:hover:text-orange-400"
                        >
                          <span className="flex items-center gap-1.5">
                            <History className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                            <span>
                              ดูประวัติซ่อม &amp; อะไหล่ ({history.totalCases} เคส)
                            </span>
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${
                              isExpanded ? "rotate-180" : ""
                            }`}
                          />
                        </button>

                        {isExpanded && (
                          <div className="mt-2.5 space-y-3">
                            <div className="space-y-1.5">
                              {history.cases.map((c) => {
                                const stMeta =
                                  CASE_STATUS_META[c.status ?? "diagnosing"];
                                return (
                                  <button
                                    key={c.id}
                                    type="button"
                                    onClick={() => {
                                      onSelectCase?.(c.id);
                                      onClose();
                                    }}
                                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 hover:border-orange-300 px-3 py-2 text-left text-xs flex flex-wrap items-center justify-between gap-2 transition-colors"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                                        {c.title}
                                      </div>
                                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                        {formatCaseDate(c.updatedAt)}
                                        {c.repairCostThb
                                          ? ` · ${c.repairCostThb.toLocaleString()} บาท`
                                          : ""}
                                      </div>
                                    </div>
                                    <span
                                      className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${stMeta.badgeClass}`}
                                    >
                                      {stMeta.label}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            {history.partsHistory.length > 0 && (
                              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                                  <Package className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
                                  <span>อะไหล่ที่เคยเกี่ยวข้อง / เปลี่ยน</span>
                                </div>
                                <ul className="space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                                  {history.partsHistory
                                    .slice(0, 6)
                                    .map((part, idx) => (
                                      <li key={idx}>
                                        <span className="font-semibold">
                                          {part.name}
                                        </span>{" "}
                                        <span className="text-slate-500 dark:text-slate-400">
                                          ({part.specOrCode})
                                        </span>
                                      </li>
                                    ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
