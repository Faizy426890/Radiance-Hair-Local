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

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(
  req: NextRequest
): Promise<NextResponse<AnalyzeResponse>> {
  try {
    console.log("🚀 /api/analyze called");

    // ── Parse request ──────────────────────────────────────────
    let body: AnalyzeRequest;

    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON body." },
        { status: 400 }
      );
    }

    const { answers } = body;

    if (!answers || typeof answers !== "object") {
      return NextResponse.json(
        { success: false, error: "Invalid request body." },
        { status: 400 }
      );
    }

    console.log("✅ Answers received:", answers);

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

    // ── Call Gemini ────────────────────────────────────────────
    let rawJson: string;

    try {
      console.log("🤖 Calling Gemini...");
      rawJson = await callGemini(systemPrompt, userPrompt);
      console.log("✅ Gemini raw response:", rawJson);
    } catch (err) {
      console.error("❌ Gemini call failed:", err);
      throw new Error("AI service failed");
    }

    // ── Parse & validate response ──────────────────────────────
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

    // ── Ensure required fields exist (CRITICAL FIX) ────────────
    result.recommendedProducts = result.recommendedProducts || [];
    result.safetyNotes = result.safetyNotes || [];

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
          !forbidden.some((f) => p.name.toLowerCase().includes(f.toLowerCase()))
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

    return NextResponse.json({ success: true, result });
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