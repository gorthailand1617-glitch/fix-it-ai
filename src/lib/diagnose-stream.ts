import { RiskLevel, SummaryItem } from "@/types/repair";

export interface PartialStreamPreview {
  headline?: string;
  riskLevel?: RiskLevel;
  riskSummary?: string;
  summaryTable?: SummaryItem[];
  stepTitles?: string[];
}

function decodeJsonStringLiteral(escapedInner: string): string | undefined {
  try {
    const decoded = JSON.parse(`"${escapedInner}"`);
    if (typeof decoded === "string" && decoded.trim()) {
      return decoded.trim();
    }
  } catch {
    // ignore incomplete escape sequences mid-stream
  }
  return undefined;
}

function extractBalancedArraySlice(rawText: string, keyName: string): string | null {
  const keyMatch = rawText.match(new RegExp(`"${keyName}"\\s*:\\s*\\[`));
  if (!keyMatch || keyMatch.index === undefined) return null;
  const arrayStart = rawText.indexOf("[", keyMatch.index);
  if (arrayStart === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = arrayStart; i < rawText.length; i++) {
    const ch = rawText[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "[") {
      depth += 1;
    } else if (ch === "]") {
      depth -= 1;
      if (depth === 0) {
        return rawText.slice(arrayStart, i + 1);
      }
    }
  }

  return rawText.slice(arrayStart);
}

function extractCompletedSummaryItems(rawText: string): SummaryItem[] | undefined {
  const slice = extractBalancedArraySlice(rawText, "summaryTable");
  if (!slice) return undefined;

  const items: SummaryItem[] = [];
  const objRegex =
    /\{\s*"label"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"value"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g;

  for (const match of slice.matchAll(objRegex)) {
    const label = decodeJsonStringLiteral(match[1]);
    const value = decodeJsonStringLiteral(match[2]);
    if (label && value) {
      items.push({ label, value });
    }
  }

  return items.length > 0 ? items.slice(0, 6) : undefined;
}

function extractCompletedStepTitles(rawText: string): string[] | undefined {
  const slice = extractBalancedArraySlice(rawText, "inspectionSteps");
  if (!slice) return undefined;

  const titles: string[] = [];
  const titleRegex = /"title"\s*:\s*"((?:[^"\\]|\\.)*)"/g;

  for (const match of slice.matchAll(titleRegex)) {
    const title = decodeJsonStringLiteral(match[1]);
    if (title) {
      titles.push(title);
    }
  }

  return titles.length > 0 ? titles.slice(0, 5) : undefined;
}

/**
 * Extracts completed top-level diagnostic fields from a partial JSON stream
 * so the client UI can render progressive preview details before the full JSON finishes.
 */
export function extractPartialPreview(rawText: string): PartialStreamPreview {
  const headlineMatch = rawText.match(/"headline"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  const headline = headlineMatch?.[1]
    ? decodeJsonStringLiteral(headlineMatch[1])
    : undefined;

  const riskMatch = rawText.match(/"riskLevel"\s*:\s*"(safe|caution|danger)"/);
  const riskLevel = riskMatch?.[1] ? (riskMatch[1] as RiskLevel) : undefined;

  const riskSummaryMatch = rawText.match(
    /"riskSummary"\s*:\s*"((?:[^"\\]|\\.)*)"/
  );
  const riskSummary = riskSummaryMatch?.[1]
    ? decodeJsonStringLiteral(riskSummaryMatch[1])
    : undefined;

  const summaryTable = extractCompletedSummaryItems(rawText);
  const stepTitles = extractCompletedStepTitles(rawText);

  return {
    ...(headline ? { headline } : {}),
    ...(riskLevel ? { riskLevel } : {}),
    ...(riskSummary ? { riskSummary } : {}),
    ...(summaryTable ? { summaryTable } : {}),
    ...(stepTitles ? { stepTitles } : {}),
  };
}

export function detectStreamStage(
  rawText: string
): { stage: string; message: string } | null {
  if (rawText.includes('"recommendedParts"')) {
    return {
      stage: "parts",
      message: "กำลังคัดเลือกเครื่องมือและสเปกอะไหล่...",
    };
  }
  if (rawText.includes('"inspectionSteps"')) {
    return {
      stage: "steps",
      message: "กำลังเรียบเรียงขั้นตอนตรวจเช็กทีละจุด...",
    };
  }
  if (rawText.includes('"mermaidChart"')) {
    return {
      stage: "diagram",
      message: "กำลังจัดทำแผนภาพลำดับการตรวจเช็ก...",
    };
  }
  if (rawText.includes('"summaryTable"')) {
    return {
      stage: "summary",
      message: "กำลังสรุปข้อมูลเคสและประเมินความปลอดภัย...",
    };
  }
  return null;
}
