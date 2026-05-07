"use client";

import type {
  FrameAnalysis,
  ScalpDetectionResult,
  FacePresenceResult,
  FocusResult,
  LandmarkPoint,
  FrameValidationFailure,
  ScanInstruction,
} from "@/lib";
import {
  SCALP_CONFIDENCE_THRESHOLD,
  SCALP_MIN_COVERAGE,
  SCALP_MIN_TEXTURE,
  FACE_REJECTION_THRESHOLD,
  SCALP_CENTER_TOLERANCE,
  SCALP_AREA_MIN_RATIO,
  SCALP_AREA_MAX_RATIO,
  FOCUS_SHARPNESS_THRESHOLD,
} from "@/lib/index2";
import { analyzeBrightness, analyzeMotion } from "@/components/scanner/index";

// ============================================================
// ExtendedScalpResult
//
// Adds quadrant hair density values to ScalpDetectionResult.
//
// Key signal: lateralAsymmetry = leftDensity - rightDensity
//   NOTE: the video element is drawn UNMIRRORED into the work
//   canvas (no CSS transform), so left/right in pixel space
//   matches the physical world:
//
//   lateralAsymmetry > 0  → more hair on LEFT  of frame
//                         → head tilted RIGHT  → left scalp visible
//   lateralAsymmetry < 0  → more hair on RIGHT of frame
//                         → head tilted LEFT   → right scalp visible
//   lateralAsymmetry ~ 0  → balanced           → crown view
//
// IMPORTANT: This signal is NEVER zeroed for side-view steps,
// even when a partial face is detected, because side views
// naturally include a sliver of face.
// ============================================================

export type ExtendedScalpResult = ScalpDetectionResult & {
  centerOffsetX:     number;
  centerOffsetY:     number;
  leftDensity:       number;
  rightDensity:      number;
  topDensity:        number;
  bottomDensity:     number;
  /** leftDensity − rightDensity  (+ve = left scalp showing, −ve = right) */
  lateralAsymmetry:  number;
  /** topDensity − bottomDensity  (+ve = top-heavy = crown view) */
  verticalAsymmetry: number;
};

// ============================================================
// MediaPipe
// ============================================================

type FaceMeshSolution = {
  setOptions: (opts: Record<string, unknown>) => void;
  onResults: (cb: (results: FaceMeshResults) => void) => void;
  send: (inputs: { image: HTMLVideoElement | HTMLCanvasElement }) => Promise<void>;
  close: () => void;
};

interface FaceMeshResults {
  multiFaceLandmarks?: LandmarkPoint[][];
}

let faceMesh: FaceMeshSolution | null = null;
let initialized = false;
let initializingPromise: Promise<void> | null = null;
let latestFaceResults: FaceMeshResults | null = null;

const WORK_W = 160, WORK_H = 160;
let _workCanvas: OffscreenCanvas | null = null;
let _workCtx: OffscreenCanvasRenderingContext2D | null = null;

function getWorkCanvas() {
  if (!_workCanvas) {
    _workCanvas = new OffscreenCanvas(WORK_W, WORK_H);
    _workCtx = _workCanvas.getContext("2d", { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  }
  return { ctx: _workCtx!, w: WORK_W, h: WORK_H };
}

// Smoothing — confidence + asymmetry values
let _emaConf = 0, _emaLat = 0, _emaVert = 0;
// Use lighter EMA so asymmetry responds faster to head tilts
const EMA = 0.40;

function smoothConf(v: number)  { _emaConf = EMA * v + (1 - EMA) * _emaConf;  return _emaConf;  }
function smoothLat(v: number)   { _emaLat  = EMA * v + (1 - EMA) * _emaLat;   return _emaLat;   }
function smoothVert(v: number)  { _emaVert = EMA * v + (1 - EMA) * _emaVert;  return _emaVert;  }

export function resetConfidenceSmoothing(): void {
  _emaConf = 0; _emaLat = 0; _emaVert = 0;
}

async function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
    const s = document.createElement("script");
    s.src = src; s.crossOrigin = "anonymous";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Failed: ${src}`));
    document.head.appendChild(s);
  });
}

export async function initializeMediaPipe(): Promise<void> {
  if (initialized) return;
  if (initializingPromise) return initializingPromise;
  initializingPromise = (async () => {
    const base = "https://cdn.jsdelivr.net/npm/@mediapipe";
    await loadScript(`${base}/face_mesh@0.4/face_mesh.js`);
    const w = window as unknown as Record<string, unknown>;
    const FaceMesh = w["FaceMesh"] as new (o: Record<string, unknown>) => FaceMeshSolution;
    faceMesh = new FaceMesh({ locateFile: (f: string) => `${base}/face_mesh@0.4/${f}` });
    faceMesh.setOptions({ maxNumFaces: 1, refineLandmarks: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    faceMesh.onResults((r) => { latestFaceResults = r; });
    const warmup = document.createElement("canvas");
    warmup.width = 1; warmup.height = 1;
    try { await faceMesh.send({ image: warmup }); } catch { /* expected */ }
    initialized = true;
  })();
  return initializingPromise;
}

export function destroyMediaPipe(): void {
  faceMesh?.close(); faceMesh = null;
  initialized = false; initializingPromise = null; latestFaceResults = null;
  resetConfidenceSmoothing();
}

// ============================================================
// Face Presence
// ============================================================

function analyzeFacePresence(multiFace: LandmarkPoint[][]): FacePresenceResult {
  if (!multiFace.length || !multiFace[0])
    return { faceVisible: false, faceConfidence: 0, partialFace: false };

  const lm = multiFace[0];
  const le = lm[33], re = lm[263], nt = lm[1], ml = lm[61], mr = lm[291], ch = lm[152];
  if (!le || !re || !nt || !ml || !mr || !ch)
    return { faceVisible: false, faceConfidence: 0.2, partialFace: true };

  const inf = (p: LandmarkPoint) => p.x > 0.02 && p.x < 0.98 && p.y > 0.02 && p.y < 0.98;
  const eyesIn  = inf(le) && inf(re);
  const mouthIn = inf(ml) && inf(mr);
  const noseIn  = inf(nt);
  const vspan   = ((ml.y + mr.y) / 2) - ((le.y + re.y) / 2);
  const sym     = 1 - Math.min(1, Math.abs(le.y - re.y) / 0.05);

  // Full frontal face
  if (eyesIn && mouthIn && noseIn && vspan > 0.12 && sym > 0.5)
    return { faceVisible: true, faceConfidence: Math.min(1, 0.7 + sym * 0.3), partialFace: false };

  const n = [eyesIn, mouthIn, noseIn].filter(Boolean).length;
  if (n >= 1) return { faceVisible: n >= 3, faceConfidence: 0.2 + n * 0.12, partialFace: true };
  return { faceVisible: false, faceConfidence: 0.15, partialFace: true };
}

// ============================================================
// Hair pixel detection — tuned for dark/black hair
// ============================================================

function isHairPixel(r: number, g: number, b: number, luma: number): boolean {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;

  // Dark hair: low luma, any saturation
  if (luma < 80) return true;

  // Medium-dark hair: low-sat or brownish
  const isLowSat   = sat < 0.40 && luma > 10 && luma < 200;
  const isBrownish = sat < 0.60 && r > g * 0.80 && r < g * 1.7 && b < r * 0.95 && luma < 160;

  return isLowSat || isBrownish;
}

// ============================================================
// Scalp Heuristics — with quadrant densities
// ============================================================

interface ScalpHeuristics {
  coverageRatio: number; uniformity: number; textureScore: number;
  centerOffsetX: number; centerOffsetY: number; centerOffset: number;
  areaRatio: number;
  leftDensity: number; rightDensity: number;
  topDensity: number;  bottomDensity: number;
  lateralAsymmetry: number; verticalAsymmetry: number;
}

function computeScalpHeuristics(data: Uint8ClampedArray, w: number, h: number): ScalpHeuristics {
  const cx = w / 2, cy = h / 2;
  const guideR = Math.min(w, h) * 0.45, guideR2 = guideR * guideR; // wider guide area

  let totalPx = 0, hairPx = 0;
  let lumaSum = 0, lumaSumSq = 0;
  let cxSum = 0, cySum = 0, maskN = 0;
  let lTotal = 0, lHair = 0, rTotal = 0, rHair = 0;
  let tTotal = 0, tHair = 0, bTotal = 0, bHair = 0;

  const lumaGrid = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = data[i] ?? 0, g = data[i+1] ?? 0, b = data[i+2] ?? 0;
      const luma = 0.2126*r + 0.7152*g + 0.0722*b;
      lumaGrid[y * w + x] = luma;

      const dx = x - cx, dy = y - cy;
      if (dx*dx + dy*dy > guideR2) continue;

      totalPx++;
      lumaSum += luma; lumaSumSq += luma * luma;
      const hair = isHairPixel(r, g, b, luma);
      if (hair) { hairPx++; cxSum += x; cySum += y; maskN++; }

      // Quadrant accumulators
      if (x < cx) { lTotal++; if (hair) lHair++; }
      else         { rTotal++; if (hair) rHair++; }
      if (y < cy)  { tTotal++; if (hair) tHair++; }
      else          { bTotal++; if (hair) bHair++; }
    }
  }

  const coverageRatio = totalPx > 0 ? hairPx / totalPx : 0;

  // Uniformity
  const mean = totalPx > 0 ? lumaSum / totalPx : 128;
  const std  = Math.sqrt(Math.max(0, totalPx > 0 ? lumaSumSq/totalPx - mean*mean : 0));
  const uniformity = std < 8 ? 0.3 : std > 70 ? 0.2 : 1 - Math.abs(std - 28) / 42;

  // Texture
  let gSum = 0, gN = 0;
  for (let y = 1; y < h-1; y += 2) {
    for (let x = 1; x < w-1; x += 2) {
      const dx = x-cx, dy = y-cy;
      if (dx*dx + dy*dy > guideR2) continue;
      const idx = y*w+x;
      const gx = (lumaGrid[idx+1]??0) - (lumaGrid[idx-1]??0);
      const gy = (lumaGrid[idx+w]??0) - (lumaGrid[idx-w]??0);
      gSum += Math.sqrt(gx*gx + gy*gy); gN++;
    }
  }
  const textureScore = Math.min(1, gN > 0 ? (gSum/gN)/30 : 0);

  // Centroid
  const centerOffsetX = maskN > 0 ? (cxSum/maskN - cx) / guideR : 0;
  const centerOffsetY = maskN > 0 ? (cySum/maskN - cy) / guideR : 0;
  const centerOffset  = Math.sqrt(centerOffsetX**2 + centerOffsetY**2);

  // Quadrant densities
  const leftDensity   = lTotal > 0 ? lHair/lTotal : 0;
  const rightDensity  = rTotal > 0 ? rHair/rTotal : 0;
  const topDensity    = tTotal > 0 ? tHair/tTotal : 0;
  const bottomDensity = bTotal > 0 ? bHair/bTotal : 0;

  return {
    coverageRatio, uniformity: Math.max(0, Math.min(1, uniformity)),
    textureScore, centerOffsetX, centerOffsetY, centerOffset,
    areaRatio: coverageRatio,
    leftDensity, rightDensity, topDensity, bottomDensity,
    lateralAsymmetry:  leftDensity - rightDensity,
    verticalAsymmetry: topDensity  - bottomDensity,
  };
}

// ============================================================
// buildScalpResult
//
// CRITICAL: For side-view steps (scalp_left / scalp_right),
// we MUST NOT zero out lateralAsymmetry even when a partial
// face is detected — a sliver of face is expected for side views.
//
// We only suppress confidence/detected for a full frontal face.
// ============================================================

function buildScalpResult(
  h: ScalpHeuristics,
  isFullFrontalFace: boolean,
): ExtendedScalpResult {
  // Full frontal face — completely suppress scalp signal
  if (isFullFrontalFace) {
    return {
      detected: false, confidence: 0,
      coverageRatio: h.coverageRatio, uniformity: h.uniformity, textureScore: h.textureScore,
      centered: false, centerOffset: 1, centerOffsetX: 0, centerOffsetY: 0,
      areaRatio: h.areaRatio, boundingBox: null,
      leftDensity: h.leftDensity, rightDensity: h.rightDensity,
      topDensity: h.topDensity, bottomDensity: h.bottomDensity,
      // KEEP asymmetry so direction.ts can still read it
      lateralAsymmetry:  h.lateralAsymmetry,
      verticalAsymmetry: h.verticalAsymmetry,
    };
  }

  const centered      = h.centerOffset < SCALP_CENTER_TOLERANCE;
  const covScore      = h.coverageRatio < SCALP_MIN_COVERAGE
    ? (h.coverageRatio / SCALP_MIN_COVERAGE) * 0.7
    : Math.min(1, 0.7 + (h.coverageRatio - SCALP_MIN_COVERAGE) / 0.3);
  const texComp       = h.textureScore < SCALP_MIN_TEXTURE
    ? (h.textureScore / SCALP_MIN_TEXTURE) * 0.5
    : Math.min(1, h.textureScore);
  const centreScore   = h.centerOffset > 0.5 ? 0 : 1 - (h.centerOffset / 0.5) * 0.6;
  const rawConf       = covScore * 0.45 + texComp * 0.20 + h.uniformity * 0.10 + centreScore * 0.25;

  return {
    detected:          smoothConf(rawConf) >= SCALP_CONFIDENCE_THRESHOLD,
    confidence:        smoothConf(rawConf),
    coverageRatio:     h.coverageRatio, uniformity: h.uniformity, textureScore: h.textureScore,
    centered, centerOffset: h.centerOffset, centerOffsetX: h.centerOffsetX,
    centerOffsetY: h.centerOffsetY, areaRatio: h.areaRatio, boundingBox: null,
    leftDensity:       h.leftDensity, rightDensity: h.rightDensity,
    topDensity:        h.topDensity,  bottomDensity: h.bottomDensity,
    lateralAsymmetry:  smoothLat(h.lateralAsymmetry),
    verticalAsymmetry: smoothVert(h.verticalAsymmetry),
  };
}

// ============================================================
// Focus
// ============================================================

function analyzeFocus(data: Uint8ClampedArray, w: number, h: number): FocusResult {
  let sumSq = 0, n = 0;
  const cx = w/2, cy = h/2, r2 = (Math.min(w,h)*0.3)**2;
  for (let y = 2; y < h-2; y += 2) {
    for (let x = 2; x < w-2; x += 2) {
      if ((x-cx)**2+(y-cy)**2 > r2) continue;
      const i = (y*w+x)*4;
      const L = (c: number, o: number) => (data[i+o]??0)*c;
      const luma = (base: number) => L(0.299,base)+L(0.587,base+1)+L(0.114,base+2);
      const c=luma(0), t=luma(-w*4), b=luma(w*4), l=luma(-4), r=luma(4);
      sumSq += (4*c-t-b-l-r)**2; n++;
    }
  }
  const sharpness = n > 0 ? Math.sqrt(sumSq/n) : 0;
  return { sharpness, inFocus: sharpness >= FOCUS_SHARPNESS_THRESHOLD };
}

// ============================================================
// Full Frame Analysis
//
// `instruction` is passed in so we can make side-view-aware
// decisions about what counts as a "failure".
// ============================================================

export async function analyzeFrame(
  video: HTMLVideoElement,
  instruction: ScanInstruction = "scalp_top",
): Promise<FrameAnalysis | null> {
  if (!initialized || !faceMesh) return null;
  if (video.readyState < 2 || video.videoWidth === 0) return null;

  const timestamp = performance.now();
  try { await faceMesh.send({ image: video }); } catch { return null; }

  const face = analyzeFacePresence(latestFaceResults?.multiFaceLandmarks ?? []);
  const { ctx, w, h } = getWorkCanvas();
  let imageData: ImageData;
  try {
    // Draw video UNMIRRORED so left/right pixel coordinates match physical world
    ctx.drawImage(video, 0, 0, w, h);
    imageData = ctx.getImageData(0, 0, w, h);
  } catch { return null; }

  const heuristics = computeScalpHeuristics(imageData.data, w, h);

  // For side views: only suppress scalp signal if it's a FULL frontal face
  // (both eyes + mouth visible, symmetric). A partial/side face is expected
  // and should NOT suppress the lateral asymmetry signal.
  const isSideView = instruction === "scalp_left" || instruction === "scalp_right";
  const isFullFrontalFace = isSideView
    ? face.faceVisible && !face.partialFace && face.faceConfidence > 0.75
    : face.faceConfidence > FACE_REJECTION_THRESHOLD;

  const scalp = buildScalpResult(heuristics, isFullFrontalFace);
  const focus = analyzeFocus(imageData.data, w, h);
  const brightness = analyzeBrightness(video);
  const motion = analyzeMotion(video);

  // Build failures — side views get relaxed rules
  const failures: FrameValidationFailure[] = [];

  if (isFullFrontalFace) failures.push("face_visible");
  if (!scalp.detected)   failures.push("no_scalp_detected");

  // Centering only matters for crown — side views by definition are off-center
  if (!isSideView && scalp.detected && !scalp.centered) failures.push("scalp_off_center");

  if (scalp.detected && scalp.areaRatio < SCALP_AREA_MIN_RATIO) failures.push("scalp_too_far");
  if (scalp.detected && scalp.areaRatio > SCALP_AREA_MAX_RATIO) failures.push("scalp_too_close");
  if (brightness.state === "too_dark")                           failures.push("lighting_dark");
  if (brightness.state === "overexposed")                        failures.push("lighting_bright");
  if (!motion.stable)                                            failures.push("unstable");
  if (!focus.inFocus)                                            failures.push("out_of_focus");

  return { timestamp, scalp, face, brightness, motion, focus, valid: failures.length === 0, failures };
}

export function isMediaPipeReady(): boolean { return initialized; }