"use client";

import React from "react";
import {
  History,
  MessageSquare,
  SlidersHorizontal,
  Warehouse,
} from "lucide-react";

export type MobileNavTab = "diagnose" | "cases" | "garage" | "settings";

interface MobileBottomNavProps {
  activeTab: MobileNavTab;
  caseCount: number;
  assetCount: number;
  hasCustomSettings: boolean;
  onSelectTab: (tab: MobileNavTab) => void;
}

export default function MobileBottomNav({
  activeTab,
  caseCount,
  assetCount,
  hasCustomSettings,
  onSelectTab,
}: MobileBottomNavProps) {
  const items: {
    id: MobileNavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number | boolean;
  }[] = [
    { id: "diagnose", label: "วิเคราะห์", icon: MessageSquare },
    { id: "cases", label: "เคสซ่อม", icon: History, badge: caseCount },
    { id: "garage", label: "โรงรถ", icon: Warehouse, badge: assetCount },
    {
      id: "settings",
      label: "ตั้งค่า",
      icon: SlidersHorizontal,
      badge: hasCustomSettings,
    },
  ];

  return (
    <nav
      aria-label="แถบนำทางหลักบนมือถือ"
      className="md:hidden bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-2 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] grid grid-cols-4 gap-1 shrink-0"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            className={`relative min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
              active
                ? "text-orange-600 dark:text-orange-400 bg-orange-50/80 dark:bg-orange-950/40"
                : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            <div className="relative">
              <Icon className="w-5 h-5" />
              {typeof item.badge === "number" && item.badge > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-slate-800 dark:bg-slate-700 text-white text-[9px] font-bold flex items-center justify-center">
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              )}
              {item.badge === true && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-orange-600" />
              )}
            </div>
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
