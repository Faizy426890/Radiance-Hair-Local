"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  HairIssue,
  HairAnalysisResponse,
  AnalyzedImage,
  SEVERITY_TINT,
  iconFor,
  prepareImagesForAnalysis,
  MIN_ANALYZE_IMAGES,
} from "@/lib/hairIssues";

const BRAND = "#65834d";

interface Props {
  /** Ordered set of images that were sent to Gemini. Issue.affectedImage indexes into this. */
  images: AnalyzedImage[];
  /** Optional questionnaire payload — forwarded to the API as-is. */
  questionnaire?: Record<string, string>;
  /** When true, kick off analysis. */
  enabled: boolean;
  /**
   * Live video element. When supplied, the panel will auto-snapshot frames
   * from it whenever the upstream `images` prop is missing or short of the
   * minimum count — guaranteeing 3–6 images reach the API regardless of the
   * orchestrator's state.
   */
  videoRef?: React.RefObject<HTMLVideoElement | null>;
}

/** Auto-snapshot N frames from a live video element with a small inter-frame delay. */
async function autoCaptureFromVideo(
  video: HTMLVideoElement,
  count: number,
  delayMs = 220
): Promise<AnalyzedImage[]> {
  const out: AnalyzedImage[] = [];
  if (!video || video.readyState < 2) return out;
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h) return out;

  for (let i = 0; i < count; i++) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(video, -w, 0, w, h);
      ctx.restore();
      const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
      if (dataUrl.startsWith("data:image/")) {
        out.push({
          dataUrl,
          label: `Auto-capture ${i + 1}`,
          instruction: "scalp_top",
        });
      }
    } catch {
      // skip this frame
    }
    if (i < count - 1) await new Promise((r) => setTimeout(r, delayMs));
  }
  return out;
}

type AnalysisState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ready"; issues: HairIssue[] }
  | { kind: "empty" }
  | { kind: "error"; message: string };

export function HairIssuesPanel({ images, questionnaire, enabled, videoRef }: Props) {
  const [state, setState] = useState<AnalysisState>({ kind: "idle" });
  const [activeIssue, setActiveIssue] = useState<HairIssue | null>(null);
  const ranRef = useRef(false);

  useEffect(() => {
    if (!enabled || ranRef.current) return;
    ranRef.current = true;

    let cancelled = false;
    const run = async () => {
      setState({ kind: "loading" });
      try {
        // 1. Start with whatever the orchestrator captured upstream.
        let pool: AnalyzedImage[] = Array.isArray(images) ? [...images] : [];
        console.log(
          `[HairIssuesPanel] upstream images: ${pool.length}`,
          pool.map((p) => ({
            label: p.label,
            ok:
              typeof p.dataUrl === "string" &&
              p.dataUrl.startsWith("data:image/"),
            bytes: typeof p.dataUrl === "string" ? p.dataUrl.length : 0,
          }))
        );

        // 2. If we don't have enough, auto-snapshot fresh frames from the
        //    live video element so the user never has to "click" anything.
        if (pool.length < MIN_ANALYZE_IMAGES && videoRef?.current) {
          const need = Math.max(MIN_ANALYZE_IMAGES - pool.length, 4);
          console.log(
            `[HairIssuesPanel] auto-capturing ${need} frames from live video`
          );
          const fresh = await autoCaptureFromVideo(videoRef.current, need);
          pool = pool.concat(fresh);
          console.log(`[HairIssuesPanel] pool after auto-capture: ${pool.length}`);
        }

        // 3. Downscale + recompress so the JSON body stays small (full-res
        //    data URLs would blow past Next.js limits).
        const prepared = await prepareImagesForAnalysis(pool);
        console.log(
          `[HairIssuesPanel] prepared ${prepared.length}/${pool.length} images for analysis`,
          prepared.map((p) => ({ label: p.label, bytes: p.dataUrl.length }))
        );

        if (prepared.length < MIN_ANALYZE_IMAGES) {
          setState({
            kind: "error",
            message: `Could not capture enough scalp images (${prepared.length}/${MIN_ANALYZE_IMAGES}). Make sure the camera is active and try again.`,
          });
          return;
        }

        const res = await fetch("/api/scalp-analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            images: prepared,
            questionnaire: questionnaire ?? {},
          }),
        });

        let json: HairAnalysisResponse;
        try {
          json = (await res.json()) as HairAnalysisResponse;
        } catch {
          setState({
            kind: "error",
            message: `Server returned a non-JSON response (HTTP ${res.status}).`,
          });
          return;
        }

        if (cancelled) return;
        if (!res.ok || !json.success) {
          setState({
            kind: "error",
            message: json.error ?? `Request failed (${res.status})`,
          });
          return;
        }
        const issues = json.issues ?? [];
        if (issues.length === 0) {
          setState({ kind: "empty" });
        } else {
          setState({ kind: "ready", issues });
        }
      } catch (err) {
        if (cancelled) return;
        setState({
          kind: "error",
          message: err instanceof Error ? err.message : "Network error",
        });
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [enabled, images, questionnaire]);

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-3">
        <p className="text-[12px] font-semibold text-slate-400 uppercase tracking-wider">
          AI Detected Issues
        </p>
        {state.kind === "ready" && (
          <span
            className="text-[10px] font-bold px-2 py-0.5 rounded-full"
            style={{ background: `${BRAND}14`, color: BRAND }}
          >
            {state.issues.length} found
          </span>
        )}
      </div>

      <AnimatePresence mode="wait">
        {state.kind === "loading" && <LoadingState key="loading" />}
        {state.kind === "error" && <ErrorState key="error" message={state.message} />}
        {state.kind === "empty" && <EmptyState key="empty" />}
        {state.kind === "ready" && (
          <motion.div
            key="ready"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.32 }}
            className="grid grid-cols-1 gap-2.5"
          >
            {state.issues.map((issue, i) => (
              <IssueCard
                key={`${issue.problem}-${i}`}
                issue={issue}
                index={i}
                onClick={() => setActiveIssue(issue)}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {activeIssue && (
          <IssueOverlay
            issue={activeIssue}
            image={images[activeIssue.affectedImage] ?? images[0]}
            onClose={() => setActiveIssue(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ----------------------------------------------------------------
// State subcomponents
// ----------------------------------------------------------------

function LoadingState() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="rounded-2xl px-4 py-5 flex flex-col items-center gap-3"
      style={{
        background: "rgba(0,0,0,0.03)",
        border: "1px solid rgba(0,0,0,0.06)",
      }}
    >
      <div className="relative w-12 h-12">
        <motion.div
          className="absolute inset-0 rounded-full border-2"
          style={{ borderColor: `${BRAND}40`, borderTopColor: BRAND }}
          animate={{ rotate: 360 }}
          transition={{ duration: 1.1, repeat: Infinity, ease: "linear" }}
        />
        <motion.div
          className="absolute inset-2 rounded-full"
          style={{ background: `${BRAND}18` }}
          animate={{ scale: [0.85, 1.05, 0.85] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
        />
      </div>
      <div className="text-center">
        <p className="text-[13px] font-bold text-slate-700">Analysing scalp images…</p>
        <p className="text-[11px] text-slate-400 mt-0.5">
          Gemini is identifying hair-specific conditions
        </p>
      </div>
      <div className="flex gap-1.5">
        {[0, 1, 2].map((d) => (
          <motion.span
            key={d}
            className="w-1.5 h-1.5 rounded-full"
            style={{ background: BRAND }}
            animate={{ opacity: [0.25, 1, 0.25] }}
            transition={{ duration: 1.2, repeat: Infinity, delay: d * 0.18 }}
          />
        ))}
      </div>
    </motion.div>
  );
}

function ErrorState({ message }: { message: string }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="rounded-2xl px-4 py-3"
      style={{
        background: "rgba(255,59,48,0.06)",
        border: "1px solid rgba(255,59,48,0.20)",
      }}
    >
      <p className="text-[12px] font-bold text-rose-600">Couldn't analyse images</p>
      <p className="text-[11px] text-rose-500/80 mt-0.5">{message}</p>
    </motion.div>
  );
}

function EmptyState() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="rounded-2xl px-4 py-4 text-center"
      style={{
        background: "rgba(52,199,89,0.06)",
        border: "1px solid rgba(52,199,89,0.18)",
      }}
    >
      <p className="text-[20px]">✨</p>
      <p className="text-[12px] font-bold text-emerald-700 mt-1">
        No significant issues detected
      </p>
      <p className="text-[11px] text-emerald-600/80 mt-0.5">
        Your scalp looks healthy in these images.
      </p>
    </motion.div>
  );
}

// ----------------------------------------------------------------
// Issue Card
// ----------------------------------------------------------------

function IssueCard({
  issue,
  index,
  onClick,
}: {
  issue: HairIssue;
  index: number;
  onClick: () => void;
}) {
  const tint = SEVERITY_TINT[issue.severity];

  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06, duration: 0.32, ease: "easeOut" }}
      whileHover={{ y: -1, scale: 1.005 }}
      whileTap={{ scale: 0.985 }}
      className="text-left rounded-2xl px-3.5 py-3 flex items-start gap-3"
      style={{
        background: "#fff",
        border: "1px solid rgba(0,0,0,0.07)",
        boxShadow: "0 1px 2px rgba(0,0,0,0.03)",
      }}
    >
      <div
        className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center text-[18px]"
        style={{ background: tint.bg, border: `1px solid ${tint.ring}` }}
      >
        <span>{iconFor(issue.problem)}</span>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[14px] font-bold text-slate-800 leading-tight">
            {issue.problem}
          </span>
          <span
            className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md"
            style={{ background: tint.bg, color: tint.fg }}
          >
            {issue.severity}
          </span>
        </div>
        <p className="text-[11.5px] text-slate-500 leading-snug mt-1 line-clamp-2">
          {issue.explanation}
        </p>

        <div className="flex items-center gap-2 mt-2">
          <div
            className="flex-1 h-1.5 rounded-full overflow-hidden"
            style={{ background: "rgba(0,0,0,0.05)" }}
          >
            <motion.div
              className="h-full rounded-full"
              style={{ background: tint.fg }}
              initial={{ width: 0 }}
              animate={{ width: `${issue.confidence}%` }}
              transition={{ delay: 0.15 + index * 0.06, duration: 0.5 }}
            />
          </div>
          <span className="text-[10px] font-bold tracking-wide" style={{ color: tint.fg }}>
            {issue.confidence}%
          </span>
        </div>
      </div>

      <span className="text-slate-300 text-lg leading-none mt-1">›</span>
    </motion.button>
  );
}

// ----------------------------------------------------------------
// Click-through overlay with highlight
// ----------------------------------------------------------------

function IssueOverlay({
  issue,
  image,
  onClose,
}: {
  issue: HairIssue;
  image: AnalyzedImage;
  onClose: () => void;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const tint = SEVERITY_TINT[issue.severity];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const { x, y, radius } = issue.highlightRegion;
  const cxPct = `${Math.round(x * 100)}%`;
  const cyPct = `${Math.round(y * 100)}%`;
  const rPct = Math.max(8, Math.min(45, Math.round(radius * 100)));

  const overlayCircles = useMemo(
    () => [
      { delay: 0.0, scale: 1.0 },
      { delay: 0.4, scale: 1.4 },
      { delay: 0.8, scale: 1.8 },
    ],
    []
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[60] flex items-center justify-center px-4"
      style={{ background: "rgba(8,12,18,0.78)", backdropFilter: "blur(8px)" }}
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 20, scale: 0.96, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 12, scale: 0.97, opacity: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm rounded-3xl overflow-hidden"
        style={{
          background: "#0e1116",
          border: "1px solid rgba(255,255,255,0.08)",
          boxShadow: "0 30px 80px rgba(0,0,0,0.55)",
        }}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[18px]"
            style={{ background: tint.bg, border: `1px solid ${tint.ring}` }}
          >
            {iconFor(issue.problem)}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-bold text-white leading-tight truncate">
              {issue.problem}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span
                className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md"
                style={{ background: tint.bg, color: tint.fg }}
              >
                {issue.severity}
              </span>
              <span className="text-[10px] font-mono text-white/45">
                {issue.confidence}% confidence
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/70 hover:text-white"
            style={{ background: "rgba(255,255,255,0.06)" }}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Image with highlight */}
        <div
          className="relative w-full"
          style={{ aspectRatio: "4/3", background: "#000" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={image.dataUrl}
            alt={image.label}
            className="absolute inset-0 w-full h-full object-cover"
            onLoad={(e) => {
              const el = e.currentTarget;
              setImgSize({ w: el.naturalWidth, h: el.naturalHeight });
            }}
          />

          {/* Dim overlay everywhere except the focus circle */}
          <svg
            viewBox="0 0 100 75"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <defs>
              <mask id="focus-mask">
                <rect x="0" y="0" width="100" height="75" fill="white" />
                <motion.circle
                  cx={x * 100}
                  cy={y * 75}
                  initial={{ r: 0 }}
                  animate={{ r: (radius * 100) }}
                  transition={{ duration: 0.55, ease: "easeOut" }}
                  fill="black"
                />
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width="100"
              height="75"
              fill="rgba(0,0,0,0.55)"
              mask="url(#focus-mask)"
            />
          </svg>

          {/* Pulsing rings, sized in % so they scale with the image */}
          <div
            className="absolute pointer-events-none"
            style={{
              left: cxPct,
              top: cyPct,
              transform: "translate(-50%, -50%)",
              width: `${rPct * 2}%`,
              aspectRatio: "1 / 1",
            }}
          >
            {overlayCircles.map((c, i) => (
              <motion.span
                key={i}
                className="absolute inset-0 rounded-full"
                style={{
                  border: `2px solid ${tint.fg}`,
                  boxShadow: `0 0 22px ${tint.ring}`,
                }}
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: c.scale, opacity: [0, 0.85, 0] }}
                transition={{
                  duration: 2.0,
                  repeat: Infinity,
                  delay: c.delay,
                  ease: "easeOut",
                }}
              />
            ))}
            {/* Crosshair */}
            <motion.span
              className="absolute left-1/2 top-1/2 rounded-full"
              style={{
                width: 12,
                height: 12,
                marginLeft: -6,
                marginTop: -6,
                background: tint.fg,
                boxShadow: `0 0 16px ${tint.fg}`,
              }}
              initial={{ scale: 0 }}
              animate={{ scale: [0.9, 1.15, 0.9] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>

          {/* Corner brackets — medical scanner feel */}
          {[
            { pos: { top: 8,    left: 8 },    deg: 0 },
            { pos: { top: 8,    right: 8 },   deg: 90 },
            { pos: { bottom: 8, right: 8 },   deg: 180 },
            { pos: { bottom: 8, left: 8 },    deg: 270 },
          ].map((b, i) => (
            <span
              key={i}
              className="absolute pointer-events-none"
              style={{
                ...b.pos,
                width: 18,
                height: 18,
                borderTop: "2px solid rgba(255,255,255,0.55)",
                borderLeft: "2px solid rgba(255,255,255,0.55)",
                transform: `rotate(${b.deg}deg)`,
              }}
            />
          ))}

          {/* Image label */}
          <div className="absolute top-2 left-2 text-[9px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md text-white/85"
               style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}>
            {image.label} · #{issue.affectedImage + 1}
          </div>
          {imgSize.w > 0 && (
            <div className="absolute bottom-2 right-2 text-[9px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-md text-white/70"
                 style={{ background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}>
              {imgSize.w}×{imgSize.h}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="px-4 py-4 flex flex-col gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">
              What we see
            </p>
            <p className="text-[13px] text-white/85 leading-relaxed mt-1">
              {issue.explanation}
            </p>
          </div>

          <div
            className="rounded-2xl px-3 py-3"
            style={{
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.07)",
            }}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider"
               style={{ color: tint.fg }}>
              Recommendation
            </p>
            <p className="text-[13px] text-white/90 leading-relaxed mt-1">
              {issue.recommendation}
            </p>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}