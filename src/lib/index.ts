// ============================================================
// Core Detection & Validation Types — SCALP-FOCUSED
// ============================================================

export type HeadDirection = "left" | "right" | "up" | "down" | "center";
export type LightingState = "too_dark" | "overexposed" | "uneven" | "perfect";

// 3-step scalp scan sequence: Crown → Left → Right
export type ScanInstruction =
  | "scalp_top"        // crown — straight down view of top of head
  | "scalp_front"      // kept in type for backward compat, not used in steps
  | "scalp_left"       // left parietal / temple region
  | "scalp_right";     // right parietal / temple region

export type FrameValidationFailure =
  | "face_visible"
  | "no_scalp_detected"
  | "scalp_off_center"
  | "scalp_too_far"
  | "scalp_too_close"
  | "scalp_wrong_angle"
  | "lighting_dark"
  | "lighting_bright"
  | "lighting_uneven"
  | "unstable"
  | "out_of_focus"
  | "obstruction_detected";

export type ScanPhase =
  | "idle"
  | "permission_request"
  | "permission_denied"
  | "camera_error"
  | "browser_unsupported"
  | "initializing"
  | "scanning"
  | "complete"
  | "upload_error";

// ============================================================
// Detection Result Types
// ============================================================

export interface LandmarkPoint {
  x: number;
  y: number;
  z: number;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

// ── Face presence — used as a NEGATIVE signal ──────────────────────────────
export interface FacePresenceResult {
  faceVisible: boolean;
  faceConfidence: number;
  partialFace: boolean;
}

// ── Scalp detection — PRIMARY positive signal ──────────────────────────────
export interface ScalpDetectionResult {
  detected: boolean;
  confidence: number;
  coverageRatio: number;
  uniformity: number;
  textureScore: number;
  centered: boolean;
  /** Unsigned magnitude of centroid offset from guide centre (0–1) */
  centerOffset: number;
  /** Signed X offset of hair centroid from guide centre, normalised to
   *  guide radius. Negative = hair mass left of centre (head tilted right).
   *  Positive = hair mass right of centre (head tilted left).
   *  Used by angle validation in direction.ts. */
  centerOffsetX: number;
  /** Signed Y offset of hair centroid from guide centre, normalised to
   *  guide radius. Positive = hair mass below centre. */
  centerOffsetY: number;
  areaRatio: number;
  boundingBox: BoundingBox | null;
}

export interface FocusResult {
  sharpness: number;
  inFocus: boolean;
}

export interface BrightnessResult {
  mean: number;
  variance: number;
  state: LightingState;
}

export interface MotionResult {
  stable: boolean;
  motionScore: number;
}

export interface FrameAnalysis {
  timestamp: number;
  scalp: ScalpDetectionResult;
  face: FacePresenceResult;
  brightness: BrightnessResult;
  motion: MotionResult;
  focus: FocusResult;
  valid: boolean;
  failures: FrameValidationFailure[];
}

// ============================================================
// Captured Image per scan step
// ============================================================

export interface CapturedScanImage {
  instruction: ScanInstruction;
  label: string;
  dataUrl: string;
  blob: Blob;
  timestamp: number;
  frameAnalysis: FrameAnalysis;
  isBestFrame: boolean;
}

// ============================================================
// Scan State
// ============================================================

export interface ScanStep {
  instruction: ScanInstruction;
  label: string;
  completed: boolean;
  timeRequired: number;
  startedAt: number | null;
  capturedImage: CapturedScanImage | null;
}

export interface ScanState {
  phase: ScanPhase;
  currentStepIndex: number;
  steps: ScanStep[];
  countdownSeconds: number;
  progressPercent: number;
  currentInstruction: string;
  warningMessage: string | null;
  lightingMessage: string | null;
  capturedFrameCount: number;
  capturedImages: CapturedScanImage[];
  backgroundImages: CapturedScanImage[];
  bestFrameIndex: number;
  sessionId: string | null;
  analysisActive: boolean;
  liveConfidence: number;
}

// ============================================================
// Upload Types
// ============================================================

export interface CapturedFrame {
  id: string;
  blob: Blob;
  timestamp: number;
  stepIndex: number;
  frameAnalysis: FrameAnalysis;
  uploadStatus: "pending" | "uploading" | "success" | "failed";
  retries: number;
}

export interface UploadChunkRequest {
  sessionId: string;
  frameId: string;
  stepIndex: number;
  timestamp: number;
  chunkIndex: number;
  totalChunks: number;
  data: string;
}

export interface UploadResponse {
  success: boolean;
  frameId: string;
  error?: string;
}

export interface SessionCreateResponse {
  sessionId: string;
  expiresAt: number;
}

export interface ApiError {
  code: string;
  message: string;
  retryAfter?: number;
}

export interface FaceMeshResults {
  multiFaceLandmarks: LandmarkPoint[][];
}

// ============================================================
// Hook Return Types
// ============================================================

export interface UseCameraReturn {
  videoRef: React.RefObject<HTMLVideoElement>;
  stream: MediaStream | null;
  isReady: boolean;
  error: CameraError | null;
  requestPermission: () => Promise<void>;
  stop: () => void;
  restart: () => Promise<void>;
}

export type CameraErrorCode =
  | "PERMISSION_DENIED"
  | "DEVICE_NOT_FOUND"
  | "BROWSER_UNSUPPORTED"
  | "OVERCONSTRAINED"
  | "UNKNOWN";

export interface CameraError {
  code: CameraErrorCode;
  message: string;
  recoverable: boolean;
}

export interface UseMediaPipeReturn {
  initialized: boolean;
  loading: boolean;
  error: string | null;
  analyzeFrame: (video: HTMLVideoElement, instruction?: ScanInstruction) => Promise<FrameAnalysis | null>;
  destroy: () => void;
}

export interface UseScanOrchestratorReturn {
  scanState: ScanState;
  start: () => void;
  stop: () => void;
  reset: () => void;
}

export interface UseFrameCaptureReturn {
  capture: (
    video: HTMLVideoElement,
    analysis: FrameAnalysis,
    stepIndex: number
  ) => void;
  pendingCount: number;
  flush: () => Promise<void>;
}