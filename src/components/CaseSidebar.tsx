"use client";

import React, { useState } from "react";
import {
  History,
  MessageSquarePlus,
  Moon,
  Pencil,
  Search,
  Sun,
  Trash2,
  Warehouse,
  Wrench,
  X,
} from "lucide-react";
import { formatCaseDate } from "@/lib/case-helpers";
import { CASE_STATUS_META, CATEGORY_MAP } from "@/lib/categories";
import { CaseStatus, RepairCase, RepairCategory } from "@/types/repair";

interface CaseSidebarProps {
  cases: RepairCase[];
  activeCaseId: string;
  assetCount: number;
  isOpen: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onClose: () => void;
  onNewCase: (category?: RepairCategory) => void;
  onOpenGarage: () => void;
  onSelectCase: (id: string) => void;
  onDeleteCase: (id: string, e: React.MouseEvent) => void;
  onRenameCase: (id: string, newTitle: string) => void;
}

const FILTER_OPTIONS: { id: RepairCategory | "all"; label: string }[] = [
  { id: "all", label: "ทั้งหมด" },
  { id: "automotive", label: "รถ" },
  { id: "appliance", label: "แอร์/ไฟฟ้า" },
  { id: "electronics", label: "คอม/ไอที" },
  { id: "home_office", label: "สำนักงาน" },
];

const STATUS_FILTER_OPTIONS: { id: CaseStatus | "all"; label: string }[] = [
  { id: "all", label: "ทุกสถานะ" },
  { id: "diagnosing", label: "กำลังตรวจ" },
  { id: "waiting_parts", label: "รออะไหล่" },
  { id: "resolved", label: "เสร็จแล้ว" },
];

function CaseSidebar({
  cases,
  activeCaseId,
  assetCount,
  isOpen,
  isDark,
  onToggleTheme,
  onClose,
  onNewCase,
  onOpenGarage,
  onSelectCase,
  onDeleteCase,
  onRenameCase,
}: CaseSidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<RepairCategory | "all">(
    "all"
  );
  const [statusFilter, setStatusFilter] = useState<CaseStatus | "all">("all");
  const [editingCaseId, setEditingCaseId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredCases = cases.filter((c) => {
    if (categoryFilter !== "all" && c.category !== categoryFilter) {
      return false;
    }
    const status = c.status ?? "diagnosing";
    if (statusFilter !== "all" && status !== statusFilter) {
      return false;
    }
    if (!normalizedQuery) return true;
    return (
      c.title.toLowerCase().includes(normalizedQuery) ||
      (c.assetSummary || "").toLowerCase().includes(normalizedQuery)
    );
  });

  const startRename = (c: RepairCase, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingCaseId(c.id);
    setEditingTitle(c.title);
  };

  const commitRename = (c: RepairCase) => {
    const trimmed = editingTitle.trim();
    if (trimmed && trimmed !== c.title) {
      onRenameCase(c.id, trimmed);
    }
    setEditingCaseId(null);
  };

  const cancelRename = () => {
    setEditingCaseId(null);
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/55 backdrop-blur-xs lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[84vw] max-w-[320px] lg:w-64 xl:w-72 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-xs">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-base text-slate-900 dark:text-white leading-none">
                Fix it AI
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                ผู้ช่วยซ่อมสำหรับทุกคน
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white lg:hidden"
            aria-label="ปิดแถบข้าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 space-y-2.5 border-b border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onNewCase()}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold shadow-xs transition-colors"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>เปิดเคสซ่อมใหม่</span>
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            className="w-full min-h-[42px] flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-orange-50 dark:hover:bg-slate-700 hover:text-orange-800 dark:hover:text-orange-300 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 transition-colors"
          >
            <span className="flex items-center gap-2">
              <Warehouse className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              <span>อุปกรณ์ของฉัน (Garage)</span>
            </span>
            {assetCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                {assetCount}
              </span>
            )}
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาประวัติเคสซ่อม..."
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-8 py-1.5 text-base sm:text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-orange-400 focus:bg-white dark:focus:bg-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white absolute right-1 top-1/2 -translate-y-1/2"
                aria-label="ล้างคำค้นหา"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {FILTER_OPTIONS.map((opt) => {
              const active = categoryFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategoryFilter(opt.id)}
                  className={`min-h-[30px] px-2.5 py-1 rounded-full text-[11px] font-medium shrink-0 transition-colors ${
                    active
                      ? "bg-slate-900 dark:bg-orange-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {STATUS_FILTER_OPTIONS.map((opt) => {
              const active = statusFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`min-h-[28px] px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 transition-colors border ${
                    active
                      ? "border-orange-500 bg-orange-50 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
          <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center justify-between gap-1.5">
            <span className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              <span>ประวัติเคสซ่อม</span>
            </span>
            <span className="text-[10px] font-semibold text-slate-400">
              {filteredCases.length}
            </span>
          </div>

          {filteredCases.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-slate-400 dark:text-slate-500">
              ไม่พบเคสที่ตรงกับคำค้นหรือหมวดหมู่ที่เลือก
            </div>
          ) : (
            filteredCases.map((c) => {
              const isSelected = c.id === activeCaseId;
              const isEditing = editingCaseId === c.id;
              const catConfig =
                CATEGORY_MAP[c.category] ?? CATEGORY_MAP.automotive;
              const CatIcon = catConfig.icon;
              const statusMeta =
                CASE_STATUS_META[c.status ?? "diagnosing"];

              return (
                <div
                  key={c.id}
                  onClick={() => !isEditing && onSelectCase(c.id)}
                  className={`group rounded-xl px-3 py-2.5 text-xs cursor-pointer transition-colors space-y-1.5 ${
                    isSelected
                      ? "bg-orange-50 dark:bg-orange-950/40 text-orange-900 dark:text-orange-100 border border-orange-200 dark:border-orange-800"
                      : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 border border-transparent"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <CatIcon
                        className={`w-3.5 h-3.5 shrink-0 ${catConfig.badgeColor}`}
                      />
                      {isEditing ? (
                        <input
                          type="text"
                          autoFocus
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitRename(c);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelRename();
                            }
                          }}
                          onBlur={() => commitRename(c)}
                          className="w-full rounded-lg border border-orange-400 bg-white dark:bg-slate-900 px-2 py-1 text-base sm:text-xs font-semibold text-slate-900 dark:text-white focus:outline-none"
                        />
                      ) : (
                        <span
                          className={`truncate ${
                            isSelected ? "font-semibold" : "font-medium"
                          }`}
                        >
                          {c.title}
                        </span>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => startRename(c, e)}
                          className="min-w-[32px] min-h-[32px] flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-orange-600 dark:hover:text-orange-400 rounded-lg transition-opacity"
                          title="เปลี่ยนชื่อเคส"
                          aria-label={`เปลี่ยนชื่อเคส ${c.title}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => onDeleteCase(c.id, e)}
                          className="min-w-[32px] min-h-[32px] flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg transition-opacity"
                          title="ลบเคสนี้"
                          aria-label={`ลบเคส ${c.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pl-5 text-[10px]">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border font-medium ${statusMeta.badgeClass}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`}
                      />
                      <span>{statusMeta.label}</span>
                    </span>
                    <span className="text-slate-400 dark:text-slate-500 truncate">
                      {formatCaseDate(c.updatedAt)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 space-y-2">
          <button
            type="button"
            onClick={onToggleTheme}
            className="w-full min-h-[38px] flex items-center justify-between px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-orange-300 transition-colors"
          >
            <span className="flex items-center gap-2">
              {isDark ? (
                <Moon className="w-3.5 h-3.5 text-orange-400" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-orange-600" />
              )}
              <span>{isDark ? "โหมดมืด (โรงรถ)" : "โหมดสว่าง"}</span>
            </span>
            <span className="text-[11px] text-slate-400">สลับธีม</span>
          </button>

          <div className="rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-800 px-3 py-2 text-center">
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              พัฒนาโดย
            </div>
            <div className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
              Dev. By Kru.Gorthailand
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export default React.memo(CaseSidebar);
