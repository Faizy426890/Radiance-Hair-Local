import { NextRequest, NextResponse } from "next/server";
import { buildDecisionContext, buildSystemPrompt, buildUserPrompt } from "@/lib/decisionEngine";
import { callGemini } from "@/lib/gemini";
import type { AnalyzeRequest, AnalyzeResponse, AnalysisResult } from "@/types/quiz";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: NextRequest): Promise<NextResponse<AnalyzeResponse>> {
  try {
    // ── Parse request ──────────────────────────────────────────
    const body: AnalyzeRequest = await req.json();
    const { answers } = body;

    if (!answers || typeof answers !== "object") {
      return NextResponse.json(
        { success: false, error: "Invalid request body." },
        { status: 400 }
      );
    }

    // ── Build decision context ─────────────────────────────────
    const ctx = buildDecisionContext(answers);
    const systemPrompt = buildSystemPrompt(ctx);
    const userPrompt   = buildUserPrompt(ctx);

    // ── Call Gemini ────────────────────────────────────────────
    const rawJson = await callGemini(systemPrompt, userPrompt);

    // ── Parse & validate response ──────────────────────────────
    let result: AnalysisResult;
    try {
      // Strip any accidental markdown fences
      const cleaned = rawJson
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();

      result = JSON.parse(cleaned) as AnalysisResult;
    } catch {
      console.error("Failed to parse Gemini JSON:", rawJson);
      return NextResponse.json(
        { success: false, error: "AI returned an unparseable response. Please try again." },
        { status: 502 }
      );
    }

    // ── Safety override: enforce doctor escalation ─────────────
    // Even if Gemini misses it, we hard-enforce our rules
    if (ctx.needsDoctorEscalation) {
      result.doctorConsultation = true;
      if (!result.doctorReason && ctx.doctorEscalationReason) {
        result.doctorReason = ctx.doctorEscalationReason;
      }
    }

    // ── Safety override: block high-concentration for BP ───────
    if (ctx.hasHeartBP) {
      const forbidden = ["Xtra Hair Pro", "Xtra Hair Pro Marshal", "Xtra Hair DS"];
      result.recommendedProducts = result.recommendedProducts.filter(
        (p) => !forbidden.some((f) => p.name.includes(f))
      );
      if (!result.safetyNotes.some((n) => n.toLowerCase().includes("blood pressure"))) {
        result.safetyNotes.unshift(
          "⚠️ Due to cardiovascular concerns, only 5% Minoxidil (Xtra Hair) is recommended. Higher concentrations are contraindicated."
        );
      }
    }

    return NextResponse.json({ success: true, result });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error occurred.";
    console.error("[/api/analyze]", message);
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
