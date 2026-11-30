import {
  STORAGE_KEY,
  createEmptyCase,
  generateId,
  isValidStoredCase,
} from "@/lib/case-helpers";
import { ALLOWED_MODEL_PROFILES } from "@/lib/models";
import { normalizeThemePreference } from "@/lib/theme";
import {
  ChatMessage,
  EquipmentAsset,
  ExplanationMode,
  FileAttachment,
  ModelProfileId,
  RepairCase,
  ThemePreference,
} from "@/types/repair";

const MAX_PERSISTED_DATA_URL_CHARS = 3_500_000;
const BLOB_OFFLOAD_MIN_CHARS = 8_192;

const DB_NAME = "fix-it-ai-db";
const DB_VERSION = 2;
const CASES_STORE = "cases";
const META_STORE = "meta";
const MEDIA_BLOBS_STORE = "media_blobs";

const ASSETS_META_KEY = "equipment-assets";
const ASSETS_FALLBACK_KEY = "fix-it-ai-assets-v1";
const MODE_META_KEY = "explanation-mode";
const MODE_FALLBACK_KEY = "fix-it-ai-mode-v1";
const MODEL_PROFILE_META_KEY = "model-profile";
const MODEL_PROFILE_FALLBACK_KEY = "fix-it-ai-model-profile-v1";
const THEME_META_KEY = "theme-preference";
const THEME_FALLBACK_KEY = "fix-it-ai-theme-v1";

export type StorageBackend = "indexeddb" | "localstorage";

interface PendingBlobWrite {
  id: string;
  blob: Blob;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let lastSavedCases: Map<string, RepairCase> | null = null;

function sanitizeAttachmentForStorage(att: FileAttachment): FileAttachment {
  const { previewUrl: _ignoredPreviewUrl, dataUrl, ...rest } = att;
  void _ignoredPreviewUrl;
  const keepDataUrl =
    typeof dataUrl === "string" && dataUrl.length <= MAX_PERSISTED_DATA_URL_CHARS
      ? dataUrl
      : undefined;

  return {
    ...rest,
    ...(keepDataUrl ? { dataUrl: keepDataUrl } : {}),
  };
}

function sanitizeMessageForStorage(msg: ChatMessage): ChatMessage {
  if (!msg.attachment && (!msg.attachments || msg.attachments.length === 0)) {
    return msg;
  }

  return {
    ...msg,
    ...(msg.attachment
      ? { attachment: sanitizeAttachmentForStorage(msg.attachment) }
      : {}),
    ...(msg.attachments
      ? { attachments: msg.attachments.map(sanitizeAttachmentForStorage) }
      : {}),
  };
}

export function sanitizeCaseForStorage(repairCase: RepairCase): RepairCase {
  const hasAttachments = repairCase.messages.some(
    (m) => m.attachment || (m.attachments && m.attachments.length > 0)
  );
  if (!hasAttachments) return repairCase;
  return {
    ...repairCase,
    messages: repairCase.messages.map(sanitizeMessageForStorage),
  };
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const match = dataUrl.match(/^data:([^;,]+)(?:;[^;,]+)*;base64,(.+)$/);
    if (!match) return null;
    const mimeType = match[1].trim() || "application/octet-stream";
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  } catch {
    return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to read blob"));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error("Blob read error"));
    reader.readAsDataURL(blob);
  });
}

function prepareAttachmentForIdb(
  att: FileAttachment,
  pendingBlobs: PendingBlobWrite[]
): FileAttachment {
  const { previewUrl: _ignoredPreviewUrl, dataUrl, ...rest } = att;
  void _ignoredPreviewUrl;

  if (
    typeof dataUrl === "string" &&
    dataUrl.length > BLOB_OFFLOAD_MIN_CHARS &&
    dataUrl.length <= MAX_PERSISTED_DATA_URL_CHARS
  ) {
    const blobId = att.blobId || `blob:${att.id || generateId("att")}`;
    const blob = dataUrlToBlob(dataUrl);
    if (blob) {
      pendingBlobs.push({ id: blobId, blob });
      return {
        ...rest,
        blobId,
      };
    }
  }

  const keepDataUrl =
    typeof dataUrl === "string" && dataUrl.length <= MAX_PERSISTED_DATA_URL_CHARS
      ? dataUrl
      : undefined;

  return {
    ...rest,
    ...(keepDataUrl ? { dataUrl: keepDataUrl } : {}),
  };
}

function prepareCaseForIdb(
  repairCase: RepairCase,
  pendingBlobs: PendingBlobWrite[]
): RepairCase {
  const hasAttachments = repairCase.messages.some(
    (m) => m.attachment || (m.attachments && m.attachments.length > 0)
  );
  if (!hasAttachments) return repairCase;

  return {
    ...repairCase,
    messages: repairCase.messages.map((msg) => {
      if (!msg.attachment && (!msg.attachments || msg.attachments.length === 0)) {
        return msg;
      }
      return {
        ...msg,
        ...(msg.attachment
          ? { attachment: prepareAttachmentForIdb(msg.attachment, pendingBlobs) }
          : {}),
        ...(msg.attachments
          ? {
              attachments: msg.attachments.map((att) =>
                prepareAttachmentForIdb(att, pendingBlobs)
              ),
            }
          : {}),
      };
    }),
  };
}

function collectBlobIdsFromCase(repairCase: RepairCase): string[] {
  const ids: string[] = [];
  for (const msg of repairCase.messages) {
    if (msg.attachment?.blobId) ids.push(msg.attachment.blobId);
    if (msg.attachments) {
      for (const att of msg.attachments) {
        if (att.blobId) ids.push(att.blobId);
      }
    }
  }
  return ids;
}

function isQuotaExceededError(err: unknown): boolean {
  if (typeof DOMException !== "undefined" && err instanceof DOMException) {
    return (
      err.name === "QuotaExceededError" ||
      err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
      err.code === 22
    );
  }
  if (typeof err === "object" && err !== null && "name" in err) {
    const name = String((err as { name: unknown }).name);
    return (
      name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED"
    );
  }
  return false;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(CASES_STORE)) {
          db.createObjectStore(CASES_STORE, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(MEDIA_BLOBS_STORE)) {
          db.createObjectStore(MEDIA_BLOBS_STORE, { keyPath: "id" });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => {
          dbPromise = null;
        };
        db.onversionchange = () => {
          dbPromise = null;
          db.close();
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function readLegacyLocalStorageCases(): RepairCase[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidStoredCase);
  } catch {
    return [];
  }
}

function readAllCasesFromIdb(db: IDBDatabase): Promise<RepairCase[]> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(CASES_STORE, "readonly");
      const store = tx.objectStore(CASES_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rawList = Array.isArray(req.result) ? req.result : [];
        const valid = rawList.filter(isValidStoredCase);
        valid.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        resolve(valid);
      };
      req.onerror = () => reject(req.error);
    } catch (err) {
      dbPromise = null;
      reject(err);
    }
  });
}

function writeCasesIncrementalToIdb(
  db: IDBDatabase,
  cases: RepairCase[]
): Promise<{ ok: boolean; quotaExceeded?: boolean }> {
  const currentIds = new Set(cases.map((c) => c.id));
  const hasBlobStore = db.objectStoreNames.contains(MEDIA_BLOBS_STORE);
  const storeNames = hasBlobStore
    ? [CASES_STORE, MEDIA_BLOBS_STORE]
    : [CASES_STORE];

  if (lastSavedCases !== null) {
    const prevMap = lastSavedCases;
    const changed = cases.filter((c) => prevMap.get(c.id) !== c);
    const removedIds = Array.from(prevMap.keys()).filter(
      (id) => !currentIds.has(id)
    );

    if (changed.length === 0 && removedIds.length === 0) {
      return Promise.resolve({ ok: true });
    }

    const removedBlobIds: string[] = [];
    for (const id of removedIds) {
      const oldCase = prevMap.get(id);
      if (oldCase) {
        removedBlobIds.push(...collectBlobIdsFromCase(oldCase));
      }
    }

    const pendingBlobs: PendingBlobWrite[] = [];
    const preparedChanged = changed.map((item) =>
      hasBlobStore
        ? prepareCaseForIdb(item, pendingBlobs)
        : sanitizeCaseForStorage(item)
    );

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeNames, "readwrite");
        const casesStore = tx.objectStore(CASES_STORE);
        const blobStore = hasBlobStore
          ? tx.objectStore(MEDIA_BLOBS_STORE)
          : null;

        for (const id of removedIds) {
          casesStore.delete(id);
        }
        if (blobStore) {
          for (const blobId of removedBlobIds) {
            blobStore.delete(blobId);
          }
          for (const entry of pendingBlobs) {
            blobStore.put({ id: entry.id, blob: entry.blob });
          }
        }
        for (const item of preparedChanged) {
          casesStore.put(item);
        }

        tx.oncomplete = () => {
          lastSavedCases = new Map(cases.map((c) => [c.id, c]));
          resolve({ ok: true });
        };
        tx.onerror = () =>
          resolve({ ok: false, quotaExceeded: isQuotaExceededError(tx.error) });
        tx.onabort = () =>
          resolve({ ok: false, quotaExceeded: isQuotaExceededError(tx.error) });
      } catch (err) {
        dbPromise = null;
        resolve({ ok: false, quotaExceeded: isQuotaExceededError(err) });
      }
    });
  }

  const pendingBlobs: PendingBlobWrite[] = [];
  const preparedAll = cases.map((item) =>
    hasBlobStore
      ? prepareCaseForIdb(item, pendingBlobs)
      : sanitizeCaseForStorage(item)
  );

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeNames, "readwrite");
      const casesStore = tx.objectStore(CASES_STORE);
      const blobStore = hasBlobStore ? tx.objectStore(MEDIA_BLOBS_STORE) : null;

      if (blobStore) {
        for (const entry of pendingBlobs) {
          blobStore.put({ id: entry.id, blob: entry.blob });
        }
      }

      const keysReq = casesStore.getAllKeys();
      keysReq.onsuccess = () => {
        const existingKeys = Array.isArray(keysReq.result) ? keysReq.result : [];
        for (const key of existingKeys) {
          if (typeof key === "string" && !currentIds.has(key)) {
            casesStore.delete(key);
          }
        }
        for (const item of preparedAll) {
          casesStore.put(item);
        }
      };

      tx.oncomplete = () => {
        lastSavedCases = new Map(cases.map((c) => [c.id, c]));
        resolve({ ok: true });
      };
      tx.onerror = () =>
        resolve({ ok: false, quotaExceeded: isQuotaExceededError(tx.error) });
      tx.onabort = () =>
        resolve({ ok: false, quotaExceeded: isQuotaExceededError(tx.error) });
    } catch (err) {
      dbPromise = null;
      resolve({ ok: false, quotaExceeded: isQuotaExceededError(err) });
    }
  });
}

export async function loadMediaBlobAsDataUrl(
  blobId: string
): Promise<string | null> {
  const db = await openDb();
  if (!db || !db.objectStoreNames.contains(MEDIA_BLOBS_STORE)) return null;

  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(MEDIA_BLOBS_STORE, "readonly");
      const store = tx.objectStore(MEDIA_BLOBS_STORE);
      const req = store.get(blobId);
      req.onsuccess = () => {
        const rec = req.result as { id?: string; blob?: unknown } | undefined;
        resolve(rec?.blob instanceof Blob ? rec.blob : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  if (!blob) return null;
  try {
    return await blobToDataUrl(blob);
  } catch {
    return null;
  }
}

/**
 * Hydrates offloaded binary blobs from IndexedDB back onto a specific case's attachments
 * on demand so inactive cases keep minimal memory footprint.
 */
export async function hydrateCaseMedia(
  repairCase: RepairCase
): Promise<RepairCase> {
  const missingBlobIds = new Set<string>();
  for (const msg of repairCase.messages) {
    if (msg.attachment?.blobId && !msg.attachment.dataUrl) {
      missingBlobIds.add(msg.attachment.blobId);
    }
    if (msg.attachments) {
      for (const att of msg.attachments) {
        if (att.blobId && !att.dataUrl) {
          missingBlobIds.add(att.blobId);
        }
      }
    }
  }

  if (missingBlobIds.size === 0) {
    return repairCase;
  }

  const resolvedMap = new Map<string, string>();
  await Promise.all(
    Array.from(missingBlobIds).map(async (blobId) => {
      const dataUrl = await loadMediaBlobAsDataUrl(blobId);
      if (dataUrl) {
        resolvedMap.set(blobId, dataUrl);
      }
    })
  );

  if (resolvedMap.size === 0) {
    return repairCase;
  }

  const hydrateAtt = (att: FileAttachment): FileAttachment => {
    if (!att.blobId || att.dataUrl) return att;
    const restored = resolvedMap.get(att.blobId);
    return restored ? { ...att, dataUrl: restored } : att;
  };

  return {
    ...repairCase,
    messages: repairCase.messages.map((msg) => ({
      ...msg,
      ...(msg.attachment ? { attachment: hydrateAtt(msg.attachment) } : {}),
      ...(msg.attachments
        ? { attachments: msg.attachments.map(hydrateAtt) }
        : {}),
    })),
  };
}

export async function loadCases(): Promise<{
  cases: RepairCase[];
  migratedFromLocalStorage: boolean;
  backend: StorageBackend;
}> {
  const db = await openDb();
  if (db) {
    try {
      const stored = await readAllCasesFromIdb(db);
      if (stored.length > 0) {
        lastSavedCases = new Map(stored.map((c) => [c.id, c]));
        return {
          cases: stored,
          migratedFromLocalStorage: false,
          backend: "indexeddb",
        };
      }

      const legacyCases = readLegacyLocalStorageCases();
      if (legacyCases.length > 0) {
        const writeResult = await writeCasesIncrementalToIdb(db, legacyCases);
        if (writeResult.ok) {
          try {
            localStorage.removeItem(STORAGE_KEY);
          } catch {
            // ignore cleanup failure
          }
          return {
            cases: legacyCases,
            migratedFromLocalStorage: true,
            backend: "indexeddb",
          };
        }
        return {
          cases: legacyCases,
          migratedFromLocalStorage: false,
          backend: "localstorage",
        };
      }

      lastSavedCases = new Map();
      return {
        cases: [createEmptyCase()],
        migratedFromLocalStorage: false,
        backend: "indexeddb",
      };
    } catch {
      // fall through to localStorage fallback below
    }
  }

  const fallbackCases = readLegacyLocalStorageCases();
  return {
    cases: fallbackCases.length > 0 ? fallbackCases : [createEmptyCase()],
    migratedFromLocalStorage: false,
    backend: "localstorage",
  };
}

export async function saveCases(cases: RepairCase[]): Promise<{
  ok: boolean;
  backend: StorageBackend;
  quotaExceeded?: boolean;
}> {
  const db = await openDb();
  if (db) {
    const result = await writeCasesIncrementalToIdb(db, cases);
    return {
      ...result,
      backend: "indexeddb",
    };
  }

  try {
    if (typeof localStorage === "undefined") {
      return { ok: false, backend: "localstorage" };
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(cases.map(sanitizeCaseForStorage))
    );
    return { ok: true, backend: "localstorage" };
  } catch (err) {
    return {
      ok: false,
      backend: "localstorage",
      quotaExceeded: isQuotaExceededError(err),
    };
  }
}

async function readMetaValue<T>(
  key: string,
  fallbackKey: string
): Promise<T | null> {
  const db = await openDb();
  if (db) {
    const value = await new Promise<T | null>((resolve) => {
      try {
        const tx = db.transaction(META_STORE, "readonly");
        const store = tx.objectStore(META_STORE);
        const req = store.get(key);
        req.onsuccess = () => {
          const record = req.result as { key?: string; value?: T } | undefined;
          resolve(record && "value" in record ? (record.value ?? null) : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        dbPromise = null;
        resolve(null);
      }
    });
    if (value !== null) {
      return value;
    }
  }

  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(fallbackKey);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeMetaValue<T>(
  key: string,
  fallbackKey: string,
  value: T
): Promise<boolean> {
  const db = await openDb();
  if (db) {
    const ok = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(META_STORE, "readwrite");
        const store = tx.objectStore(META_STORE);
        store.put({ key, value });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        dbPromise = null;
        resolve(false);
      }
    });
    if (ok) return true;
  }

  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(fallbackKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function isValidAsset(item: unknown): item is EquipmentAsset {
  if (typeof item !== "object" || item === null) return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.name === "string" &&
    typeof candidate.brandModel === "string"
  );
}

export async function loadAssets(): Promise<EquipmentAsset[]> {
  const stored = await readMetaValue<unknown>(
    ASSETS_META_KEY,
    ASSETS_FALLBACK_KEY
  );
  if (!Array.isArray(stored)) return [];
  return stored.filter(isValidAsset);
}

export async function saveAssets(assets: EquipmentAsset[]): Promise<boolean> {
  return writeMetaValue(ASSETS_META_KEY, ASSETS_FALLBACK_KEY, assets);
}

export async function loadExplanationMode(): Promise<ExplanationMode> {
  const stored = await readMetaValue<unknown>(MODE_META_KEY, MODE_FALLBACK_KEY);
  return stored === "technician" ? "technician" : "beginner";
}

export async function saveExplanationMode(
  mode: ExplanationMode
): Promise<boolean> {
  return writeMetaValue(MODE_META_KEY, MODE_FALLBACK_KEY, mode);
}

export async function loadModelProfile(): Promise<ModelProfileId> {
  const stored = await readMetaValue<unknown>(
    MODEL_PROFILE_META_KEY,
    MODEL_PROFILE_FALLBACK_KEY
  );
  if (
    typeof stored === "string" &&
    ALLOWED_MODEL_PROFILES.has(stored as ModelProfileId)
  ) {
    return stored as ModelProfileId;
  }
  return "auto";
}

export async function saveModelProfile(
  profile: ModelProfileId
): Promise<boolean> {
  return writeMetaValue(
    MODEL_PROFILE_META_KEY,
    MODEL_PROFILE_FALLBACK_KEY,
    profile
  );
}

export async function loadThemePreference(): Promise<ThemePreference> {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(THEME_FALLBACK_KEY);
      if (raw) {
        return normalizeThemePreference(raw);
      }
    }
  } catch {
    // ignore
  }
  const stored = await readMetaValue<unknown>(
    THEME_META_KEY,
    THEME_FALLBACK_KEY
  );
  return normalizeThemePreference(stored);
}

export async function saveThemePreference(
  theme: ThemePreference
): Promise<boolean> {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(THEME_FALLBACK_KEY, theme);
    }
  } catch {
    // ignore
  }
  return writeMetaValue(THEME_META_KEY, THEME_FALLBACK_KEY, theme);
}
