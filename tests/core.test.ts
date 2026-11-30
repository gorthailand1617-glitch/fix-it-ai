import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAffiliateSubId,
  buildShopeeAffiliateLink,
  hasActiveAffiliateConfig,
} from "@/lib/affiliate";
import { validateApiOrigin } from "@/lib/api-security";
import {
  buildAssetHistory,
  createUserMessage,
  detectAttachmentKind,
} from "@/lib/case-helpers";
import { getDemoDiagnosticResponse } from "@/lib/demo-responses";
import { extractPartialPreview } from "@/lib/diagnose-stream";
import { extractAndNormalizeDiagnostic } from "@/lib/diagnostic-schema";
import {
  compactDiagnosticForHistory,
  compactUserHistoryText,
} from "@/lib/history-compact";
import {
  formatMediaDuration,
  isAllowedGeminiMediaMime,
  isValidGeminiFileName,
  MAX_INLINE_SINGLE_BYTES,
  normalizeMediaMimeType,
  shouldUseGeminiFileUpload,
  summarizeAttachmentKinds,
} from "@/lib/media-helpers";
import { buildSystemPrompt } from "@/lib/prompts";
import {
  classifyModelFailureReason,
  formatFriendlyApiError,
  isHighDemandError,
  isRetryableModelError,
  isTimeoutError,
  parseDiagnoseStreamLine,
} from "@/lib/gemini-errors";
import { findRelevantTechNotes } from "@/lib/knowledge-base";
import {
  getModelCooldown,
  markModelHealthy,
  markModelUnhealthy,
  prioritizeHealthyModels,
  resetModelHealth,
} from "@/lib/model-health";
import {
  getModelDisplayName,
  isGemini4Model,
  resolveCandidateModels,
  supportsThinkingLevel,
} from "@/lib/models";
import { checkRateLimit, checkRateLimitAsync } from "@/lib/rate-limit";
import {
  buildRepairSheetData,
  formatPartsListForCopy,
  formatRepairSheetForLine,
} from "@/lib/repair-sheet";
import { DiagnosticResponse, RepairCase } from "@/types/repair";

const AFFILIATE_ENV_KEYS = [
  "NEXT_PUBLIC_SHOPEE_AFFILIATE_TEMPLATE",
  "NEXT_PUBLIC_SHOPEE_AFFILIATE_ID",
  "NEXT_PUBLIC_AFFILIATE_SUB_ID",
] as const;

function withAffiliateEnv(
  overrides: Partial<Record<(typeof AFFILIATE_ENV_KEYS)[number], string | undefined>>,
  fn: () => void
) {
  const prev: Partial<Record<(typeof AFFILIATE_ENV_KEYS)[number], string | undefined>> = {};
  for (const key of AFFILIATE_ENV_KEYS) {
    prev[key] = process.env[key];
    delete process.env[key];
  }
  for (const [key, val] of Object.entries(overrides)) {
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
  try {
    fn();
  } finally {
    for (const key of AFFILIATE_ENV_KEYS) {
      if (prev[key] !== undefined) {
        process.env[key] = prev[key];
      } else {
        delete process.env[key];
      }
    }
  }
}

describe("affiliate", () => {
  it("builds default Shopee search links when templates and direct affiliate ID are empty", () => {
    withAffiliateEnv({}, () => {
      const shopee = buildShopeeAffiliateLink("แคปรันแอร์ 35uF");

      assert.ok(shopee.startsWith("https://shopee.co.th/search?keyword="));
      assert.equal(hasActiveAffiliateConfig(), false);
    });
  });

  it("applies {url}, {subId}, and prefix templates and ignores invalid non-HTTP templates", () => {
    withAffiliateEnv(
      {
        NEXT_PUBLIC_SHOPEE_AFFILIATE_TEMPLATE:
          "https://invl.io/abc?url={url}&kw={keyword}&sub={subId}",
      },
      () => {
        const shopee = buildShopeeAffiliateLink("obd2", {
          category: "automotive",
          itemType: "tool",
          source: "card",
        });

        assert.ok(shopee.startsWith("https://invl.io/abc?url="));
        assert.ok(shopee.includes("&kw=obd2"));
        assert.ok(shopee.includes("&sub=fixitai-automotive-tool-card"));
        assert.equal(hasActiveAffiliateConfig(), true);

        process.env.NEXT_PUBLIC_SHOPEE_AFFILIATE_TEMPLATE =
          "https://invl.io/shp?url=";
        const shopeePrefix = buildShopeeAffiliateLink("หัวเทียน");
        assert.ok(
          shopeePrefix.startsWith("https://invl.io/shp?url=https%3A%2F%2F")
        );
      }
    );

    withAffiliateEnv(
      {
        NEXT_PUBLIC_SHOPEE_AFFILIATE_TEMPLATE: "AQ.Ab8RN6invalidTokenNotUrl",
      },
      () => {
        const fallback = buildShopeeAffiliateLink("หัวเทียน");
        assert.ok(fallback.startsWith("https://shopee.co.th/search?keyword="));
        assert.equal(hasActiveAffiliateConfig(), false);
      }
    );
  });

  it("builds direct Shopee an_redir URLs with sub_id and validates affiliate ID", () => {
    withAffiliateEnv(
      {
        NEXT_PUBLIC_SHOPEE_AFFILIATE_ID: "15324120009",
        NEXT_PUBLIC_AFFILIATE_SUB_ID: "my-shop_01!",
      },
      () => {
        assert.equal(
          buildAffiliateSubId({
            category: "automotive",
            itemType: "part",
            source: "card",
          }),
          "myshop_01-automotive-part-card"
        );

        const shopee = buildShopeeAffiliateLink("หัวเทียนอิริเดียม", {
          category: "automotive",
          itemType: "part",
          source: "card",
        });
        assert.ok(
          shopee.startsWith("https://s.shopee.co.th/an_redir?origin_link=")
        );
        assert.ok(shopee.includes("&affiliate_id=15324120009"));
        assert.ok(shopee.includes("&sub_id=myshop_01-automotive-part-card"));
        assert.equal(hasActiveAffiliateConfig(), true);
      }
    );

    withAffiliateEnv(
      {
        NEXT_PUBLIC_SHOPEE_AFFILIATE_ID: "x",
      },
      () => {
        const shopee = buildShopeeAffiliateLink("มัลติมิเตอร์");
        assert.ok(shopee.startsWith("https://shopee.co.th/search?keyword="));
        assert.equal(hasActiveAffiliateConfig(), false);
      }
    );
  });
});

describe("knowledge-base", () => {
  it("matches specific vehicle model and avoids false match across brands", () => {
    const captivaHits = findRelevantTechNotes(
      "Captiva C140 ขึ้นไฟเตือนเบรกมือไฟฟ้า EPB",
      { category: "automotive" }
    );
    assert.ok(captivaHits.some((n) => n.id === "chevy-captiva-c140-epb"));

    const civicHits = findRelevantTechNotes(
      "Honda Civic ไฟเบรกมือไฟฟ้า EPB ค้าง",
      { category: "automotive" }
    );
    assert.equal(
      civicHits.some((n) => n.id === "chevy-captiva-c140-epb"),
      false
    );
  });

  it("matches home aircon note and excludes car aircon queries", () => {
    const homeAcHits = findRelevantTechNotes(
      "แอร์บ้านเปิดแล้วมีแต่ลมไม่เย็น คอยล์ร้อนไม่หมุน",
      { category: "appliance" }
    );
    assert.ok(homeAcHits.some((n) => n.id === "aircon-inverter-vs-fixed"));

    const carAcHits = findRelevantTechNotes("แอร์รถยนต์ไม่เย็น มีแต่ลมร้อน", {
      category: "automotive",
    });
    assert.equal(
      carAcHits.some((n) => n.id === "aircon-inverter-vs-fixed"),
      false
    );
  });

  it("enforces word boundaries on short ASCII model codes", () => {
    const hits = findRelevantTechNotes("รหัสอะไหล่ abc119 มีปัญหา", {
      category: "automotive",
    });
    assert.equal(hits.some((n) => n.id === "nissan-tiida-c11"), false);
  });
});

describe("diagnostic-schema", () => {
  it("parses plain, fenced, and embedded JSON and normalizes missing fields", () => {
    const fenced = [
      "```json",
      JSON.stringify({
        headline: "เช็กแบตเตอรี่รถยนต์",
        riskLevel: "invalid-level",
        riskSummary: "",
        summaryTable: [
          { label: "อุปกรณ์", value: "รถยนต์" },
          { label: "", value: "ignored" },
        ],
        inspectionSteps: [
          {
            title: "วัดไฟแบต",
            steps: ["เปิดฝากระโปรง", "วัดขั้วแบต"],
          },
        ],
        recommendedParts: [
          {
            name: "แบตเตอรี่ 12V",
            specOrCode: "LN2",
            howToVerify: "เทียบขั้ว",
            estimatedPriceThb: "2,200 บาท",
          },
        ],
        wizardQuestions: [
          {
            question: "มีเสียงไหม",
            options: [{ label: "มีเสียงแชะ ๆ" }],
          },
        ],
      }),
      "```",
    ].join("\n");

    const parsed = extractAndNormalizeDiagnostic(fenced);
    assert.equal(parsed.headline, "เช็กแบตเตอรี่รถยนต์");
    assert.equal(parsed.riskLevel, "caution");
    assert.equal(parsed.summaryTable.length, 1);
    assert.equal(parsed.inspectionSteps[0]?.stepNumber, 1);
    assert.equal(parsed.recommendedParts[0]?.searchKeyword, "แบตเตอรี่ 12V");
    assert.equal(parsed.wizardQuestions[0]?.id, "q1");

    const proseWrapped = `คำตอบคือ:\n{"headline":"ทดสอบ","riskLevel":"safe","riskSummary":"ปลอดภัย"}\nเรียบร้อย`;
    const parsedProse = extractAndNormalizeDiagnostic(proseWrapped);
    assert.equal(parsedProse.headline, "ทดสอบ");
    assert.equal(parsedProse.riskLevel, "safe");
  });

  it("throws on non-JSON input", () => {
    assert.throws(() => extractAndNormalizeDiagnostic("นี่ไม่ใช่ JSON"));
  });
});

describe("history-compact", () => {
  it("compacts verbose diagnostics and truncates oversized user history", () => {
    const sample: DiagnosticResponse = {
      headline: "ตรวจเช็กแอร์ไม่เย็น",
      riskLevel: "caution",
      riskSummary: "สับเบรกเกอร์ก่อนเปิดฝา",
      summaryTable: [
        { label: "อุปกรณ์", value: "แอร์บ้าน" },
        { label: "อาการ", value: "มีแต่ลม" },
      ],
      honestyNote: "ข้อมูลเบื้องต้น",
      mermaidChart: "flowchart TD\nA-->B\nB-->C\nC-->D",
      inspectionSteps: [
        {
          stepNumber: 1,
          title: "ล้างฟิลเตอร์",
          goal: "เพิ่มการไหลเวียนลม",
          steps: ["เปิดฝา", "ล้างน้ำ"],
          standard: "สะอาด",
          safety: "ปิดแอร์ก่อน",
          reportBack: "สะอาดหรือตัน",
        },
      ],
      toolsNeeded: [{ name: "ไขควงแฉก", purpose: "เปิดฝา", optional: false }],
      recommendedParts: [
        {
          name: "แคปรัน",
          specOrCode: "35uF 450V",
          howToVerify: "ดูฉลาก",
          estimatedPriceThb: "120 บาท",
          searchKeyword: "แคปรัน 35uF",
        },
      ],
      wizardQuestions: [],
      closingPrompt: "ลองทำตามขั้นที่ 1",
    };

    const compacted = compactDiagnosticForHistory(sample);
    assert.ok(compacted.includes("ตรวจเช็กแอร์ไม่เย็น"));
    assert.ok(compacted.includes("ล้างฟิลเตอร์"));
    assert.ok(compacted.includes("แคปรัน (35uF 450V)"));
    assert.ok(compacted.length < JSON.stringify(sample).length);

    const longText = "ก".repeat(2000);
    const truncated = compactUserHistoryText(longText, 100);
    assert.ok(truncated.length < 150);
    assert.ok(truncated.includes("ตัดทอนข้อความรอบก่อน"));
  });
});

describe("repair-sheet", () => {
  it("deduplicates tools and parts, tracks completed steps, and formats LINE text", () => {
    const sampleCase: RepairCase = {
      id: "case-1",
      title: "แอร์ห้องนอนไม่เย็น",
      category: "appliance",
      status: "waiting_parts",
      completedSteps: { "msg-2:1": true },
      updatedAt: 1700000000000,
      messages: [
        {
          id: "msg-1",
          role: "assistant",
          text: "รอบแรก",
          timestamp: 1700000000000,
          diagnostic: {
            headline: "รอบแรก",
            riskLevel: "caution",
            riskSummary: "สับเบรกเกอร์",
            summaryTable: [],
            inspectionSteps: [],
            toolsNeeded: [{ name: "ไขควงแฉก", purpose: "เปิดฝา" }],
            recommendedParts: [
              {
                name: "แคปรัน",
                specOrCode: "35uF 450V",
                howToVerify: "ดูฉลาก",
                estimatedPriceThb: "120 บาท",
                searchKeyword: "แคปรัน",
              },
            ],
            wizardQuestions: [],
            closingPrompt: "",
          },
        },
        {
          id: "msg-2",
          role: "assistant",
          text: "รอบสอง",
          timestamp: 1700000005000,
          diagnostic: {
            headline: "สรุปอาการแคปรันเสื่อม",
            riskLevel: "caution",
            riskSummary: "สับเบรกเกอร์ทุกครั้ง",
            summaryTable: [{ label: "รุ่น", value: "Inverter 12000 BTU" }],
            inspectionSteps: [
              {
                stepNumber: 1,
                title: "เช็กพัดลมตัวนอก",
                goal: "ดูการทำงาน",
                steps: ["เดินออกไปดู"],
                standard: "หมุนแรง",
                safety: "อย่าแหย่มือ",
                reportBack: "หมุนไหม",
              },
              {
                stepNumber: 2,
                title: "ดูสภาพบวมของแคปรัน",
                goal: "เช็กความเสียหาย",
                steps: ["เปิดฝาบน"],
                standard: "ก้นแบนไม่บวม",
                safety: "คายประจุก่อน",
                reportBack: "บวมไหม",
              },
            ],
            toolsNeeded: [
              { name: "ไขควงแฉก", purpose: "เปิดฝาบน" },
              { name: "ไขควงวัดไฟ", purpose: "เช็กไฟ" },
            ],
            recommendedParts: [
              {
                name: "แคปรัน",
                specOrCode: "35uF 450V",
                howToVerify: "ดูฉลากเดิม",
                estimatedPriceThb: "150 บาท",
                searchKeyword: "แคปรัน 35uF",
              },
            ],
            wizardQuestions: [],
            closingPrompt: "",
          },
        },
      ],
    };

    const sheet = buildRepairSheetData(sampleCase);
    assert.equal(sheet.statusLabel, "รออะไหล่");
    assert.equal(sheet.toolsNeeded.length, 2);
    assert.equal(sheet.recommendedParts.length, 1);
    assert.equal(sheet.steps[0]?.done, true);
    assert.equal(sheet.steps[1]?.done, false);

    const lineText = formatRepairSheetForLine(sampleCase);
    assert.ok(lineText.includes("✅ ขั้นที่ 1: เช็กพัดลมตัวนอก"));
    assert.ok(lineText.includes("⬜ ขั้นที่ 2: ดูสภาพบวมของแคปรัน"));

    const partsText = formatPartsListForCopy(sampleCase);
    assert.ok(partsText.includes("แคปรัน"));
    assert.ok(partsText.includes("35uF 450V"));
  });
});

describe("rate-limit", () => {
  it("allows requests within limit and blocks once exceeded", () => {
    const key = "test-client-ip-phase4";
    const r1 = checkRateLimit(key, 2, 60_000);
    const r2 = checkRateLimit(key, 2, 60_000);
    const r3 = checkRateLimit(key, 2, 60_000);

    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);
    assert.equal(r3.allowed, false);
    assert.ok(r3.retryAfterSeconds >= 1);
  });
});

describe("gemini-errors", () => {
  it("detects 503 UNAVAILABLE high demand errors as retryable and formats friendly Thai text", () => {
    const raw503 =
      '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}';

    assert.equal(isHighDemandError(raw503), true);
    assert.equal(isRetryableModelError(raw503), true);

    const friendly = formatFriendlyApiError(new Error(raw503));
    assert.ok(friendly.includes("503"));
    assert.ok(!friendly.includes("{"));
  });

  it("formats 429 quota and invalid API key errors cleanly", () => {
    const friendly429 = formatFriendlyApiError(
      new Error("429 RESOURCE_EXHAUSTED: Quota exceeded")
    );
    assert.ok(friendly429.includes("429"));

    const friendlyAuth = formatFriendlyApiError(
      new Error("400 API_KEY_INVALID: API key not valid")
    );
    assert.ok(friendlyAuth.includes("GEMINI_API_KEY"));
  });

  it("classifies timeouts and safely parses NDJSON or non-JSON proxy error lines", () => {
    assert.equal(isTimeoutError("Model gemini-4-hydrogen timed out"), true);
    assert.equal(isRetryableModelError("Model gemini-4-hydrogen timed out"), true);
    assert.equal(
      classifyModelFailureReason("429 RESOURCE_EXHAUSTED"),
      "quota"
    );
    assert.equal(
      classifyModelFailureReason("503 UNAVAILABLE"),
      "high_demand"
    );
    assert.equal(
      classifyModelFailureReason("Model gemini-4-hydrogen timed out"),
      "timeout"
    );
    assert.equal(classifyModelFailureReason("404 NOT_FOUND"), "not_found");

    assert.equal(parseDiagnoseStreamLine("   "), null);

    const parsed = parseDiagnoseStreamLine(
      JSON.stringify({
        type: "status",
        stage: "analyzing",
        message: "กำลังวิเคราะห์",
      })
    );
    assert.equal(parsed?.type, "status");

    assert.throws(
      () => parseDiagnoseStreamLine("An error occurred with your deployment"),
      (err: unknown) =>
        err instanceof Error &&
        !(err instanceof SyntaxError) &&
        err.message.includes("ลองวิเคราะห์ใหม่")
    );
  });
});

describe("model-health", () => {
  it("moves cooled-down models behind healthy ones, respects pinFirst, and restores on expiry/recovery", () => {
    resetModelHealth();
    try {
      const models = [
        "gemini-4-hydrogen",
        "gemini-4-neon",
        "gemini-3.8-flash",
        "gemini-3.5-flash-lite",
      ];
      const baseTime = 1_000_000;

      markModelUnhealthy("gemini-4-hydrogen", "high_demand", baseTime);
      markModelUnhealthy("gemini-4-neon", "quota", baseTime);
      markModelUnhealthy("gemini-3.8-flash", "timeout", baseTime);

      assert.deepEqual(
        prioritizeHealthyModels(models, { now: baseTime + 1000 }),
        [
          "gemini-3.5-flash-lite",
          "gemini-3.8-flash",
          "gemini-4-hydrogen",
          "gemini-4-neon",
        ]
      );

      assert.deepEqual(
        prioritizeHealthyModels(models, { pinFirst: true, now: baseTime + 1000 }),
        [
          "gemini-4-hydrogen",
          "gemini-3.5-flash-lite",
          "gemini-3.8-flash",
          "gemini-4-neon",
        ]
      );

      assert.equal(
        getModelCooldown("gemini-3.8-flash", baseTime + 61_000),
        null
      );
      assert.deepEqual(
        prioritizeHealthyModels(models, { now: baseTime + 61_000 }),
        [
          "gemini-3.8-flash",
          "gemini-3.5-flash-lite",
          "gemini-4-hydrogen",
          "gemini-4-neon",
        ]
      );

      markModelHealthy("gemini-4-hydrogen");
      assert.deepEqual(
        prioritizeHealthyModels(models, { now: baseTime + 61_000 }),
        [
          "gemini-4-hydrogen",
          "gemini-3.8-flash",
          "gemini-3.5-flash-lite",
          "gemini-4-neon",
        ]
      );
    } finally {
      resetModelHealth();
    }
  });
});

describe("models", () => {
  it("prioritizes Gemini 4 models by default and respects requested profile", () => {
    const autoModels = resolveCandidateModels({ requestedProfile: "auto" });
    assert.equal(autoModels[0], "gemini-4-hydrogen");
    assert.ok(autoModels.includes("gemini-4-neon"));
    assert.ok(autoModels.includes("gemini-3.5-flash-lite"));

    const carbonModels = resolveCandidateModels({
      requestedProfile: "gemini-4-carbon",
    });
    assert.equal(carbonModels[0], "gemini-4-carbon");
    assert.equal(
      carbonModels.filter((m) => m === "gemini-4-carbon").length,
      1
    );

    const customEnv = resolveCandidateModels({
      requestedProfile: "gemini-4-neon",
      envModels: "gemini-4-hydrogen, gemini-4-neon, gemini-3.8-flash",
    });
    assert.deepEqual(customEnv, [
      "gemini-4-neon",
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
    ]);
  });

  it("identifies Gemini 4 capabilities and maps display names", () => {
    assert.equal(isGemini4Model("gemini-4-hydrogen"), true);
    assert.equal(isGemini4Model("gemini-4-carbon"), true);
    assert.equal(isGemini4Model("gemini-3.8-flash"), false);

    assert.equal(supportsThinkingLevel("gemini-4-neon"), true);
    assert.equal(supportsThinkingLevel("gemini-3.8-flash"), true);
    assert.equal(supportsThinkingLevel("gemini-2.5-flash"), false);

    assert.equal(getModelDisplayName("gemini-4-hydrogen"), "Gemini 4 Hydrogen");
    assert.equal(getModelDisplayName("gemini-4-argon"), "Gemini 4 Argon");
  });
});

describe("media-helpers & multimodal support", () => {
  it("normalizes codec parameters, aliases, and infers MIME from extensions", () => {
    assert.equal(
      normalizeMediaMimeType("audio/webm;codecs=opus", "clip.webm", "audio"),
      "audio/webm"
    );
    assert.equal(
      normalizeMediaMimeType("audio/x-m4a", "voice.m4a", "audio"),
      "audio/mp4"
    );
    assert.equal(
      normalizeMediaMimeType("audio/x-wav", "motor.wav", "audio"),
      "audio/wav"
    );
    assert.equal(
      normalizeMediaMimeType("video/x-m4v", "engine.m4v", "video"),
      "video/mp4"
    );
    assert.equal(
      normalizeMediaMimeType("application/octet-stream", "noise.webm", "audio"),
      "audio/webm"
    );
    assert.equal(
      normalizeMediaMimeType("", "smoke.mov", "video"),
      "video/quicktime"
    );
    assert.equal(
      normalizeMediaMimeType("image/jpg", "board.jpg", "image"),
      "image/jpeg"
    );
  });

  it("validates Gemini media MIME allowlists and file names", () => {
    assert.equal(isAllowedGeminiMediaMime("image/webp", "image"), true);
    assert.equal(isAllowedGeminiMediaMime("image/heic", "image"), true);
    assert.equal(
      isAllowedGeminiMediaMime("audio/webm;codecs=opus", "audio"),
      true
    );
    assert.equal(isAllowedGeminiMediaMime("audio/flac", "audio"), true);
    assert.equal(isAllowedGeminiMediaMime("video/quicktime", "video"), true);
    assert.equal(isAllowedGeminiMediaMime("video/mp4", "video"), true);
    assert.equal(isAllowedGeminiMediaMime("application/pdf", "pdf"), true);
    assert.equal(isAllowedGeminiMediaMime("video/mp4", "audio"), false);
    assert.equal(isAllowedGeminiMediaMime("application/zip", "video"), false);

    assert.equal(isValidGeminiFileName("files/abc123_XYZ-9"), true);
    assert.equal(isValidGeminiFileName("files/x"), false);
    assert.equal(isValidGeminiFileName("https://evil.example/files/abc"), false);
  });

  it("routes videos and large/overflow files to Gemini Files API while keeping text/small files inline", () => {
    assert.equal(
      shouldUseGeminiFileUpload({ kind: "text", size: 500_000 }, 0),
      false
    );
    assert.equal(
      shouldUseGeminiFileUpload({ kind: "video", size: 400_000 }, 0),
      true
    );
    assert.equal(
      shouldUseGeminiFileUpload(
        { kind: "audio", size: MAX_INLINE_SINGLE_BYTES + 1 },
        0
      ),
      true
    );
    assert.equal(
      shouldUseGeminiFileUpload({ kind: "audio", size: 300_000 }, 0),
      false
    );
    assert.equal(
      shouldUseGeminiFileUpload({ kind: "image", size: 900_000 }, 1_800_000),
      true
    );
  });

  it("formats media durations and summarizes attachment kinds in Thai", () => {
    assert.equal(formatMediaDuration(undefined), "");
    assert.equal(formatMediaDuration(0), "");
    assert.equal(formatMediaDuration(8), "0:08");
    assert.equal(formatMediaDuration(65), "1:05");

    assert.equal(summarizeAttachmentKinds(["image"]), "รูปภาพ");
    assert.equal(
      summarizeAttachmentKinds(["audio", "image"]),
      "รูปภาพ และเสียงอาการ"
    );
    assert.equal(
      summarizeAttachmentKinds(["video", "image", "audio", "image"]),
      "รูปภาพ, วิดีโอ และเสียงอาการ"
    );
  });

  it("detects image, video, and audio attachments correctly including audio/webm", () => {
    const makeFile = (name: string, type: string) =>
      ({ name, type, size: 1024 }) as File;

    assert.equal(
      detectAttachmentKind(makeFile("symptom.webm", "audio/webm;codecs=opus")),
      "audio"
    );
    assert.equal(detectAttachmentKind(makeFile("clip.mov", "")), "video");
    assert.equal(detectAttachmentKind(makeFile("clip.3gp", "")), "video");
    assert.equal(detectAttachmentKind(makeFile("voice.m4a", "")), "audio");
    assert.equal(detectAttachmentKind(makeFile("noise.flac", "")), "audio");
    assert.equal(detectAttachmentKind(makeFile("photo.heic", "")), "image");

    const userMsg = createUserMessage("", [
      {
        name: "panel.jpg",
        mimeType: "image/jpeg",
        size: 1000,
        kind: "image",
      },
      {
        name: "hum.webm",
        mimeType: "audio/webm",
        size: 2000,
        kind: "audio",
      },
    ]);
    assert.ok(userMsg.text.includes("รูปภาพ และเสียงอาการ"));
    assert.ok(userMsg.text.includes("2 ไฟล์"));
  });

  it("includes multimodal diagnostic guidance in prompt and demo response", () => {
    const prompt = buildSystemPrompt("beginner");
    assert.ok(prompt.includes("การวิเคราะห์สื่อมัลติมีเดีย"));
    assert.ok(prompt.includes("สิ่งที่พบจากภาพ/วิดีโอ/เสียง"));

    const demo = getDemoDiagnosticResponse("", ["video", "audio"]);
    assert.ok(
      demo.summaryTable.some((row) => row.label === "สื่อที่แนบมา")
    );
    assert.ok(demo.honestyNote?.includes("วิดีโอ และเสียงอาการ"));
  });
});

describe("partial JSON stream preview & security & garage 2.0", () => {
  it("extracts headline, risk, summaryTable, and stepTitles from partial JSON stream", () => {
    const partial = `{"headline":"เช็กอาการปั๊มน้ำตัดบ่อย","riskLevel":"caution","riskSummary":"สับเบรกเกอร์ลงก่อนทุกครั้ง","summaryTable":[{"label":"อุปกรณ์","value":"ปั๊มน้ำอัตโนมัติ"},{"label":"อาการ","value":"ตัดต่อถี่"}],"inspectionSteps":[{"stepNumber":1,"title":"เช็กจุดรั่วชักโครก"},{"stepNumber":2,"title":"เติมลมถังแรงดัน"`;

    const preview = extractPartialPreview(partial);
    assert.equal(preview.headline, "เช็กอาการปั๊มน้ำตัดบ่อย");
    assert.equal(preview.riskLevel, "caution");
    assert.equal(preview.riskSummary, "สับเบรกเกอร์ลงก่อนทุกครั้ง");
    assert.equal(preview.summaryTable?.length, 2);
    assert.deepEqual(preview.stepTitles, [
      "เช็กจุดรั่วชักโครก",
      "เติมลมถังแรงดัน",
    ]);
  });

  it("builds My Garage 2.0 asset history with resolved counts, cost sum, and deduplicated parts", () => {
    const cases: RepairCase[] = [
      {
        id: "c1",
        title: "รอบ 1 แอร์ไม่เย็น",
        category: "appliance",
        status: "resolved",
        assetId: "asset-ac-1",
        repairCostThb: 180,
        replacedPartsNote: "เปลี่ยนแคปรัน 35uF",
        updatedAt: 2000,
        messages: [
          {
            id: "m1",
            role: "assistant",
            text: "ok",
            timestamp: 2000,
            diagnostic: {
              headline: "เปลี่ยนแคปรัน",
              riskLevel: "caution",
              riskSummary: "สับเบรกเกอร์",
              summaryTable: [],
              inspectionSteps: [],
              toolsNeeded: [],
              recommendedParts: [
                {
                  name: "แคปรัน",
                  specOrCode: "35uF 450V",
                  howToVerify: "เทียบฉลาก",
                  estimatedPriceThb: "150 บาท",
                  searchKeyword: "แคปรัน 35uF",
                },
              ],
              wizardQuestions: [],
              closingPrompt: "",
            },
          },
        ],
      },
      {
        id: "c2",
        title: "รอบ 2 ล้างคอยล์",
        category: "appliance",
        status: "diagnosing",
        assetId: "asset-ac-1",
        repairCostThb: 320,
        updatedAt: 3000,
        messages: [],
      },
      {
        id: "c3",
        title: "เคสรถยนต์คนละชิ้น",
        category: "automotive",
        status: "resolved",
        assetId: "asset-car-1",
        repairCostThb: 999,
        updatedAt: 4000,
        messages: [],
      },
    ];

    const summary = buildAssetHistory("asset-ac-1", cases);
    assert.equal(summary.totalCases, 2);
    assert.equal(summary.resolvedCount, 1);
    assert.equal(summary.totalCostThb, 500);
    assert.equal(summary.cases[0]?.id, "c2");
    assert.equal(summary.partsHistory.length, 2);
  });

  it("matches expanded Thai tech notes without cross-category false positives", () => {
    const viosHits = findRelevantTechNotes(
      "Toyota Vios 1NZ เดินเบาสั่นหลังถอดแบตเตอรี่",
      { category: "automotive" }
    );
    assert.ok(viosHits.some((n) => n.id === "toyota-vios-yaris-1nz-3nr"));

    const pumpHits = findRelevantTechNotes(
      "ปั๊มน้ำในบ้านตัดต่อถี่เวลาปิดก๊อก",
      { category: "appliance" }
    );
    assert.ok(pumpHits.some((n) => n.id === "home-water-pump-pressure-switch"));

    const carPumpHits = findRelevantTechNotes(
      "ปั๊มติ๊กรถยนต์สตาร์ทไม่ติด",
      { category: "automotive" }
    );
    assert.equal(
      carPumpHits.some((n) => n.id === "home-water-pump-pressure-switch"),
      false
    );

    const fridgeHits = findRelevantTechNotes(
      "ตู้เย็น 2 ประตู ช่องฟรีซเย็นแต่ช่องล่างไม่เย็น",
      { category: "appliance" }
    );
    assert.ok(fridgeHits.some((n) => n.id === "refrigerator-no-frost-defrost"));
  });

  it("validates API origin and falls back cleanly in checkRateLimitAsync", async () => {
    const sameOriginReq = {
      headers: new Headers({
        host: "fixit.example",
        origin: "https://fixit.example",
      }),
      nextUrl: { host: "fixit.example" },
    };
    assert.equal(validateApiOrigin(sameOriginReq).ok, true);

    const crossOriginReq = {
      headers: new Headers({
        host: "fixit.example",
        origin: "https://evil.attacker.test",
      }),
      nextUrl: { host: "fixit.example" },
    };
    assert.equal(validateApiOrigin(crossOriginReq).ok, false);

    const rl = await checkRateLimitAsync("async-test-key-1", 2, 60_000);
    assert.equal(rl.allowed, true);
  });
});
