"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createEmptyCase, nowTimestamp } from "@/lib/case-helpers";
import {
  hydrateCaseMedia,
  loadAssets,
  loadCases,
  loadExplanationMode,
  loadModelProfile,
  saveAssets,
  saveCases,
  saveExplanationMode,
  saveModelProfile,
} from "@/lib/storage";
import {
  CaseStatus,
  EquipmentAsset,
  ExplanationMode,
  ModelProfileId,
  RepairCase,
  RepairCategory,
  ToastItem,
} from "@/types/repair";

type ToastFn = (
  tone: ToastItem["tone"],
  message: string,
  options?: { actionLabel?: string; onAction?: () => void }
) => void;

export function useRepairCases(addToast: ToastFn) {
  const [cases, setCases] = useState<RepairCase[]>([]);
  const [activeCaseId, setActiveCaseId] = useState<string>("");
  const [assets, setAssets] = useState<EquipmentAsset[]>([]);
  const [explanationMode, setExplanationMode] =
    useState<ExplanationMode>("beginner");
  const [modelProfile, setModelProfile] = useState<ModelProfileId>("auto");

  const hasLoadedRef = useRef(false);
  const skipNextSaveRef = useRef(false);
  const latestCasesRef = useRef<RepairCase[]>([]);
  const pendingSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const activeCaseIdRef = useRef("");
  const quotaWarnedRef = useRef(false);
  const hydratedIdsRef = useRef<Set<string>>(new Set());

  const flushCasesSave = useCallback(() => {
    if (!hasLoadedRef.current || latestCasesRef.current.length === 0) return;
    if (pendingSaveTimerRef.current) {
      clearTimeout(pendingSaveTimerRef.current);
      pendingSaveTimerRef.current = null;
    }
    saveCases(latestCasesRef.current).then((result) => {
      if (result.quotaExceeded && !quotaWarnedRef.current) {
        quotaWarnedRef.current = true;
        addToast(
          "warning",
          "พื้นที่เก็บข้อมูลในเบราว์เซอร์เต็ม เคสใหม่ที่มีไฟล์ขนาดใหญ่อาจไม่ถูกบันทึก แนะนำให้ลบเคสเก่าที่ไม่ใช้แล้วครับ"
        );
      }
    });
  }, [addToast]);

  // Initial hydration from IndexedDB
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      loadCases(),
      loadAssets(),
      loadExplanationMode(),
      loadModelProfile(),
    ]).then(([caseResult, loadedAssets, loadedMode, loadedModelProfile]) => {
      if (cancelled) return;
      hasLoadedRef.current = true;
      skipNextSaveRef.current = true;
      latestCasesRef.current = caseResult.cases;
      setCases(caseResult.cases);
      setAssets(loadedAssets);
      setExplanationMode(loadedMode);
      setModelProfile(loadedModelProfile);
      if (caseResult.cases[0]) {
        setActiveCaseId(caseResult.cases[0].id);
      }
      if (caseResult.migratedFromLocalStorage) {
        addToast(
          "info",
          "ย้ายประวัติเคสซ่อมไปยังระบบจัดเก็บใหม่ (IndexedDB) เรียบร้อยแล้ว"
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [addToast]);

  // Debounced persist
  useEffect(() => {
    latestCasesRef.current = cases;
    if (!hasLoadedRef.current || cases.length === 0) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    if (pendingSaveTimerRef.current) {
      clearTimeout(pendingSaveTimerRef.current);
    }
    pendingSaveTimerRef.current = setTimeout(() => {
      pendingSaveTimerRef.current = null;
      flushCasesSave();
    }, 250);

    return () => {
      if (pendingSaveTimerRef.current) {
        clearTimeout(pendingSaveTimerRef.current);
        pendingSaveTimerRef.current = null;
      }
    };
  }, [cases, flushCasesSave]);

  // Flush on page hide / unmount
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "hidden" &&
        pendingSaveTimerRef.current
      ) {
        flushCasesSave();
      }
    };
    const handlePageHide = () => {
      if (pendingSaveTimerRef.current) {
        flushCasesSave();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      if (pendingSaveTimerRef.current) {
        flushCasesSave();
      }
    };
  }, [flushCasesSave]);

  // Persist assets
  useEffect(() => {
    if (!hasLoadedRef.current) return;
    void saveAssets(assets);
  }, [assets]);

  const activeCase = cases.find((c) => c.id === activeCaseId) || cases[0];
  const resolvedActiveCaseId = activeCase?.id || "";

  useEffect(() => {
    activeCaseIdRef.current = resolvedActiveCaseId;
  }, [resolvedActiveCaseId]);

  // On-demand media blob hydration for the active case
  useEffect(() => {
    if (!activeCase || hydratedIdsRef.current.has(activeCase.id)) return;
    const needsHydration = activeCase.messages.some((m) =>
      [m.attachment, ...(m.attachments || [])].some(
        (att) => att?.blobId && !att.dataUrl
      )
    );
    if (!needsHydration) {
      hydratedIdsRef.current.add(activeCase.id);
      return;
    }

    let cancelled = false;
    hydrateCaseMedia(activeCase).then((hydrated) => {
      if (cancelled) return;
      hydratedIdsRef.current.add(activeCase.id);
      if (hydrated !== activeCase) {
        skipNextSaveRef.current = true;
        setCases((prev) =>
          prev.map((c) => (c.id === hydrated.id ? hydrated : c))
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeCase]);

  const selectCase = useCallback((id: string) => {
    setActiveCaseId(id);
  }, []);

  const createNewCase = useCallback(
    (category: RepairCategory = "automotive") => {
      const newCase = createEmptyCase(category);
      setCases((prev) => [newCase, ...prev]);
      setActiveCaseId(newCase.id);
      return newCase;
    },
    []
  );

  const startCaseWithAsset = useCallback(
    (asset: EquipmentAsset) => {
      const newCase = createEmptyCase(asset.category, asset);
      setCases((prev) => [newCase, ...prev]);
      setActiveCaseId(newCase.id);
      addToast(
        "info",
        `เปิดเคสสำหรับ ${asset.name} แล้ว พิมพ์หรือถ่ายรูปอาการได้เลย`
      );
      return newCase;
    },
    [addToast]
  );

  const deleteCaseWithUndo = useCallback(
    (id: string) => {
      const snapshotList = latestCasesRef.current;
      const targetIndex = snapshotList.findIndex((c) => c.id === id);
      if (targetIndex === -1) return;
      const deletedCase = snapshotList[targetIndex];
      const wasOnlyCase = snapshotList.length === 1;
      const replacementCase = wasOnlyCase ? createEmptyCase() : null;

      setCases((prev) => {
        const filtered = prev.filter((c) => c.id !== id);
        if (filtered.length === 0) {
          const fresh = replacementCase || createEmptyCase();
          setActiveCaseId(fresh.id);
          return [fresh];
        }
        if (activeCaseIdRef.current === id) {
          setActiveCaseId(filtered[0].id);
        }
        return filtered;
      });

      addToast("info", `ลบเคส "${deletedCase.title}" แล้ว`, {
        actionLabel: "เลิกทำ",
        onAction: () => {
          setCases((prev) => {
            if (prev.some((c) => c.id === deletedCase.id)) return prev;
            const cleaned = replacementCase
              ? prev.filter(
                  (c) =>
                    !(
                      c.id === replacementCase.id && c.messages.length === 0
                    )
                )
              : [...prev];
            const insertAt = Math.min(targetIndex, cleaned.length);
            cleaned.splice(insertAt, 0, deletedCase);
            return cleaned;
          });
          setActiveCaseId(deletedCase.id);
        },
      });
    },
    [addToast]
  );

  const renameCase = useCallback((id: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    const ts = nowTimestamp();
    setCases((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, title: trimmed, updatedAt: ts } : c
      )
    );
  }, []);

  const changeCaseStatus = useCallback((status: CaseStatus) => {
    const targetId = activeCaseIdRef.current;
    if (!targetId) return;
    const ts = nowTimestamp();
    setCases((prev) =>
      prev.map((c) =>
        c.id === targetId ? { ...c, status, updatedAt: ts } : c
      )
    );
  }, []);

  const changeActiveCaseCategory = useCallback((category: RepairCategory) => {
    const targetId = activeCaseIdRef.current;
    if (!targetId) return;
    const ts = nowTimestamp();
    setCases((prev) =>
      prev.map((c) =>
        c.id === targetId ? { ...c, category, updatedAt: ts } : c
      )
    );
  }, []);

  const updateCaseResolution = useCallback(
    (
      caseId: string,
      patch: { repairCostThb?: number; replacedPartsNote?: string }
    ) => {
      const ts = nowTimestamp();
      setCases((prev) =>
        prev.map((c) =>
          c.id === caseId
            ? {
                ...c,
                ...(patch.repairCostThb !== undefined
                  ? { repairCostThb: patch.repairCostThb }
                  : {}),
                ...(patch.replacedPartsNote !== undefined
                  ? { replacedPartsNote: patch.replacedPartsNote }
                  : {}),
                updatedAt: ts,
              }
            : c
        )
      );
    },
    []
  );

  const toggleStep = useCallback((stepKey: string) => {
    const targetId = activeCaseIdRef.current;
    if (!targetId) return;
    const ts = nowTimestamp();
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== targetId) return c;
        const nextSteps = { ...(c.completedSteps || {}) };
        nextSteps[stepKey] = !nextSteps[stepKey];
        return { ...c, completedSteps: nextSteps, updatedAt: ts };
      })
    );
  }, []);

  const toggleSafetyAck = useCallback((messageId: string) => {
    const targetId = activeCaseIdRef.current;
    if (!targetId) return;
    const ts = nowTimestamp();
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== targetId) return c;
        const nextAck = { ...(c.acknowledgedSafety || {}) };
        nextAck[messageId] = !nextAck[messageId];
        return { ...c, acknowledgedSafety: nextAck, updatedAt: ts };
      })
    );
  }, []);

  const saveAsset = useCallback(
    (asset: EquipmentAsset) => {
      setAssets((prev) => {
        const exists = prev.some((item) => item.id === asset.id);
        if (exists) {
          return prev.map((item) => (item.id === asset.id ? asset : item));
        }
        return [asset, ...prev];
      });
      addToast("success", `บันทึกอุปกรณ์ "${asset.name}" เรียบร้อยแล้ว`);
    },
    [addToast]
  );

  const deleteAsset = useCallback(
    (id: string) => {
      setAssets((prev) => prev.filter((item) => item.id !== id));
      addToast("info", "ลบอุปกรณ์ออกจากคลังแล้ว");
    },
    [addToast]
  );

  const changeExplanationMode = useCallback((mode: ExplanationMode) => {
    setExplanationMode(mode);
    void saveExplanationMode(mode);
  }, []);

  const changeModelProfile = useCallback((nextProfile: ModelProfileId) => {
    setModelProfile(nextProfile);
    void saveModelProfile(nextProfile);
  }, []);

  return {
    cases,
    setCases,
    activeCase,
    activeCaseId: resolvedActiveCaseId,
    setActiveCaseId,
    activeCaseIdRef,
    assets,
    explanationMode,
    modelProfile,
    selectCase,
    createNewCase,
    startCaseWithAsset,
    deleteCaseWithUndo,
    renameCase,
    changeCaseStatus,
    changeActiveCaseCategory,
    updateCaseResolution,
    toggleStep,
    toggleSafetyAck,
    saveAsset,
    deleteAsset,
    changeExplanationMode,
    changeModelProfile,
  };
}
