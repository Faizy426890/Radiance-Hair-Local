export type StepType = "text2" | "single" | "stages" | "multi";

export interface StageOption {
  n: number;
  label: string;
  img: string;
}

export interface SelectOption {
  label: string;
  tag?: string;
  disabled?: boolean;
}

export interface QuizStep {
  id: string;
  title: string;
  sub?: string;
  type: StepType;
  options?: (string | SelectOption)[];
  fields?: string[];
  keys?: string[];
  key?: string;
  autoAdvance?: boolean;
}

export type Answers = Record<string, string | string[] | number | undefined>;

// ─── API Types ────────────────────────────────────────────────

export interface RecommendedProduct {
  name: string;
  type: "treatment" | "scalp";
  keyIngredients: string[];
  reason: string;
  priority: "primary" | "secondary" | "optional";
}

export interface UsageInstruction {
  product: string;
  howToUse: string;
  frequency: string;
  timing: string;
}

export interface AnalysisResult {
  patientName: string;
  hairScore: number;
  hairStage: number;
  stageName: string;
  conditionSummary: string;
  riskFactors: string[];
  recommendedProducts: RecommendedProduct[];
  whyThisPlan: string;
  usageInstructions: UsageInstruction[];
  followUpTimeline: string;
  doctorConsultation: boolean;
  doctorReason?: string;
  safetyNotes: string[];
  prognosis: string;
}

export interface AnalyzeRequest {
  answers: Answers;
}

export interface AnalyzeResponse {
  success: boolean;
  result?: AnalysisResult;
  error?: string;
}
