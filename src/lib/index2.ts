import type { ScanInstruction, ScanStep } from "@/lib";

// ============================================================
// Scan Configuration — 3 scalp angles × 5s each = 15s
// ============================================================

export const SCAN_TOTAL_SECONDS = 15;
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

export const BRIGHTNESS_TOO_DARK    = 30;   // relaxed from 45
export const BRIGHTNESS_OVEREXPOSED = 240;  // relaxed from 225

// ============================================================
// Scalp Detection Thresholds — RELAXED for usability
// ============================================================

/** Minimum confidence (0-1) before validation passes */
export const SCALP_CONFIDENCE_THRESHOLD = 0.45;  // relaxed from 0.62
/** Confidence below which analysis pauses immediately */
export const SCALP_PAUSE_THRESHOLD      = 0.25;  // relaxed from 0.45
/** Minimum hair-region coverage inside the guide circle */
export const SCALP_MIN_COVERAGE         = 0.30;  // relaxed from 0.55
/** Minimum texture score for hair-like content */
export const SCALP_MIN_TEXTURE          = 0.12;  // relaxed from 0.18
/** Maximum face-confidence allowed (above this = face visible, fail) */
export const FACE_REJECTION_THRESHOLD   = 0.55;  // relaxed from 0.35
/** Max normalized offset of scalp center from guide center */
export const SCALP_CENTER_TOLERANCE     = 0.35;  // relaxed from 0.18
/** Scalp area ratio bounds (relative to guide circle area) */
export const SCALP_AREA_MIN_RATIO       = 0.20;  // relaxed from 0.35
export const SCALP_AREA_MAX_RATIO       = 0.98;  // relaxed from 0.95

// ============================================================
// Focus Threshold — relaxed so slight motion doesn't block
// ============================================================

export const FOCUS_SHARPNESS_THRESHOLD = 6;  // relaxed from 12

// ============================================================
// Motion Stability — relaxed so normal hand tremor is ok
// ============================================================

export const MOTION_STABILITY_THRESHOLD = 28;  // relaxed from 18

// ============================================================
// Scalp Scan Steps — 3 angles × 5s each = 15s total
// Order: Crown (top) → Left Side → Right Side
// ============================================================

export const DEFAULT_SCAN_STEPS: ScanStep[] = [
  {
    instruction: "scalp_top",
    label:       "Crown",
    completed:   false,
    timeRequired: 5000,
    startedAt:   null,
    capturedImage: null,
  },
  {
    instruction: "scalp_left",
    label:       "Left Side",
    completed:   false,
    timeRequired: 5000,
    startedAt:   null,
    capturedImage: null,
  },
  {
    instruction: "scalp_right",
    label:       "Right Side",
    completed:   false,
    timeRequired: 5000,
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