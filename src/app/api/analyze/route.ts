import { NextRequest, NextResponse } from "next/server";
import {
  buildDecisionContext,
  buildSystemPrompt,
  buildUserPrompt,
} from "@/lib/decisionEngine";
import { callGemini } from "@/lib/gemini";
import type {
  AnalyzeRequest,
  AnalyzeResponse,
  AnalysisResult,
} from "@/types/quiz";
import type { HairIssue, HairSeverity } from "@/lib/hairIssues";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

// ============================================================
// Gemini Configuration
// ============================================================

const GEMINI_API_KEY =
  process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? "";
const MODEL = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

const MIN_IMAGES = 2;
const MAX_IMAGES = 6;

const ALLOWED_PROBLEMS = [
  "Frizziness",
  "Hair Fall",
  "Baldness",
  "Thinning",
  "Dandruff",
  "Dry Hair",
  "Split Ends",
  "Oily Scalp",
  "Weak Hair",
  "Brittle Hair",
  "Slow Hair Growth",
  "Hair Breakage",
  "Scalp Acne",
  "Scalp Bumps",
  "Loss of Shine",
  "Dull Hair",
  "Curly Hair Dryness",
  "Receding Hairline",
];

// ============================================================
// Utility Functions
// ============================================================

function clamp(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function clamp01(n: number) {
  return clamp(n, 0, 1);
}

// ============================================================
// Scalp Image Analysis
// ============================================================

interface InboundImage {
  dataUrl: string;
  label?: string;
  instruction?: string;
}

async function analyzeScalpImages(
  images: InboundImage[],
  questionnaire?: Record<string, string>
): Promise<{ success: true; issues: HairIssue[] } | { success: false; error: string; detail?: string }> {
  if (!GEMINI_API_KEY) {
    return {
      success: false,
      error: "GEMINI_API_KEY not configured on server",
    };
  }

  const rawImages = Array.isArray(images) ? images : [];
  console.log(
    `[analyzeScalpImages] received ${rawImages.length} image entries`,
    rawImages.map((i) => ({
      hasUrl: typeof i?.dataUrl === "string",
      prefixOk:
        typeof i?.dataUrl === "string" && i.dataUrl.startsWith("data:image/"),
      bytes: typeof i?.dataUrl === "string" ? i.dataUrl.length : 0,
      label: i?.label,
    }))
  );

  const inbound = rawImages.filter(
    (i): i is InboundImage =>
      !!i &&
      typeof i.dataUrl === "string" &&
      i.dataUrl.startsWith("data:image/")
  );

  if (inbound.length < MIN_IMAGES) {
    return {
      success: false,
      error: `Need at least ${MIN_IMAGES} scalp images, received ${inbound.length}.`,
    };
  }

  const usable = inbound.slice(0, MAX_IMAGES);
  const imageParts = usable
    .map((img) => {
      const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(img.dataUrl);
      if (!m) return null;
      return { inline_data: { mime_type: m[1], data: m[2] } };
    })
    .filter(
      (p): p is { inline_data: { mime_type: string; data: string } } => !!p
    );

  if (imageParts.length < MIN_IMAGES) {
    return {
      success: false,
      error: `Could not decode enough scalp images (got ${imageParts.length}, need ${MIN_IMAGES}).`,
    };
  }

  const indexedLabels = usable
    .map(
      (img, i) =>
        `Image ${i}: ${img.label ?? img.instruction ?? `view_${i}`}`
    )
    .join("\n");

  const systemInstruction = `
You are a clinical-grade AI specialised EXCLUSIVELY in hair and scalp dermatology.
You will receive several images of a single user's scalp captured at different angles.

ABSOLUTE RULES:
1. ANALYSE HAIR & SCALP ONLY. Do NOT analyse, describe, or comment on facial features, skin tone, identity, age, gender, or anything beyond hair/scalp condition.
2. If an image does not clearly show hair or scalp, ignore that image silently.
3. Choose ONLY the 4 to 5 MOST RELEVANT conditions actually visible. Never return all conditions. Skip conditions that are not clearly evidenced.
4. Personalise: different users get different result sets. Do not produce a generic list.
5. Provide a normalised highlight region for each issue, pointing to the area of the chosen image where the condition is most visible. Coordinates are normalised to image dimensions (0..1 from top-left).
6. Your ENTIRE response must be a single valid JSON object starting with { and ending with }. No prose, no markdown, no code fences, no explanation before or after the JSON.

Allowed condition names (use EXACT spelling, choose the closest match):
${ALLOWED_PROBLEMS.join(", ")}

Severity must be one of: "Mild", "Moderate", "Severe".
Confidence must be an integer 0–100.

Highlight region semantics:
- For "Receding Hairline": frontal/forehead hairline of the most front-facing image.
- For "Baldness" / "Thinning": the visibly sparsest area (commonly crown).
- For "Dandruff" / "Scalp Acne": the flaky / bumpy patch.
- For "Hair Breakage" / "Split Ends": damaged mid-length / tip region.
- For other conditions: the area where the visual signal is strongest.

Return at most 5 issues, sorted by confidence descending.
`.trim();

  const userPrompt = `
Available images:
${indexedLabels}

${questionnaire ? `User questionnaire:\n${JSON.stringify(questionnaire)}` : ""}

Return ONLY this JSON shape:
{
  "issues": [
    {
      "problem": "Receding Hairline",
      "severity": "Moderate",
      "confidence": 92,
      "explanation": "Visible thinning along the frontal hairline.",
      "affectedImage": 0,
      "highlightRegion": { "x": 0.5, "y": 0.18, "radius": 0.22 },
      "recommendation": "Improve scalp nutrition and avoid excessive heat styling."
    }
  ]
}

Constraints:
- "affectedImage" must be an integer between 0 and ${imageParts.length - 1}.
- "highlightRegion.x" and "highlightRegion.y" are NORMALISED (0..1).
- "highlightRegion.radius" is normalised to image width (0.05..0.45).
- Return between 4 and 5 issues unless fewer are clearly evident.
`.trim();

  const requestBody = {
    contents: [
      { role: "user", parts: [{ text: userPrompt }, ...imageParts] },
    ],
    systemInstruction: {
      role: "system",
      parts: [{ text: systemInstruction }],
    },
    generationConfig: {
      // NOTE: responseMimeType removed — it conflicts with vision+complex prompts
      // in gemini-2.5-flash, causing empty/null candidates. We parse JSON from text instead.
      temperature: 0.3,
      topP: 0.9,
      maxOutputTokens: 1000000,
    },
    safetySettings: [
      { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
      { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
      { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
      { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
    ],
  };

  let geminiResp: Response;
  try {
    geminiResp = await fetch(`${ENDPOINT}?key=${GEMINI_API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
    });
  } catch (err) {
    return {
      success: false,
      error: "Failed to reach Gemini for image analysis",
      detail: err instanceof Error ? err.message : String(err),
    };
  }

  if (!geminiResp.ok) {
    const detail = await geminiResp.text().catch(() => "");
    return { success: false, error: "Gemini error", detail };
  }

  let data: unknown;
  try {
    data = await geminiResp.json();
  } catch {
    return {
      success: false,
      error: "Invalid JSON from Gemini",
    };
  }

  const candidates =
    (
      data as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
          finishReason?: string;
        }>;
      }
    ).candidates ?? [];

  console.log(
    `[analyzeScalpImages] Gemini candidates: ${candidates.length},`,
    `finishReason: ${candidates[0]?.finishReason ?? "none"},`,
    `parts: ${candidates[0]?.content?.parts?.length ?? 0}`
  );

  const text =
    candidates[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";

  console.log(
    `[analyzeScalpImages] raw Gemini text (first 600 chars):`,
    text.slice(0, 600)
  );

  // Strip markdown fences Gemini sometimes adds even with responseMimeType=json
  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: unknown = null;

  // 1) Try direct parse
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // 2) Extract first { ... } block
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try { parsed = JSON.parse(objMatch[0]); } catch { /* continue */ }
    }
    // 3) Extract first [ ... ] array (Gemini sometimes returns a bare array)
    if (!parsed) {
      const arrMatch = cleaned.match(/\[[\s\S]*\]/);
      if (arrMatch) {
        try { parsed = JSON.parse(arrMatch[0]); } catch { /* continue */ }
      }
    }
  }

  console.log(
    `[analyzeScalpImages] parsed type: ${typeof parsed},`,
    `isArray: ${Array.isArray(parsed)}`
  );

  // Support both { issues: [...] } and a bare array
  const rawIssues: unknown[] | null =
    (parsed as { issues?: unknown[] } | null)?.issues ??
    (Array.isArray(parsed) ? (parsed as unknown[]) : null);

  if (!rawIssues || !Array.isArray(rawIssues) || rawIssues.length === 0) {
    console.error(
      `[analyzeScalpImages] Failed to extract issues. Full cleaned text:`,
      cleaned.slice(0, 1000)
    );
    return {
      success: false,
      error: "Could not parse issues from Gemini response",
      detail: cleaned.slice(0, 500),
    };
  }

  const maxIdx = imageParts.length - 1;
  const SEVERITIES = ["Mild", "Moderate", "Severe"] as const;
  type Severity = (typeof SEVERITIES)[number];

  const issues = rawIssues
    .map((it) => {
      const o = it as Record<string, unknown>;
      const region = (o.highlightRegion ?? {}) as Record<string, unknown>;
      const sevRaw = String(o.severity ?? "Moderate");
      const sev: Severity = (SEVERITIES as readonly string[]).includes(sevRaw)
        ? (sevRaw as Severity)
        : "Moderate";
      return {
        problem: String(o.problem ?? "").trim(),
        severity: sev,
        confidence: Math.round(clamp(Number(o.confidence) || 0, 0, 100)),
        explanation: String(o.explanation ?? "").trim(),
        affectedImage: clamp(Math.round(Number(o.affectedImage) || 0), 0, maxIdx),
        highlightRegion: {
          x: clamp01(Number(region.x) || 0.5),
          y: clamp01(Number(region.y) || 0.5),
          radius: clamp(Number(region.radius) || 0.18, 0.05, 0.45),
        },
        recommendation: String(o.recommendation ?? "").trim(),
      };
    })
    .filter((it) => it.problem.length > 0)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 5);

  return { success: true, issues };
}

// ============================================================
// Main POST Handler — Unified Analysis
// ============================================================

export async function POST(
  req: NextRequest
): Promise<NextResponse<AnalyzeResponse>> {
  try {
    console.log("🚀 /api/analyze called (unified endpoint)");

    // ── Parse request ──────────────────────────────────────────
    let body: AnalyzeRequest & { images?: InboundImage[] };

    try {
      body = await req.json();
    } catch (err) {
      console.error("[/api/analyze] body parse failed:", err instanceof Error ? err.message : err);
      return NextResponse.json(
        { success: false, error: "Invalid JSON body (request likely too large)" },
        { status: 400 }
      );
    }

    const { answers, images } = body;

    if (!answers || typeof answers !== "object") {
      return NextResponse.json(
        { success: false, error: "Invalid request body: answers required" },
        { status: 400 }
      );
    }

    console.log("✅ Answers received:", answers);
    console.log(`✅ Images received: ${images?.length ?? 0}`);

    // ── Build decision context ─────────────────────────────────
    let ctx;
    try {
      ctx = buildDecisionContext(answers);
      console.log("✅ Context built:", ctx);
    } catch (err) {
      console.error("❌ Context build failed:", err);
      throw new Error("Failed to build decision context");
    }

    const systemPrompt = buildSystemPrompt(ctx);
    const userPrompt = buildUserPrompt(ctx);

    // ── Call Gemini for treatment recommendations ──────────────
    let rawJson: string;

    try {
      console.log("🤖 Calling Gemini for treatment recommendations...");
      rawJson = await callGemini(systemPrompt, userPrompt);
      console.log("✅ Gemini raw response:", rawJson);
    } catch (err) {
      console.error("❌ Gemini call failed:", err);
      throw new Error("AI service failed");
    }

    // ── Parse & validate treatment response ────────────────────
    let result: AnalysisResult;

    try {
      const cleaned = rawJson
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

      result = JSON.parse(cleaned) as AnalysisResult;
    } catch (err) {
      console.error("❌ Failed to parse Gemini JSON:", rawJson);
      return NextResponse.json(
        {
          success: false,
          error: "AI returned an unparseable response. Please try again.",
        },
        { status: 502 }
      );
    }

    // ── Ensure required fields exist ───────────────────────────
    result.recommendedProducts = result.recommendedProducts || [];
    result.safetyNotes = result.safetyNotes || [];

    // ── Analyze scalp images if provided ───────────────────────
    let scalpIssues: HairIssue[] = [];

    if (images && Array.isArray(images) && images.length >= MIN_IMAGES) {
      console.log("🖼️  Analyzing scalp images...",images);
      
      // Build questionnaire from answers for context
      const questionnaire = {
        name: ctx.name,
        gender: ctx.gender,
        age: ctx.age,
        stage: String(ctx.stage),
        dandruff: ctx.dandruff,
        scalp: ctx.scalp,
      };

      const imageAnalysis = await analyzeScalpImages(images, questionnaire);

      if (imageAnalysis.success) {
        scalpIssues = imageAnalysis.issues;
        console.log(`✅ Detected ${scalpIssues.length} scalp issues`);
      } else {
        console.warn("⚠️  Scalp image analysis failed:", imageAnalysis.error);
        // Don't fail the entire request - just log the warning
        // User still gets treatment recommendations
      }
    } else {
      console.log("ℹ️  No images provided or insufficient images for analysis");
    }

    // ── Safety override: enforce doctor escalation ─────────────
    if (ctx?.needsDoctorEscalation) {
      result.doctorConsultation = true;

      if (!result.doctorReason && ctx?.doctorEscalationReason) {
        result.doctorReason = ctx.doctorEscalationReason;
      }
    }

    // ── Safety override: block high-concentration for BP ───────
    if (ctx?.hasHeartBP) {
      const forbidden = [
        "Xtra Hair Pro",
        "Xtra Hair Pro Marshal",
        "Xtra Hair DS",
      ];

      result.recommendedProducts = result.recommendedProducts.filter(
        (p) =>
          p?.name &&
          !forbidden.some((f) =>
            p.name.toLowerCase().includes(f.toLowerCase())
          )
      );

      if (
        !result.safetyNotes.some((n) =>
          n.toLowerCase().includes("blood pressure")
        )
      ) {
        result.safetyNotes.unshift(
          "⚠️ Due to cardiovascular concerns, only 5% Minoxidil (Xtra Hair) is recommended. Higher concentrations are contraindicated."
        );
      }
    }

    console.log("✅ Final result ready");

    // ── Return unified response ────────────────────────────────
    return NextResponse.json({
      success: true,
      result,
      scalpIssues: scalpIssues.length > 0 ? scalpIssues : undefined,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Unknown error occurred.";

    console.error("🔥 [/api/analyze] ERROR:", message);

    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}