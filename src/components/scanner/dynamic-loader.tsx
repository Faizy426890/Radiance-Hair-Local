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
// ============================================================

export type ExtendedScalpResult = ScalpDetectionResult & {
  centerOffsetX:     number;
  centerOffsetY:     number;
  leftDensity:       number;
  rightDensity:      number;
  topDensity:        number;
  bottomDensity:     number;
  lateralAsymmetry:  number;
  verticalAsymmetry: number;
};

// ============================================================
// EMA state — ULTRA-FAST FALL for immediate stop when head leaves
// ============================================================

let _emaConf = 0;
let _emaLat  = 0;
let _emaVert = 0;

// CRITICAL FIX: Make fall INSTANT (0.95) so confidence collapses immediately
// when hair disappears. Rise still cautious (0.25).
const EMA_RISE = 0.25;
const EMA_FALL = 0.95;  // Was 0.85 — now ULTRA-FAST to stop scan immediately

function smoothConf(v: number): number {
  // When new value drops → use ULTRA-FAST fall so confidence crashes instantly
  const alpha = v < _emaConf ? EMA_FALL : EMA_RISE;
  _emaConf = alpha * v + (1 - alpha) * _emaConf;
  return _emaConf;
}
function smoothLat(v: number): number {
  _emaLat = EMA_RISE * v + (1 - EMA_RISE) * _emaLat;
  return _emaLat;
}
function smoothVert(v: number): number {
  _emaVert = EMA_RISE * v + (1 - EMA_RISE) * _emaVert;
  return _emaVert;
}

export function resetConfidenceSmoothing(): void {
  _emaConf = 0;
  _emaLat  = 0;
  _emaVert = 0;
}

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
    faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: false,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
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
// Face Presence — MORE SENSITIVE to catch partial faces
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

  if (eyesIn && mouthIn && noseIn && vspan > 0.12 && sym > 0.5)
    return { faceVisible: true, faceConfidence: Math.min(1, 0.7 + sym * 0.3), partialFace: false };

  const n = [eyesIn, mouthIn, noseIn].filter(Boolean).length;
  // CRITICAL FIX: Even ONE facial feature detected gives higher confidence
  // This catches partial faces and stops scan faster
  if (n >= 1) return { faceVisible: n >= 2, faceConfidence: 0.3 + n * 0.15, partialFace: true };
  return { faceVisible: false, faceConfidence: 0.15, partialFace: true };
}

// ============================================================
// Hair pixel detection — ULTRA-STRICT
//
// CRITICAL CHANGES:
//   1. Tightened luma range to 8-140 (was 6-155)
//   2. More aggressive skin-tone rejection
//   3. Lower saturation ceiling (0.38 vs 0.45)
//   4. Stricter red-dominance check
// ============================================================

function isHairPixel(r: number, g: number, b: number, luma: number): boolean {
  // ── Reject pure black / absolute void ────────────────────────────────
  if (luma <= 8) return false;  // Was 6, now stricter

  // ── CRITICAL FIX: Much stricter bright pixel rejection ───────────────
  // Empty room backgrounds, walls, skin all rejected
  if (luma > 140) return false;  // Was 155, now MUCH stricter

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;

  // ── CRITICAL FIX: Tighter saturation ceiling ─────────────────────────
  if (sat > 0.38) return false;  // Was 0.45, now stricter

  // ── CRITICAL FIX: More aggressive skin tone rejection ────────────────
  // Skin tones: high red, warmish hue
  if (r > Math.max(g, b) * 1.15 && luma > 60 && sat > 0.12)
    return false;

  // ── Reject pure grays (walls, backgrounds) ───────────────────────────
  if (sat < 0.03 && luma > 100) return false;

  return true;
}

// ============================================================
// Scalp Heuristics
// ============================================================

interface ScalpHeuristics {
  coverageRatio:     number;
  uniformity:        number;
  textureScore:      number;
  centerOffsetX:     number;
  centerOffsetY:     number;
  centerOffset:      number;
  areaRatio:         number;
  leftDensity:       number;
  rightDensity:      number;
  topDensity:        number;
  bottomDensity:     number;
  lateralAsymmetry:  number;
  verticalAsymmetry: number;
}

function computeScalpHeuristics(
  data: Uint8ClampedArray,
  w: number,
  h: number
): ScalpHeuristics {
  const cx = w / 2, cy = h / 2, guideR = w * 0.45, guideR2 = guideR ** 2;
  const totalPx = Math.PI * guideR2;

  let hairPx = 0, lumaSum = 0, lumaSumSq = 0;
  let cxSum = 0, cySum = 0, maskN = 0;
  let lHair = 0, rHair = 0, tHair = 0, bHair = 0;
  let lTotal = 0, rTotal = 0, tTotal = 0, bTotal = 0;

  const lumaGrid: number[] = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - cx, dy = y - cy;
      const idx = (y * w + x) * 4;
      const r = data[idx] ?? 0, g = data[idx + 1] ?? 0, b = data[idx + 2] ?? 0;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lumaGrid.push(luma);

      if (dx * dx + dy * dy > guideR2) continue;

      const hair = isHairPixel(r, g, b, luma);
      if (hair) {
        hairPx++;
        lumaSum += luma;
        lumaSumSq += luma * luma;
        cxSum += x; cySum += y; maskN++;
      }

      if (x < cx)  { lTotal++; if (hair) lHair++; }
      else          { rTotal++; if (hair) rHair++; }
      if (y < cy)  { tTotal++; if (hair) tHair++; }
      else          { bTotal++; if (hair) bHair++; }
    }
  }

  const coverageRatio = totalPx > 0 ? hairPx / totalPx : 0;

  // ── CRITICAL FIX: MUCH stricter minimum hair pixel requirements ──────
  // guideR ≈ 72px → guide circle ≈ 16,000 px.
  // Now require 25% of guide pixels (≈4000 px) AND an absolute floor of 1200 px
  const MIN_HAIR_RATIO_PX = Math.round(totalPx * 0.25);  // Was 0.15, now 0.25
  const MIN_HAIR_ABS_PX   = 1200;  // Was 500, now 1200
  const hasEnoughHairPixels = hairPx >= MIN_HAIR_RATIO_PX && hairPx >= MIN_HAIR_ABS_PX;

  // Uniformity
  const mean = totalPx > 0 ? lumaSum / totalPx : 128;
  const std  = Math.sqrt(Math.max(0, totalPx > 0 ? lumaSumSq/totalPx - mean*mean : 0));
  const uniformity = std < 8 ? 0.3 : std > 70 ? 0.2 : 1 - Math.abs(std - 28) / 42;

  // Texture (Laplacian-style gradient magnitude)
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

  // Zero ALL signals when not enough hair — kills false positives completely
  const eff = hasEnoughHairPixels;
  return {
    coverageRatio:     eff ? coverageRatio : 0,
    uniformity:        eff ? Math.max(0, Math.min(1, uniformity)) : 0,
    textureScore:      eff ? textureScore  : 0,
    centerOffsetX:     eff ? centerOffsetX : 0,
    centerOffsetY:     eff ? centerOffsetY : 0,
    centerOffset:      eff ? centerOffset  : 1,
    areaRatio:         eff ? coverageRatio : 0,
    leftDensity:       eff ? leftDensity   : 0,
    rightDensity:      eff ? rightDensity  : 0,
    topDensity:        eff ? topDensity    : 0,
    bottomDensity:     eff ? bottomDensity : 0,
    lateralAsymmetry:  eff ? leftDensity  - rightDensity : 0,
    verticalAsymmetry: eff ? topDensity   - bottomDensity : 0,
  };
}

// ============================================================
// buildScalpResult — IMMEDIATE rejection when head leaves frame
// ============================================================

function buildScalpResult(
  h: ScalpHeuristics,
  isFullFrontalFace: boolean,
): ExtendedScalpResult {
  // CRITICAL: Full frontal face OR even partial face — hard reject, confidence = 0 immediately
  if (isFullFrontalFace) {
    return {
      detected: false, confidence: smoothConf(0),
      coverageRatio: h.coverageRatio, uniformity: h.uniformity, textureScore: h.textureScore,
      centered: false, centerOffset: 1, centerOffsetX: 0, centerOffsetY: 0,
      areaRatio: h.areaRatio, boundingBox: null,
      leftDensity: h.leftDensity, rightDensity: h.rightDensity,
      topDensity: h.topDensity, bottomDensity: h.bottomDensity,
      lateralAsymmetry:  h.lateralAsymmetry,
      verticalAsymmetry: h.verticalAsymmetry,
    };
  }

  const centered = h.centerOffset < SCALP_CENTER_TOLERANCE;

  // ── CRITICAL FIX: Stricter hard gate with higher thresholds ──────────
  // If coverage OR texture is too low → instant confidence=0
  if (h.coverageRatio < 0.15 || h.textureScore < 0.12) {  // Was 0.08/0.08, now 0.15/0.12
    return {
      detected:          false,
      confidence:        smoothConf(0),  // Pass 0 → fast-fall alpha kicks in
      coverageRatio:     h.coverageRatio, uniformity: h.uniformity, textureScore: h.textureScore,
      centered, centerOffset: h.centerOffset, centerOffsetX: h.centerOffsetX,
      centerOffsetY: h.centerOffsetY, areaRatio: h.areaRatio, boundingBox: null,
      leftDensity: h.leftDensity, rightDensity: h.rightDensity,
      topDensity: h.topDensity, bottomDensity: h.bottomDensity,
      lateralAsymmetry:  smoothLat(h.lateralAsymmetry),
      verticalAsymmetry: smoothVert(h.verticalAsymmetry),
    };
  }

  // ── Coverage score with higher penalty for low coverage ──────────────
  const covScore = h.coverageRatio < SCALP_MIN_COVERAGE
    ? (h.coverageRatio / SCALP_MIN_COVERAGE) * 0.50  // Was 0.65, now harsher penalty
    : Math.min(1, 0.50 + (h.coverageRatio - SCALP_MIN_COVERAGE) / 0.35);

  const texComp = h.textureScore < SCALP_MIN_TEXTURE
    ? (h.textureScore / SCALP_MIN_TEXTURE) * 0.5
    : Math.min(1, h.textureScore * 1.2);

  const centreScore = h.centerOffset > 0.6 ? 0 : 1 - (h.centerOffset / 0.6) * 0.5;

  // CRITICAL: Coverage now 70% weight (was 60%) — dominant signal
  const rawConf = covScore * 0.70 + texComp * 0.20 + h.uniformity * 0.02 + centreScore * 0.08;

  const smoothed = smoothConf(rawConf);

  return {
    detected:          smoothed >= SCALP_CONFIDENCE_THRESHOLD,
    confidence:        smoothed,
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
// Full Frame Analysis — with IMMEDIATE rejection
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
    ctx.drawImage(video, 0, 0, w, h);
    imageData = ctx.getImageData(0, 0, w, h);
  } catch { return null; }

  const heuristics = computeScalpHeuristics(imageData.data, w, h);

  // CRITICAL FIX: Lower threshold for face rejection (0.30 vs 0.45)
  // Even PARTIAL faces now trigger rejection
  const isFullFrontalFace = face.faceConfidence > FACE_REJECTION_THRESHOLD;

  const scalp = buildScalpResult(heuristics, isFullFrontalFace);
  const focus = analyzeFocus(imageData.data, w, h);
  const brightness = analyzeBrightness(video);
  const motion = analyzeMotion(video);

  const failures: FrameValidationFailure[] = [];

  if (isFullFrontalFace)                                         failures.push("face_visible");
  if (!scalp.detected)                                           failures.push("no_scalp_detected");
  if (scalp.detected && !scalp.centered)                        failures.push("scalp_off_center");
  if (scalp.detected && scalp.areaRatio < SCALP_AREA_MIN_RATIO) failures.push("scalp_too_far");
  if (scalp.detected && scalp.areaRatio > SCALP_AREA_MAX_RATIO) failures.push("scalp_too_close");
  if (brightness.state === "too_dark")                           failures.push("lighting_dark");
  if (brightness.state === "overexposed")                        failures.push("lighting_bright");
  if (!motion.stable)                                            failures.push("unstable");
  if (!focus.inFocus)                                            failures.push("out_of_focus");

  return { timestamp, scalp, face, brightness, motion, focus, valid: failures.length === 0, failures };
}

export function isMediaPipeReady(): boolean { return initialized; }