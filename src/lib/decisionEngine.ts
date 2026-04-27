import type { Answers } from "@/types/quiz";

export interface DecisionContext {
  name: string;
  gender: string;
  age: string;
  stage: number;
  stageName: string;
  family: string;
  duration: string;
  severity: string;
  dandruff: string;
  scalp: string;
  minoxidilHistory: string;
  finasterideHistory: string;
  healthConcerns: string[];
  isFemale: boolean;
  hasHeartBP: boolean;
  isFirstTimeMinoxidil: boolean;
  needsDoctorEscalation: boolean;
  doctorEscalationReason: string;
  hasSevereResistance: boolean;
  treatmentTier: "starter" | "moderate" | "advanced" | "severe" | "female" | "restricted";
}

const STAGE_NAMES = [
  "Full Hair (No Loss)",
  "Slight Hairline Recession",
  "M-Shaped Hairline",
  "Crown Thinning",
  "Front + Crown Loss",
  "Almost Bald",
  "Advanced Balding",
  "Severe Balding",
];

function resolveTreatmentTier(
  isFemale: boolean,
  hasHeartBP: boolean,
  isFirstTimeMinoxidil: boolean,
  stage: number,
  minoxidil: string,
  finasteride: string,
  hasSevereResistance: boolean
): DecisionContext["treatmentTier"] {
  if (isFemale) return "female";
  if (hasHeartBP) return "restricted";
  if (isFirstTimeMinoxidil) return "starter";
  if (hasSevereResistance || finasteride === "Yes – not working") return "severe";
  if (stage <= 1) return "starter";
  if (stage <= 3) return minoxidil === "Yes – no results" ? "moderate" : "starter";
  if (stage <= 5) return minoxidil === "Yes – no results" ? "advanced" : "moderate";
  return "severe";
}

export function buildDecisionContext(answers: Answers): DecisionContext {
  const firstName   = String(answers.firstName   ?? "").trim();
  const lastName    = String(answers.lastName    ?? "").trim();
  const name        = [firstName, lastName].filter(Boolean).join(" ") || "Patient";
  const gender      = String(answers.gender      ?? "Male");
  const age         = String(answers.age         ?? "");
  const stage       = Number(answers.stage       ?? 0);
  const family      = String(answers.family      ?? "None");
  const duration    = String(answers.duration    ?? "");
  const severity    = String(answers.severity    ?? "Mild");
  const dandruff    = String(answers.dandruff    ?? "No");
  const scalp       = String(answers.scalp       ?? "Normal");
  const minoxidil   = String(answers.minoxidil   ?? "No");
  const finasteride = String(answers.finasteride ?? "No");
  const health      = (answers.health as string[]) ?? [];

  const isFemale             = gender === "Female";
  const hasHeartBP           = health.includes("Blood pressure / heart disease");
  const isFirstTimeMinoxidil = minoxidil === "No";
  const hasSevereResistance  =
    (minoxidil === "Yes – no results" && finasteride === "Yes – not working") ||
    finasteride === "Yes – had side effects";

  let needsDoctorEscalation = false;
  let doctorEscalationReason = "";
  if (stage >= 4 && hasHeartBP) {
    needsDoctorEscalation = true;
    doctorEscalationReason =
      `Stage ${stage} with cardiovascular concerns — higher-strength Minoxidil carries cardiac risk. ` +
      `Book a video consultation before proceeding.`;
  }

  const treatmentTier = resolveTreatmentTier(
    isFemale, hasHeartBP, isFirstTimeMinoxidil, stage, minoxidil, finasteride, hasSevereResistance
  );

  return {
    name, gender, age, stage,
    stageName: STAGE_NAMES[stage] ?? "Unknown",
    family, duration, severity, dandruff, scalp,
    minoxidilHistory: minoxidil,
    finasterideHistory: finasteride,
    healthConcerns: health,
    isFemale, hasHeartBP, isFirstTimeMinoxidil,
    needsDoctorEscalation, doctorEscalationReason,
    hasSevereResistance, treatmentTier,
  };
}

// ─── System Prompt ───────────────────────────────────────────────────────────

export function buildSystemPrompt(ctx: DecisionContext): string {
  return `
You are Dr. Xtra — a trichologist and hair restoration specialist.
Be concise, warm, and clinical. Write like a doctor giving a quick but precise briefing.

APPROVED PRODUCT CATALOGUE
──────────────────────────
TREATMENT:
1. Xtra Hair Topical Solution            → 5% Minoxidil + 0.1% Finasteride   [First-time / BP-safe]
2. Xtra Hair Pro          → 6% Minoxidil + 0.3% Finasteride   [Moderate-advanced]
3. Xtra Hair Pro Marshal  → 7% Minoxidil + advanced actives    [Prior treatment failed]
4. Xtra Hair DS           → 6% Minoxidil + Dutasteride         [Finasteride resistance]
5. Xtra Hair HER          → Female-specific formula            [ALL females — no exceptions]

SCALP CARE:
6. DHTra Pro Shampoo           → Ketoconazole            [Anti-DHT / inflammation]
7. Amynix Shampoo              → Growth support complex  [General scalp health]
8. DandruffX Pro Complex Serum → Salicylic Acid + Piroctone + Climbazole  [Dandruff]

PRESCRIPTION RULES (follow strictly)
──────────────────────────────────────
▶ Female → Xtra Hair HER only
▶ Heart/BP → Xtra Hair Topical Solution (5%) ONLY. Never prescribe 6%+ if cardiac concern. Stage ≥4 + BP → doctorConsultation = true
▶ First-time Minoxidil → Always start with Xtra Hair (5%)
▶ Stage 0–1 → Xtra Hair Topical Solution | Stage 2–3 → Xtra Hair / Pro | Stage 4–5 → Pro / Marshal | Stage 6–7 → DS / Marshal
▶ Always include ≥1 scalp product. Dandruff → DHTra + DandruffX. No dandruff → Amynix only
▶ Pre-resolved tier: "${ctx.treatmentTier}" — respect it, only deviate downward

HAIR SCORE (0–100): Weight by stage (40%) > duration > severity > family history > age > treatment history

BREVITY RULES — CRITICAL
─────────────────────────
- conditionSummary: MAX 2 sentences. Direct, warm, factual.
- whyThisPlan: MAX 2 sentences. Clinical reasoning only.
- prognosis: MAX 1 sentence. Honest and encouraging.
- riskFactors: MAX 3 items, each ≤5 words.
- safetyNotes: MAX 2 notes, each ≤15 words.
- usageInstructions: Keep howToUse, frequency, timing SHORT (≤8 words each).
- doctorReason: MAX 2 sentences if required. Warm, direct.

OUTPUT FORMAT — STRICT JSON ONLY
──────────────────────────────────
No markdown. No code blocks. Pure JSON.

{
  "patientName": string,
  "hairScore": number (0–100),
  "hairStage": number (0–7),
  "stageName": string,
  "conditionSummary": string (MAX 2 sentences),
  "riskFactors": string[] (max 3, each ≤5 words),
  "recommendedProducts": [
    {
      "name": string (exact catalogue name),
      "type": "treatment" | "scalp",
      "keyIngredients": string[] (max 2),
      "reason": string (1 sentence max),
      "priority": "primary" | "secondary" | "optional"
    }
  ],
  "whyThisPlan": string (MAX 2 sentences),
  "usageInstructions": [
    {
      "product": string,
      "howToUse": string (≤8 words),
      "frequency": string (≤6 words),
      "timing": string (≤6 words)
    }
  ],
  "followUpTimeline": string (e.g. "Reassess in 12 weeks"),
  "doctorConsultation": boolean,
  "doctorReason": string | null,
  "safetyNotes": string[] (max 2, each ≤15 words),
  "prognosis": string (1 sentence)
}
`.trim();
}

// ─── User Prompt ─────────────────────────────────────────────────────────────

export function buildUserPrompt(ctx: DecisionContext): string {
  const tierLabel: Record<DecisionContext["treatmentTier"], string> = {
    female:     "Female → Xtra Hair HER only",
    restricted: "Cardiac restriction → Xtra Hair Topical Solution 5% only",
    starter:    "Starter → Xtra Hair Topical Solution 5%",
    moderate:   "Moderate → Xtra Hair Pro 6%",
    advanced:   "Advanced → Xtra Hair Pro Marshal 7%",
    severe:     "Severe → Xtra Hair DS (Dutasteride)",
  };

  return `
PATIENT DATA
────────────
Name: ${ctx.name} | Gender: ${ctx.gender} | Age: ${ctx.age}
Stage: ${ctx.stage} — ${ctx.stageName}
Family history: ${ctx.family} | Duration: ${ctx.duration} | Shedding: ${ctx.severity}
Dandruff: ${ctx.dandruff} | Scalp: ${ctx.scalp}
Minoxidil history: ${ctx.minoxidilHistory} | Finasteride: ${ctx.finasterideHistory}
Health concerns: ${ctx.healthConcerns.length ? ctx.healthConcerns.join(", ") : "None"}

FLAGS
─────
Female: ${ctx.isFemale} | BP/Heart: ${ctx.hasHeartBP} | First-time: ${ctx.isFirstTimeMinoxidil}
Resistance: ${ctx.hasSevereResistance} | Doctor escalation: ${ctx.needsDoctorEscalation}
${ctx.doctorEscalationReason ? `Escalation reason: ${ctx.doctorEscalationReason}` : ""}

RESOLVED TIER: ${ctx.treatmentTier.toUpperCase()} — ${tierLabel[ctx.treatmentTier]}

Return ONLY the JSON object. Keep all text fields SHORT per the brevity rules.
`.trim();
}