"use client";

import React, { useEffect, useId, useState } from "react";
import {
  AlertCircle,
  Code2,
  GitBranch,
  Maximize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

interface MermaidDiagramProps {
  chart: string;
}

type MermaidModule = typeof import("mermaid")["default"];

let mermaidPromiseLight: Promise<MermaidModule> | null = null;
let diagramCounter = 0;

async function getConfiguredMermaid(isDark: boolean): Promise<MermaidModule> {
  if (!mermaidPromiseLight) {
    mermaidPromiseLight = import("mermaid").then((mod) => mod.default);
  }
  const mermaid = await mermaidPromiseLight;
  mermaid.initialize({
    startOnLoad: false,
    suppressErrorRendering: true,
    securityLevel: "strict",
    theme: "base",
    themeVariables: isDark
      ? {
          primaryColor: "#431407",
          primaryTextColor: "#F8FAFC",
          primaryBorderColor: "#FB923C",
          lineColor: "#94A3B8",
          secondaryColor: "#1E293B",
          tertiaryColor: "#0F172A",
          fontFamily: "var(--font-sans), sans-serif",
          fontSize: "13px",
        }
      : {
          primaryColor: "#FFF7ED",
          primaryTextColor: "#1E293B",
          primaryBorderColor: "#F97316",
          lineColor: "#64748B",
          secondaryColor: "#F8FAFC",
          tertiaryColor: "#FFFFFF",
          fontFamily: "var(--font-sans), sans-serif",
          fontSize: "13px",
        },
    flowchart: {
      curve: "basis",
      padding: 14,
    },
  });
  return mermaid;
}

function useDocumentDarkClass(): boolean {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const update = () => setIsDark(root.classList.contains("dark"));
    update();

    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

function MermaidDiagram({ chart }: MermaidDiagramProps) {
  const uniqueId = useId().replace(/:/g, "");
  const isDark = useDocumentDarkClass();
  const [svg, setSvg] = useState<string>("");
  const [showCode, setShowCode] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function renderChart() {
      try {
        const mermaid = await getConfiguredMermaid(isDark);

        const cleanChart = chart
          .replace(/\\n/g, "\n")
          .replace(/([^\{])"\}\}/g, '$1"}')
          .trim();

        diagramCounter += 1;
        const renderId = `mermaid-${uniqueId}-${diagramCounter}`;
        await mermaid.parse(cleanChart);
        const { svg: renderedSvg } = await mermaid.render(renderId, cleanChart);
        if (!cancelled) {
          setSvg(renderedSvg);
          setError(false);
        }
      } catch {
        if (typeof document !== "undefined") {
          document
            .querySelectorAll('[id^="dmermaid-"]')
            .forEach((el) => el.remove());
        }
        if (!cancelled) {
          setSvg("");
          setError(true);
        }
      }
    }

    if (chart) {
      void renderChart();
    }

    return () => {
      cancelled = true;
    };
  }, [chart, uniqueId, isDark]);

  useEffect(() => {
    if (!expanded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setExpanded(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [expanded]);

  if (!chart) return null;

  const openExpanded = () => {
    setZoom(1);
    setExpanded(true);
  };

  return (
    <>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="flex items-center justify-between px-3.5 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-0">
            <GitBranch className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400 shrink-0" />
            <span className="truncate">แผนภาพลำดับการตรวจเช็ก (Decision Flow)</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowCode((v) => !v)}
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>{showCode ? "ดูแผนภาพ" : "โค้ด"}</span>
            </button>
            {!showCode && !error && svg && (
              <button
                type="button"
                onClick={openExpanded}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-xs font-semibold text-orange-700 dark:text-orange-300 bg-orange-50 dark:bg-orange-950/60 hover:bg-orange-100 dark:hover:bg-orange-900/60 rounded-lg transition-colors"
                title="ขยายซูมแผนภาพเต็มจอ"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">ขยาย/ซูม</span>
              </button>
            )}
          </div>
        </div>

        <div className="p-3 sm:p-4 overflow-x-auto">
          {showCode ? (
            <pre className="text-xs font-mono text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 p-3 rounded-lg overflow-x-auto whitespace-pre-wrap">
              {chart}
            </pre>
          ) : error ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                ไม่สามารถแสดงแผนภาพอัตโนมัติสำหรับเคสนี้ได้ กรุณาดูขั้นตอนตรวจเช็ก
                หรือกดปุ่ม &quot;โค้ด&quot; เพื่อดูข้อความแผนภาพ
              </p>
            </div>
          ) : svg ? (
            <div
              onClick={openExpanded}
              className="flex justify-center min-w-[260px] [&>svg]:max-w-full [&>svg]:h-auto cursor-zoom-in"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <div className="py-6 text-center text-xs text-slate-400">
              กำลังสร้างแผนภาพ...
            </div>
          )}
        </div>
      </div>

      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          onClick={() => setExpanded(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full max-h-[90dvh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 shrink-0">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-800 dark:text-slate-100">
                <GitBranch className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                <span>แผนภาพลำดับการตรวจเช็ก</span>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((z) => Math.max(0.6, +(z - 0.25).toFixed(2)))
                    }
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                    title="ซูมออก"
                    aria-label="ซูมออก"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="px-2 text-xs font-semibold text-slate-700 dark:text-slate-200 min-w-[46px] text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))
                    }
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                    title="ซูมเข้า"
                    aria-label="ซูมเข้า"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                    title="รีเซ็ตขนาด"
                    aria-label="รีเซ็ตขนาด"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-white"
                  title="ปิด (Esc)"
                  aria-label="ปิดแผนภาพ"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 sm:p-6">
              <div
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: "top center",
                }}
                className="flex justify-center transition-transform duration-150 [&>svg]:max-w-full [&>svg]:h-auto"
                dangerouslySetInnerHTML={{ __html: svg }}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default React.memo(MermaidDiagram);
