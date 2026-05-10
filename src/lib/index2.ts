import type { ScanInstruction, ScanStep } from "@/lib";

// ============================================================
// Scan Configuration — 1 scalp angle × 10s
// ============================================================

export const SCAN_TOTAL_SECONDS = 10;
export const FRAME_CAPTURE_INTERVAL_MS = 350;
export const FRAME_SAMPLE_THROTTLE_MS  = 100;
export const MAX_STORED_FRAMES = 30;
export const MAX_UPLOAD_RETRIES = 3;
export const UPLOAD_TIMEOUT_MS = 15_000;
export const CHUNK_SIZE_BYTES = 256 * 1024;

// ============================================================
// Camera Constraints
// ============================================================

export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: {
    facingMode: "user",
    width:  { ideal: 1280, min: 640 },
    height: { ideal: 720,  min: 480 },
    frameRate: { ideal: 30, min: 15 },
    aspectRatio: { ideal: 16 / 9 },
  },
  audio: false,
};

export const CAMERA_FALLBACK_CONSTRAINTS: MediaStreamConstraints = {
  video: {
    facingMode: "user",
    width:  { ideal: 640 },
    height: { ideal: 480 },
  },
  audio: false,
};

// ============================================================
// Brightness Thresholds
// ============================================================

export const BRIGHTNESS_TOO_DARK    = 30;
export const BRIGHTNESS_OVEREXPOSED = 240;

// ============================================================
// Scalp Detection Thresholds — ULTRA-STRICT: ONLY REAL SCALP/HAIR PASSES
// ============================================================

/** Minimum confidence (0-1) before validation passes — RAISED to 0.70 */
export const SCALP_CONFIDENCE_THRESHOLD = 0.70;

/** Confidence below which analysis pauses IMMEDIATELY — RAISED to 0.60 */
export const SCALP_PAUSE_THRESHOLD      = 0.60;

/** Minimum hair-region coverage inside the guide circle — RAISED to 0.50 */
export const SCALP_MIN_COVERAGE         = 0.50;

/** Minimum texture score — RAISED to 0.25 (empty backgrounds have ~0.05-0.10) */
export const SCALP_MIN_TEXTURE          = 0.25;

/** Maximum face-confidence allowed before rejecting frame — LOWERED to 0.30 */
export const FACE_REJECTION_THRESHOLD   = 0.30;

/** Max normalized offset of scalp center from guide center — TIGHTENED */
export const SCALP_CENTER_TOLERANCE     = 0.25;

/** Scalp area ratio bounds (relative to guide circle area) — TIGHTENED */
export const SCALP_AREA_MIN_RATIO       = 0.40;
export const SCALP_AREA_MAX_RATIO       = 0.95;

// ============================================================
// Focus Threshold — RAISED for sharper requirement
// ============================================================

export const FOCUS_SHARPNESS_THRESHOLD = 10;

// ============================================================
// Motion Stability — TIGHTENED
// ============================================================

export const MOTION_STABILITY_THRESHOLD = 25;

// ============================================================
// Scalp Scan Steps — Crown only × 10s
// ============================================================

export const DEFAULT_SCAN_STEPS: ScanStep[] = [
  {
    instruction: "scalp_top",
    label:       "Crown",
    completed:   false,
    timeRequired: 10000,
    startedAt:   null,
    capturedImage: null,
  },
];

// ============================================================
// Instruction Display Labels
// ============================================================

export const INSTRUCTION_LABELS: Record<ScanInstruction, string> = {
  scalp_top:    "Show the crown of your head",
  scalp_front:  "Tilt forward — show your hairline",
  scalp_left:   "Slightly tilt right — show left scalp",
  scalp_right:  "Slightly tilt left — show right scalp",
};

export const INSTRUCTION_HINT: Record<ScanInstruction, string> = {
  scalp_top:    "Hold camera above your head, pointing straight down",
  scalp_front:  "Lower forehead toward camera, expose hairline",
  scalp_left:   "Gently tilt your head to the right — just a slight lean",
  scalp_right:  "Gently tilt your head to the left — just a slight lean",
};

export const INSTRUCTION_SHORT: Record<ScanInstruction, string> = {
  scalp_top:    "Crown",
  scalp_front:  "Front",
  scalp_left:   "Left",
  scalp_right:  "Right",
};

// ============================================================
// MediaPipe CDN
// ============================================================

export const MEDIAPIPE_BASE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe";

// ============================================================
// Rate Limiting
// ============================================================

export const RATE_LIMIT_UPLOAD_RPM  = 120;
export const RATE_LIMIT_SESSION_RPM = 10;
export const SESSION_TTL_MS         = 30 * 60 * 1000;