// ============================================================
// Hair issue types — shared between Gemini API route and UI
// ============================================================

export type HairSeverity = "Mild" | "Moderate" | "Severe";

export interface HairHighlightRegion {
  /** Normalised 0–1 (left → right) */
  x: number;
  /** Normalised 0–1 (top → bottom) */
  y: number;
  /** Normalised radius relative to image width (0.05–0.45) */
  radius: number;
}

export interface HairIssue {
  problem: string;
  severity: HairSeverity;
  /** 0–100 */
  confidence: number;
  explanation: string;
  /** 0-based index into the image array sent to Gemini */
  affectedImage: number;
  highlightRegion: HairHighlightRegion;
  recommendation: string;
}

export interface HairAnalysisResponse {
  success: boolean;
  count?: number;
  model?: string;
  issues?: HairIssue[];
  error?: string;
  detail?: string;
  raw?: string;
}

export interface AnalyzedImage {
  dataUrl: string;
  label: string;
  instruction: string;
}

export const SEVERITY_TINT: Record<HairSeverity, { bg: string; fg: string; ring: string }> = {
  Mild:     { bg: "rgba(52,199,89,0.12)", fg: "#1f8a3a", ring: "rgba(52,199,89,0.45)" },
  Moderate: { bg: "rgba(255,149,0,0.12)", fg: "#b85c00", ring: "rgba(255,149,0,0.45)" },
  Severe:   { bg: "rgba(255,59,48,0.12)", fg: "#b3261e", ring: "rgba(255,59,48,0.55)" },
};

export const PROBLEM_ICON: Record<string, string> = {
  "Receding Hairline": "👤",
  "Hair Fall": "💧",
  "Baldness": "🪞",
  "Thinning": "🪮",
  "Dandruff": "❄️",
  "Dry Hair": "🌵",
  "Split Ends": "✂️",
  "Oily Scalp": "🛢️",
  "Weak Hair": "🪶",
  "Brittle Hair": "🪶",
  "Slow Hair Growth": "⏳",
  "Hair Breakage": "⚡",
  "Scalp Acne": "🔴",
  "Scalp Bumps": "🔴",
  "Loss of Shine": "🌫️",
  "Dull Hair": "🌫️",
  "Curly Hair Dryness": "🌀",
  "Frizziness": "🌬️",
};

export function iconFor(problem: string): string {
  return PROBLEM_ICON[problem] ?? "🔬";
}

// ============================================================
// Image preparation — downscale + recompress before sending
// to /api/analyze so the JSON body stays under Next.js limits.
// ============================================================

/** Min / max images we ever send to Gemini. */
export const MIN_ANALYZE_IMAGES = 3;
export const MAX_ANALYZE_IMAGES = 6;
/** Long edge in pixels for the resized image. ~768px is plenty for vision. */
export const ANALYZE_LONG_EDGE = 768;
/** JPEG quality for the resized image. */
export const ANALYZE_JPEG_QUALITY = 0.78;

async function loadDataUrl(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/**
 * Downscale a single data-URL image to ANALYZE_LONG_EDGE on its long side and
 * re-encode at ANALYZE_JPEG_QUALITY. Returns the original on failure.
 */
export async function shrinkDataUrl(dataUrl: string): Promise<string> {
  if (typeof window === "undefined") return dataUrl;
  if (!dataUrl.startsWith("data:image/")) return dataUrl;

  const img = await loadDataUrl(dataUrl);
  if (!img) return dataUrl;

  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h) return dataUrl;

  const longEdge = Math.max(w, h);
  const scale = longEdge > ANALYZE_LONG_EDGE ? ANALYZE_LONG_EDGE / longEdge : 1;
  const dw = Math.round(w * scale);
  const dh = Math.round(h * scale);

  try {
    const canvas = document.createElement("canvas");
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext("2d");
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, dw, dh);
    return canvas.toDataURL("image/jpeg", ANALYZE_JPEG_QUALITY);
  } catch {
    return dataUrl;
  }
}

/**
 * Prepare an image set for the analyze API:
 *  1. Filter to entries with valid `data:image/...` URLs.
 *  2. Downscale + recompress each one.
 *  3. Cap at MAX_ANALYZE_IMAGES (keeps the first N — usually best frames).
 */
export async function prepareImagesForAnalysis(
  images: AnalyzedImage[]
): Promise<AnalyzedImage[]> {
  const valid = images.filter(
    (i) =>
      !!i &&
      typeof i.dataUrl === "string" &&
      i.dataUrl.startsWith("data:image/")
  );
  const capped = valid.slice(0, MAX_ANALYZE_IMAGES);
  const shrunk = await Promise.all(
    capped.map(async (img) => ({
      dataUrl: await shrinkDataUrl(img.dataUrl),
      label: img.label,
      instruction: img.instruction,
    }))
  );
  return shrunk.filter((img) => img.dataUrl.startsWith("data:image/"));
}