"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("App route error:", error);
  }, [error]);

  return (
    <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-orange-100 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            เกิดข้อผิดพลาดในการแสดงผลหน้านี้
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            ไม่ต้องกังวล ประวัติเคสซ่อมและคลังอุปกรณ์ของคุณยังปลอดภัยอยู่ในเครื่อง
            กดลองโหลดใหม่อีกครั้งได้เลยครับ
          </p>
        </div>
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold transition-colors w-full sm:w-auto"
        >
          <RotateCcw className="w-4 h-4" />
          <span>โหลดหน้าใหม่อีกครั้ง</span>
        </button>
      </div>
    </div>
  );
}
