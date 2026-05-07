"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { QUIZ_STEPS, NORWOOD_STAGES } from "@/data/quizSteps";
import type { Answers, SelectOption, AnalysisResult } from "@/types/quiz";
import type { CapturedScanImage } from "@/lib";

import ProgressBar  from "./ProgressBar";
import QuizHeader   from "./QuizHeader";
import OptionButton from "./OptionButton";
import StageCard    from "./StageCard";
import NavButtons   from "./NavButtons";
import Disclaimer   from "./Disclaimer";
import AIResult     from "./AIResult";
import ScannerStep  from "../scanner/Scannerpage";

// ── Constants ─────────────────────────────────────────────────────────────────
const COOLDOWN_DAYS   = 90;
const CONTACT_STEP_ID = "contact";
const SCANNER_STEP_ID = "scanner";
const LOGO_URL        = "https://res.cloudinary.com/daxjhteb5/image/upload/v1776740481/logomark_ycue4d.png";

const CONTACT_STEP = {
  id:     CONTACT_STEP_ID,
  title:  "Let's get started",
  sub:    "Enter your details to receive your personalised hair plan.",
  type:   "text2" as const,
  fields: ["Email Address", "Phone Number"],
  keys:   ["email", "phone"],
};

const SCANNER_STEP = {
  id:    SCANNER_STEP_ID,
  title: "Scalp Analysis",
  sub:   "Let's take a closer look at your scalp to personalise your plan.",
  type:  "scanner" as const,
};

const ALL_STEPS   = [CONTACT_STEP, SCANNER_STEP, ...QUIZ_STEPS];
const TOTAL_STEPS = ALL_STEPS.length;

// ── Helper functions ──────────────────────────────────────────────────────────
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidPhone(phone: string): boolean {
  return /^\d{10}$/.test(phone);
}

function getOptionLabel(o: string | SelectOption): string {
  return typeof o === "string" ? o : o.label;
}
function getOptionTag(o: string | SelectOption): string | undefined {
  return typeof o === "string" ? undefined : o.tag;
}
function isOptionDisabled(o: string | SelectOption): boolean {
  return typeof o === "string" ? false : !!o.disabled;
}

function isStepComplete(
  step: (typeof ALL_STEPS)[number],
  answers: Answers,
  contactInfo: { email: string; phone: string }
): boolean {
  if (step.type === "text2") {
    if (step.id === CONTACT_STEP_ID) {
      return isValidEmail(contactInfo.email) && isValidPhone(contactInfo.phone);
    }
    return !!(
      (step as any).keys &&
      answers[(step as any).keys[0]] &&
      String(answers[(step as any).keys[0]]).trim() &&
      answers[(step as any).keys[1]] &&
      String(answers[(step as any).keys[1]]).trim()
    );
  }
  if (step.type === "scanner") return true;
  if (step.type === "stages") return answers[(step as any).key!] !== undefined;
  if (step.type === "multi") {
    const v = answers[(step as any).key!];
    return Array.isArray(v) && v.length > 0;
  }
  return !!(step as any).key && !!answers[(step as any).key!];
}

function timeAgo(dateStr: string): string {
  const diff  = Date.now() - new Date(dateStr).getTime();
  const mins  = Math.floor(diff / 60_000);
  const hours = Math.floor(diff / 3_600_000);
  const days  = Math.floor(diff / 86_400_000);
  if (days  >= 1) return `${days} day${days !== 1 ? "s" : ""} ago`;
  if (hours >= 1) return `${hours} hour${hours !== 1 ? "s" : ""} ago`;
  return `${Math.max(1, mins)} minute${mins !== 1 ? "s" : ""} ago`;
}

function daysRemaining(dateStr: string): number {
  const elapsed = Math.floor((Date.now() - new Date(dateStr).getTime()) / 86_400_000);
  return Math.max(0, COOLDOWN_DAYS - elapsed);
}

// ── Sub-components ────────────────────────────────────────────────────────────
function FieldError({ message }: { message: string }) {
  return (
    <p className="text-[13px] text-red-500 px-2 flex items-center gap-1 mt-1">
      <svg viewBox="0 0 16 16" fill="none" className="w-3.5 h-3.5 flex-shrink-0">
        <circle cx="8" cy="8" r="7" stroke="#ef4444" strokeWidth="1.5" />
        <path d="M8 5v3.5M8 11h.01" stroke="#ef4444" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {message}
    </p>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label="Go back"
      className="flex-shrink-0 w-14 h-14 rounded-2xl border-2 border-[#e5e5e0] bg-white
        flex items-center justify-center hover:bg-[#f0f0ed] transition-all duration-200 active:scale-[0.98]"
    >
      <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5">
        <path d="M15 18l-6-6 6-6" stroke="#111111" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

function LoadingScreen() {
  const messages = [
    "Analysing your hair profile…",
    "Applying clinical decision rules…",
    "Matching treatment catalogue…",
    "Generating your personalised plan…",
  ];
  const [idx] = useState(0);
  return (
    <div className="min-h-screen bg-[#fafaf8] flex flex-col items-center justify-center px-6 text-center">
      <div className="w-20 h-20 rounded-full bg-[#eef4eb] flex items-center justify-center mb-8 animate-pulse">
        <img src={LOGO_URL} alt="Logo" className="w-10 h-10 object-contain" />
      </div>
      <h2 className="text-2xl font-semibold text-[#111111] mb-3">Preparing Your Report</h2>
      <p className="text-[15px] text-[#888880] mb-8">{messages[idx]}</p>
      <div className="flex gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="w-2 h-2 rounded-full bg-[#3a6b2c] animate-bounce"
            style={{ animationDelay: `${i * 0.18}s` }} />
        ))}
      </div>
    </div>
  );
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="min-h-screen bg-[#fafaf8] flex flex-col items-center justify-center px-6 text-center max-w-md mx-auto">
      <div className="w-16 h-16 rounded-full bg-[#fdecea] flex items-center justify-center mb-6">
        <svg viewBox="0 0 24 24" fill="none" className="w-8 h-8">
          <path d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
            stroke="#c0392b" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
      <h2 className="text-2xl font-semibold text-[#111111] mb-3">Something went wrong</h2>
      <p className="text-[14px] text-[#888880] mb-8 leading-relaxed">{message}</p>
      <button onClick={onRetry}
        className="bg-[#111111] text-white font-semibold text-[16px] px-8 py-4 rounded-2xl hover:bg-[#222] transition-colors">
        Try Again
      </button>
    </div>
  );
}

function BlockedScreen({ createdAt, onBack }: { createdAt: string; onBack: () => void }) {
  const ago       = timeAgo(createdAt);
  const remaining = daysRemaining(createdAt);
  const [uploadState, setUploadState] = useState<"idle" | "uploading" | "error">("idle");
  const [uploadError, setUploadError] = useState("");

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf") { setUploadError("Please upload a valid PDF file."); return; }
    setUploadState("uploading");
    setUploadError("");
    try {
      const formData = new FormData();
      formData.append("pdf", file);
      const res  = await fetch("https://api.radiance360.shop/api/lookup-prescription/", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok || !data.checkout_link) throw new Error(data.detail || "Could not find your prescription. Please try again.");
      window.location.href = data.checkout_link;
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setUploadState("error");
    }
  };

  return (
    <div className="min-h-screen bg-[#fafaf8] flex flex-col items-center justify-center px-6 text-center max-w-md mx-auto">
      <div className="w-full flex justify-start mb-6">
        <button onClick={onBack}
          className="flex items-center gap-2 text-[#555550] hover:text-[#111111] transition-colors duration-200 group">
          <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 group-hover:-translate-x-1 transition-transform duration-200">
            <path d="M15 18l-6-6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-[15px] font-medium">Start New Analysis</span>
        </button>
      </div>
      <div className="w-20 h-20 rounded-full bg-[#fff8e6] flex items-center justify-center mb-8">
        <svg viewBox="0 0 40 40" fill="none" className="w-10 h-10">
          <circle cx="20" cy="20" r="16" stroke="#c9860a" strokeWidth="2.5" />
          <path d="M20 12v9" stroke="#c9860a" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="20" cy="27" r="1.5" fill="#c9860a" />
        </svg>
      </div>
      <h2 className="text-[28px] font-semibold text-[#111111] leading-tight mb-3">
        You already completed the Analysis
      </h2>
      <p className="text-[16px] text-[#555550] mb-1">
        Submitted <span className="font-semibold text-[#111111]">{ago}</span>
      </p>
      <div className="w-12 h-[2px] bg-[#e5e5e0] rounded my-6" />
      <div className="bg-[#fff8e6] border border-[#f5d97a] rounded-2xl px-6 py-5 mb-8 text-left w-full max-w-sm">
        <p className="text-[12px] font-semibold text-[#c9860a] uppercase tracking-wider mb-2">Cooldown active</p>
        <p className="text-[15px] text-[#111111] leading-relaxed">
          Please try again after{" "}
          <span className="font-semibold">{remaining} day{remaining !== 1 ? "s" : ""}</span>{" "}
          — your {COOLDOWN_DAYS}-day treatment dose started {ago}.
        </p>
      </div>
      <div className="w-full max-w-sm">
        <p className="text-[14px] text-[#555550] mb-4 leading-relaxed">
          Already have a prescription? Upload it to get the best products matched to your diagnosis.
        </p>
        <input type="file" accept="application/pdf" id="prescription-upload" className="hidden"
          onChange={handleFileChange} disabled={uploadState === "uploading"} />
        <label htmlFor="prescription-upload"
          className={`w-full flex items-center justify-center gap-3 py-5 px-6 rounded-2xl border-2 font-semibold text-[16px] cursor-pointer transition-all duration-200
            ${uploadState === "uploading"
              ? "bg-[#f0f0ed] border-[#d5d5cf] text-[#aaaaaa] cursor-not-allowed"
              : "bg-[#111111] border-[#111111] text-white hover:bg-[#222] active:scale-[0.99]"}`}>
          {uploadState === "uploading" ? (
            <><div className="w-5 h-5 border-2 border-[#aaaaaa] border-t-transparent rounded-full animate-spin" />Uploading…</>
          ) : (
            <>
              <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 flex-shrink-0">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M14 2v6h6M12 18v-6M9 15l3-3 3 3" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Upload Prescription PDF
            </>
          )}
        </label>
        {uploadError && <p className="text-[13px] text-red-500 mt-3 text-center leading-relaxed">{uploadError}</p>}
      </div>
    </div>
  );
}

// ── Font loader ───────────────────────────────────────────────────────────────
function FontLoader() {
  useEffect(() => {
    if (!document.querySelector("#google-fonts-manrope-poppins")) {
      const link  = document.createElement("link");
      link.id     = "google-fonts-manrope-poppins";
      link.href   = "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Poppins:wght@400;500;600;700&display=swap";
      link.rel    = "stylesheet";
      document.head.appendChild(link);
    }
  }, []);
  return null;
}

function FontWrapper({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FontLoader />
      <div style={{ fontFamily: "'Manrope', 'Poppins', sans-serif" }}>
        <style jsx global>{`
          * { font-family: 'Manrope', 'Poppins', sans-serif !important; }
          h1, h2, h3, h4, .heading, [class*="font-serif"] { font-family: 'Poppins', 'Manrope', sans-serif !important; }
          input, button, textarea, select { font-family: 'Manrope', 'Poppins', sans-serif !important; }
        `}</style>
        {children}
      </div>
    </>
  );
}

// ── App state ─────────────────────────────────────────────────────────────────
type AppState = "quiz" | "checking" | "blocked" | "loading" | "result" | "error";

// ── Main Component ────────────────────────────────────────────────────────────
export default function HairQuiz() {
  const [current,      setCurrent]      = useState(0);
  const [answers,      setAnswers]      = useState<Answers>({});
  const [contactInfo,  setContactInfo]  = useState({ email: "", phone: "" });
  const [appState,     setAppState]     = useState<AppState>("quiz");
  const [result,       setResult]       = useState<AnalysisResult | null>(null);
  const [errorMsg,     setErrorMsg]     = useState("");
  const [blockedAt,    setBlockedAt]    = useState("");
  const [animKey,      setAnimKey]      = useState(0);
  const [contactError, setContactError] = useState("");
  const [emailError,   setEmailError]   = useState("");
  const [phoneError,   setPhoneError]   = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [phoneTouched, setPhoneTouched] = useState(false);

  // ── Scanner images — persisted across quiz steps ──────────────────────────
  // Stored as a ref so mutations never cause re-renders during scanning,
  // and also mirrored to state so submit() always reads the latest value.
  const scanImagesRef = useRef<CapturedScanImage[]>([]);
  const [scanImages, setScanImages] = useState<CapturedScanImage[]>([]);

  const step     = ALL_STEPS[current];
  const complete = isStepComplete(step, answers, contactInfo);

  const animate = useCallback(() => {
    setAnimKey((k) => k + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const advance = useCallback(() => {
    animate();
    setCurrent((c) => c + 1);
  }, [animate]);

  const goBack = useCallback(() => {
    if (current > 0) { animate(); setCurrent((c) => c - 1); }
  }, [current, animate]);

  // ── Called by ScannerStep when scan finishes ──────────────────────────────
  const handleScanComplete = useCallback(async (images: CapturedScanImage[]) => {
    console.log(
      `[HairQuiz] handleScanComplete called with ${images.length} images`,
      images.map((img, i) => ({
        index: i,
        instruction: img.instruction,
        label: img.label,
        isBestFrame: img.isBestFrame,
        hasDataUrl: typeof img.dataUrl === "string" && img.dataUrl.startsWith("data:image/"),
        dataUrlLength: img.dataUrl?.length ?? 0,
        dataUrlPrefix: img.dataUrl?.slice(0, 30) ?? "(empty)",
        hasBlob: img.blob instanceof Blob,
        blobSize: img.blob?.size ?? 0,
      }))
    );

    // ── Ensure every image has a valid dataUrl ──────────────────────────────
    // The scanner orchestrator sets dataUrl via canvas.toDataURL(), but in some
    // cases (async timing, memory pressure) the string may be empty.
    // Fall back to converting the blob if available.
    const ensureDataUrl = (img: CapturedScanImage): Promise<CapturedScanImage> =>
      new Promise((resolve) => {
        const valid =
          typeof img.dataUrl === "string" && img.dataUrl.startsWith("data:image/");
        if (valid) { resolve(img); return; }

        // Try reading from blob
        if (img.blob instanceof Blob && img.blob.size > 0) {
          const reader = new FileReader();
          reader.onload = () => {
            const result = reader.result as string;
            console.log(`[HairQuiz] recovered dataUrl from blob for step ${img.instruction}, length=${result.length}`);
            resolve({ ...img, dataUrl: result });
          };
          reader.onerror = () => {
            console.warn(`[HairQuiz] FileReader failed for step ${img.instruction}`);
            resolve(img);
          };
          reader.readAsDataURL(img.blob);
        } else {
          console.warn(`[HairQuiz] No blob or dataUrl for step ${img.instruction} — skipping`);
          resolve(img);
        }
      });

    const healed = await Promise.all(images.map(ensureDataUrl));
    const valid  = healed.filter(
      (img) => typeof img.dataUrl === "string" && img.dataUrl.startsWith("data:image/")
    );

    console.log(
      `[HairQuiz] after healing: ${valid.length}/${images.length} images have valid dataUrl`
    );

    scanImagesRef.current = valid;
    setScanImages(valid);

    console.log(
      `[HairQuiz] ✅ scanImagesRef.current set to ${valid.length} images — calling advance()`,
      valid.map((img, i) => ({
        i,
        instruction: img.instruction,
        dataUrlLen: img.dataUrl?.length ?? 0,
        dataUrlPrefix: img.dataUrl?.slice(0, 50) ?? "(empty)",
        isBestFrame: img.isBestFrame,
      }))
    );

    // Use a tiny timeout so React flushes the setScanImages state update
    // BEFORE we advance to the next step (which unmounts the scanner and
    // mounts AIResult). Without this, scanImages state may still be []
    // on the first render of AIResult.
    setTimeout(() => {
      console.log(
        `[HairQuiz] advance() firing — scanImagesRef has ${scanImagesRef.current.length} images`
      );
      advance();
    }, 50);
  }, [advance]);

  // ── Build image payload for Gemini ───────────────────────────────────────
  /**
   * Converts CapturedScanImage[] → the shape /api/analyze expects:
   *   { dataUrl, label, instruction }[]
   *
   * The route.ts already filters by `data:image/` prefix, so we just need
   * to pass the dataUrl strings through.  We pick the 6 best frames:
   * primary (isBestFrame=true) first, then secondary shots.
   */
  function buildImagePayload(images: CapturedScanImage[]) {
    const ANGLE_LABELS: Record<string, string> = {
      scalp_top:   "Crown",
      scalp_left:  "Left Side",
      scalp_right: "Right Side",
    };

    // Sort: primary shots first, then secondary
    const sorted = [...images].sort((a, b) => {
      if (a.isBestFrame && !b.isBestFrame) return -1;
      if (!a.isBestFrame && b.isBestFrame) return 1;
      return 0;
    });

    return sorted.map((img) => ({
      dataUrl:     img.dataUrl,
      label:       ANGLE_LABELS[img.instruction] ?? img.label ?? img.instruction,
      instruction: img.instruction,
    }));
  }

  // ── Scalp issues returned from /api/analyze ──────────────────────────────
  const [scalpIssues, setScalpIssues] = useState<any[]>([]);

  // ── Submit — sends quiz answers + scan images to /api/analyze ────────────
  const submit = useCallback(
    async (finalAnswers: Answers) => {
      setAppState("loading");
      window.scrollTo({ top: 0, behavior: "smooth" });

      const imgs = scanImagesRef.current;
      console.log(
        `[HairQuiz] submit() called. scanImagesRef has ${imgs.length} images,`,
        `scanImages state has ${scanImages.length} images`
      );

      try {
        const res  = await fetch("/api/analyze", {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({
            answers:  finalAnswers,
            email:    contactInfo.email,
            phone:    `92${contactInfo.phone}`,
            // ✅ pass images so /api/analyze can run scalp analysis
            images:   imgs.length > 0 ? buildImagePayload(imgs) : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || "Analysis failed.");
        setResult(data.result);
        // ✅ store scalpIssues returned by the server
        setScalpIssues(data.scalpIssues ?? []);
        setAppState("result");
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : "Unknown error.");
        setAppState("error");
      }
    },
    [contactInfo, scanImages.length]
  );

  const checkContactAndAdvance = useCallback(async () => {
    setContactError("");
    setAppState("checking");
    try {
      const res  = await fetch("/api/check-contact", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ email: contactInfo.email, phone: contactInfo.phone }),
      });
      const data = await res.json();
      if (data.blocked) {
        setBlockedAt(data.createdAt);
        setAppState("blocked");
        return;
      }
      setAppState("quiz");
      advance();
    } catch {
      setContactError("Could not verify your details. Please try again.");
      setAppState("quiz");
    }
  }, [contactInfo, advance]);

  const goNext = useCallback(() => {
    if (step.id === CONTACT_STEP_ID) {
      setEmailTouched(true);
      setPhoneTouched(true);
      const eErr = !contactInfo.email.trim()
        ? "Email address is required."
        : !isValidEmail(contactInfo.email)
        ? "Please enter a valid email address (e.g. name@example.com)."
        : "";
      const pErr = !contactInfo.phone.trim()
        ? "Phone number is required."
        : contactInfo.phone.length !== 10
        ? `Phone number must be exactly 10 digits (${contactInfo.phone.length}/10 entered).`
        : "";
      setEmailError(eErr);
      setPhoneError(pErr);
      if (eErr || pErr) return;
      checkContactAndAdvance();
      return;
    }

    // Scanner step advances ONLY via its own onComplete callback — never via Next button
    if (step.id === SCANNER_STEP_ID) {
      console.warn("[HairQuiz] goNext called on scanner step — ignoring, scanner controls its own advance");
      return;
    }

    if (current < TOTAL_STEPS - 1) {
      advance();
    } else {
      submit(answers);
    }
  }, [step, current, advance, submit, answers, checkContactAndAdvance, contactInfo]);

  const setSingle = useCallback(
    (key: string, value: string, autoAdvance?: boolean) => {
      const updated = { ...answers, [key]: value };
      setAnswers(updated);
      if (autoAdvance) {
        setTimeout(() => {
          animate();
          setCurrent((c) => {
            const next = c + 1;
            if (next >= TOTAL_STEPS) { submit(updated); return c; }
            return next;
          });
        }, 260);
      }
    },
    [answers, submit, animate]
  );

  const setMulti = useCallback((key: string, value: string) => {
    setAnswers((a) => {
      const prev = (a[key] as string[]) ?? [];
      let next: string[];
      if (value === "None") {
        next = prev.includes("None") ? [] : ["None"];
      } else {
        const wo = prev.filter((v) => v !== "None");
        next = wo.includes(value) ? wo.filter((v) => v !== value) : [...wo, value];
      }
      return { ...a, [key]: next };
    });
  }, []);

  const setTextField = useCallback((key: string, value: string) => {
    setAnswers((a) => ({ ...a, [key]: value }));
  }, []);

  const setContactField = useCallback((key: "email" | "phone", value: string) => {
    setContactInfo((prev) => ({ ...prev, [key]: value }));
    setContactError("");
    if (key === "email") {
      setEmailTouched(true);
      if (!value.trim()) setEmailError("Email address is required.");
      else if (!isValidEmail(value)) setEmailError("Please enter a valid email address (e.g. name@example.com).");
      else setEmailError("");
    }
    if (key === "phone") {
      setPhoneTouched(true);
      if (!value) setPhoneError("Phone number is required.");
      else if (value.length < 10) setPhoneError(`${value.length}/10 digits entered — must be exactly 10.`);
      else setPhoneError("");
    }
  }, []);

  const setStage = useCallback((key: string, value: number) => {
    setAnswers((a) => ({ ...a, [key]: value }));
  }, []);

  const restart = () => {
    setCurrent(0);
    setAnswers({});
    setContactInfo({ email: "", phone: "" });
    setResult(null);
    setErrorMsg("");
    setBlockedAt("");
    setContactError("");
    setEmailError("");
    setPhoneError("");
    setEmailTouched(false);
    setPhoneTouched(false);
    scanImagesRef.current = [];
    setScanImages([]);
    setScalpIssues([]);
    setAppState("quiz");
    animate();
  };

  // ── Full-screen states ──────────────────────────────────────────────────────
  if (appState === "checking" || appState === "loading") return <FontWrapper><LoadingScreen /></FontWrapper>;
  if (appState === "error")   return <FontWrapper><ErrorScreen message={errorMsg} onRetry={() => setAppState("quiz")} /></FontWrapper>;
  if (appState === "blocked") return <FontWrapper><BlockedScreen createdAt={blockedAt} onBack={restart} /></FontWrapper>;

  if (appState === "result" && result) {
    return (
      <FontWrapper>
        <div className="min-h-screen bg-[#fafaf8]">
          <div className="w-full h-[3px] bg-[#3a6b2c]" />
          <div className="flex items-center gap-4 w-full max-w-2xl mx-auto px-6 pt-8 pb-6">
            <div className="w-14 h-14 rounded-full bg-[#e8ede5] flex items-center justify-center flex-shrink-0">
              <img src={LOGO_URL} alt="Logo" className="w-8 h-8 object-contain" />
            </div>
            <p className="text-xs font-semibold text-[#888880] tracking-widest uppercase">Your Plan</p>
          </div>
          <AIResult
            result={result}
            onRestart={restart}
            email={contactInfo.email}
            answers={answers}
            phone={contactInfo.phone}
            scanImages={scanImages}
            scalpIssues={scalpIssues}
          />
        </div>
      </FontWrapper>
    );
  }

  // ── Quiz shell ──────────────────────────────────────────────────────────────
  return (
    <FontWrapper>
      <div className="min-h-screen bg-[#fafaf8] flex flex-col">
        <ProgressBar current={current} total={TOTAL_STEPS} />
        <QuizHeader current={current} total={TOTAL_STEPS} />

        <main className="flex-1 w-full max-w-2xl mx-auto px-6 mt-8 pb-16">
          <div key={animKey} className="animate-[fadeUp_0.35s_cubic-bezier(0.4,0,0.2,1)]">

            {/* ── Step title + subtitle ───────────────────────────────────── */}
            <h1 className="text-[clamp(26px,5vw,38px)] font-semibold text-[#111111] leading-[1.15] mb-3">
              {step.title}
            </h1>
            {step.sub
              ? <p className="text-[14px] text-[#888880] leading-relaxed mb-8">{step.sub}</p>
              : <div className="mb-8" />
            }

            {/* ── SCANNER STEP ─────────────────────────────────────────────── */}
            {step.type === "scanner" && (
              <ScannerStep
                onComplete={handleScanComplete}
                onBack={goBack}
              />
            )}

            {/* ── CONTACT STEP ─────────────────────────────────────────────── */}
            {step.type === "text2" && (step as any).fields && (step as any).keys && (
              <>
                <div className="flex flex-col gap-4 mb-2">
                  {(step as any).fields.map((field: string, i: number) => {
                    const isContact = step.id === CONTACT_STEP_ID;
                    const fieldKey  = (step as any).keys[i] as "email" | "phone";
                    const value     = isContact
                      ? contactInfo[fieldKey] ?? ""
                      : ((answers[(step as any).keys[i]] as string) ?? "");

                    if (isContact && fieldKey === "phone") {
                      const hasError = phoneTouched && !!phoneError;
                      return (
                        <div key={field}>
                          <div className={`w-full flex items-center bg-[#f0f0ed] border-2 rounded-2xl
                              px-6 py-5 gap-3 transition-all duration-200
                              ${hasError ? "border-red-400 bg-[#fff5f5]" : "border-transparent focus-within:border-[#3a6b2c] focus-within:bg-white"}`}>
                            <span className="text-[17px] text-[#111111] font-medium select-none flex-shrink-0">+92</span>
                            <div className="w-[1.5px] h-6 bg-[#cccccc] flex-shrink-0" />
                            <input
                              type="tel"
                              placeholder="3001234567"
                              value={value}
                              maxLength={10}
                              onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, "").slice(0, 10);
                                setContactField("phone", digits);
                              }}
                              className="flex-1 bg-transparent outline-none text-[17px] text-[#111111] placeholder-[#aaaaaa]"
                            />
                            <span className={`text-[13px] flex-shrink-0 font-medium tabular-nums transition-colors
                                ${value.length === 10 ? "text-[#3a6b2c]" : hasError ? "text-red-400" : "text-[#aaaaaa]"}`}>
                              {value.length}/10
                            </span>
                          </div>
                          {hasError && <FieldError message={phoneError} />}
                        </div>
                      );
                    }

                    if (isContact && fieldKey === "email") {
                      const hasError = emailTouched && !!emailError;
                      return (
                        <div key={field}>
                          <input
                            type="email"
                            placeholder="Email Address"
                            value={value}
                            onChange={(e) => setContactField("email", e.target.value)}
                            onBlur={() => {
                              setEmailTouched(true);
                              if (!contactInfo.email.trim()) setEmailError("Email address is required.");
                              else if (!isValidEmail(contactInfo.email)) setEmailError("Please enter a valid email address (e.g. name@example.com).");
                              else setEmailError("");
                            }}
                            className={`w-full bg-[#f0f0ed] border-2 rounded-2xl px-6 py-5
                              text-[17px] text-[#111111] placeholder-[#aaaaaa] outline-none
                              transition-all duration-200
                              ${hasError ? "border-red-400 bg-[#fff5f5]" : "border-transparent focus:border-[#3a6b2c] focus:bg-white"}`}
                          />
                          {hasError && <FieldError message={emailError} />}
                        </div>
                      );
                    }

                    return (
                      <input
                        key={field}
                        type="text"
                        placeholder={field}
                        value={value}
                        onChange={(e) => setTextField((step as any).keys[i], e.target.value)}
                        className="w-full bg-[#f0f0ed] border-2 border-transparent rounded-2xl px-6 py-5
                          text-[17px] text-[#111111] placeholder-[#aaaaaa] outline-none
                          focus:border-[#3a6b2c] focus:bg-white transition-all duration-200"
                      />
                    );
                  })}
                </div>

                {contactError && <p className="text-[13px] text-red-500 mt-3 px-1">{contactError}</p>}

                <div className="mt-7 flex gap-3">
                  {current > 0 && <BackButton onClick={goBack} />}
                  <button
                    onClick={goNext}
                    disabled={!complete}
                    className="flex-1 bg-[#111111] hover:bg-[#222] disabled:bg-[#cccccc] disabled:cursor-not-allowed
                      text-white font-semibold text-[17px] py-5 px-7 rounded-2xl transition-all duration-200 active:scale-[0.99]"
                  >
                    Continue
                  </button>
                </div>
              </>
            )}

            {/* ── SINGLE CHOICE ─────────────────────────────────────────────── */}
            {step.type === "single" && (step as any).options && (step as any).key && (
              <>
                <div className="flex flex-col gap-3">
                  {(step as any).options.map((o: string | SelectOption) => {
                    const label = getOptionLabel(o);
                    const tag   = getOptionTag(o);
                    const dis   = isOptionDisabled(o);
                    return (
                      <OptionButton
                        key={label}
                        label={label}
                        tag={tag}
                        disabled={dis}
                        selected={answers[(step as any).key!] === label}
                        onClick={() => setSingle((step as any).key!, label, (step as any).autoAdvance && !dis)}
                      />
                    );
                  })}
                </div>
                <NavButtons onBack={goBack} onNext={goNext} canNext={complete} showBack={current > 0} />
              </>
            )}

            {/* ── STAGES ───────────────────────────────────────────────────── */}
            {step.type === "stages" && (step as any).key && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  {NORWOOD_STAGES.map((s) => (
                    <StageCard
                      key={s.n}
                      stage={s}
                      selected={answers[(step as any).key!] === s.n}
                      onClick={() => setStage((step as any).key!, s.n)}
                    />
                  ))}
                </div>
                <NavButtons onBack={goBack} onNext={goNext} canNext={complete} showBack={current > 0} />
              </>
            )}

            {/* ── MULTI CHOICE ─────────────────────────────────────────────── */}
            {step.type === "multi" && (step as any).options && (step as any).key && (
              <>
                <p className="text-[12px] font-semibold text-[#888880] tracking-wider uppercase mb-4">Select all that apply</p>
                <div className="flex flex-col gap-3">
                  {(step as any).options.map((o: string | SelectOption) => {
                    const label = getOptionLabel(o);
                    const sel   = ((answers[(step as any).key!] as string[]) ?? []).includes(label);
                    return (
                      <button
                        key={label}
                        onClick={() => setMulti((step as any).key!, label)}
                        className={`w-full flex items-center gap-4 px-6 py-5 rounded-2xl text-left text-[17px] border-2 transition-all duration-200
                          ${sel
                            ? "bg-[#eef4eb] border-[#3a6b2c] text-[#3a6b2c] font-medium"
                            : "bg-[#f0f0ed] border-transparent text-[#111111] hover:bg-[#e4e4e0]"}`}
                      >
                        <span className={`w-[22px] h-[22px] rounded-md border-2 flex-shrink-0 flex items-center justify-center transition-all duration-200
                            ${sel ? "border-[#3a6b2c] bg-[#3a6b2c]" : "border-[#d5d5cf]"}`}>
                          {sel && (
                            <svg viewBox="0 0 12 10" fill="none" className="w-3 h-3">
                              <path d="M1 5l3.5 3.5L11 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </span>
                        {label}
                      </button>
                    );
                  })}
                </div>
                <NavButtons
                  onBack={goBack}
                  onNext={goNext}
                  canNext={complete}
                  showBack={current > 0}
                  nextLabel="Generate My Plan"
                />
              </>
            )}

            <Disclaimer />
          </div>
        </main>
      </div>
    </FontWrapper>
  );
}