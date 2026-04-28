"use client";

import { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";

// ── Types ──────────────────────────────────────────────────────
interface DoctorConsultationProps {
  email: string;
  patientName: string;
  onClose: () => void;
}

type BookingStep = "day" | "slot" | "confirm" | "success";
type DayOption  = "today" | "tomorrow";

// ── Time Slots ─────────────────────────────────────────────────
const TIME_SLOTS = [
  { label: "9:00AM",   hour: 9,  minute: 0  },
  { label: "9:30AM",   hour: 9,  minute: 30 },
  { label: "10:00AM",  hour: 10, minute: 0  },
  { label: "10:30AM",  hour: 10, minute: 30 },
  { label: "11:00AM",  hour: 11, minute: 0  },
  { label: "11:30AM",  hour: 11, minute: 30 },
  { label: "12:00PM",  hour: 12, minute: 0  },
  { label: "12:30PM",  hour: 12, minute: 30 },
  { label: "1:00PM",   hour: 13, minute: 0  },
  { label: "1:30PM",   hour: 13, minute: 30 },
  { label: "2:00PM",   hour: 14, minute: 0  },
  { label: "2:30PM",   hour: 14, minute: 30 },
  { label: "3:00PM",   hour: 15, minute: 0  },
  { label: "3:30PM",   hour: 15, minute: 30 },
  { label: "4:00PM",   hour: 16, minute: 0  },
  { label: "4:30PM",   hour: 16, minute: 30 },
  { label: "5:00PM",   hour: 17, minute: 0  },
];

function formatDisplayDate(day: DayOption): string {
  const now  = new Date();
  const date = day === "tomorrow"
    ? new Date(now.getTime() + 86_400_000)
    : now;
  return date.toLocaleDateString("en-PK", {
    weekday: "long",
    month:   "long",
    day:     "numeric",
    timeZone: "Asia/Karachi",
  });
}

// ── Step Indicator ─────────────────────────────────────────────
function StepDot({ active, done }: { active: boolean; done: boolean }) {
  return (
    <div
      className={`w-2 h-2 rounded-full transition-all duration-300 ${
        done   ? "bg-[#3a6b2c]" :
        active ? "bg-[#3a6b2c] scale-125" :
                 "bg-[#d5d5cf]"
      }`}
    />
  );
}

// ── Font Loader (runtime, avoids build-time fetch) ────────────
function FontLoader() {
  useEffect(() => {
    // Add Google Fonts link only once
    if (!document.querySelector('#google-fonts-manrope-poppins')) {
      const link = document.createElement('link');
      link.id = 'google-fonts-manrope-poppins';
      link.href = 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Poppins:wght@400;500;600;700&display=swap';
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
  }, []);
  return null;
}

// ── Font wrapper to enforce Manrope & Poppins only ────────────
function FontWrapper({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FontLoader />
      <div style={{ fontFamily: "'Manrope', 'Poppins', sans-serif" }}>
        <style jsx global>{`
          /* Force all text to use Manrope or Poppins, no other fonts */
          * {
            font-family: 'Manrope', 'Poppins', sans-serif !important;
          }
          h1, h2, h3, h4, .heading, [class*="font-serif"] {
            font-family: 'Poppins', 'Manrope', sans-serif !important;
          }
          input, button, textarea, select {
            font-family: 'Manrope', 'Poppins', sans-serif !important;
          }
        `}</style>
        {children}
      </div>
    </>
  );
}

// ── Main Component ─────────────────────────────────────────────
export default function DoctorConsultation({
  email,
  patientName,
  onClose,
}: DoctorConsultationProps) {
  const router = useRouter();
  const [step,        setStep]        = useState<BookingStep>("day");
  const [selectedDay, setSelectedDay] = useState<DayOption | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<{ label: string; hour: number; minute: number } | null>(null);
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState("");

  // Filter out past slots when today is chosen
  const availableSlots = useMemo(() => {
    if (selectedDay !== "today") return TIME_SLOTS;
    const now = new Date();
    const nowHour = now.getHours();
    const nowMinute = now.getMinutes();
    
    return TIME_SLOTS.filter((s) => {
      // Slot must be at least 1.5 hours in the future
      if (s.hour > nowHour + 1) return true;
      if (s.hour === nowHour + 1) return s.minute > nowMinute;
      return false;
    });
  }, [selectedDay]);

  const stepIndex = { day: 0, slot: 1, confirm: 2, success: 3 }[step];

  const handleDaySelect = (day: DayOption) => {
    setSelectedDay(day);
    setSelectedSlot(null);
    setStep("slot");
  };

  const handleSlotSelect = (slot: { label: string; hour: number; minute: number }) => {
    setSelectedSlot(slot);
    setStep("confirm");
  };

  const handleSchedule = async () => {
    if (!selectedSlot) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("https://api.radiance360.shop/api/shopify-slot-checkout/", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slot: selectedSlot.label,
        }),
      });
      const data = await res.json(); 
      console.log("data",data)
      
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to create checkout.");
      }
      
      if (data.checkout_url) {
        window.location.href = data.checkout_url;
      } else {
        throw new Error("No checkout URL received.");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setLoading(false);
    }
  };

  return (
    <FontWrapper>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm px-0 sm:px-4"
        onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        {/* Sheet / Modal */}
        <div className="relative w-full sm:max-w-md bg-[#fafaf8] sm:rounded-3xl rounded-t-3xl shadow-2xl overflow-hidden animate-[slideUp_0.35s_cubic-bezier(0.4,0,0.2,1)]">

          {/* Drag handle (mobile) */}
          <div className="flex justify-center pt-3 pb-1 sm:hidden">
            <div className="w-10 h-1 rounded-full bg-[#d5d5cf]" />
          </div>

          {/* Header */}
          <div className="flex items-center justify-between px-6 pt-4 pb-5 border-b border-[#e5e5e0]">
            <div>
              <p className="text-[11px] font-bold tracking-widest uppercase text-[#3a6b2c] mb-0.5">Radiance360</p>
              <h2 className="text-[20px] font-semibold text-[#111111]">Book Doctor Consultation</h2>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-[#f0f0ed] flex items-center justify-center hover:bg-[#e4e4e0] transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4">
                <path d="M18 6L6 18M6 6l12 12" stroke="#111" strokeWidth="2" strokeLinecap="round"/>
              </svg>
            </button>
          </div>

          {/* Step dots */}
          {step !== "success" && (
            <div className="flex items-center justify-center gap-2 py-4">
              {[0, 1, 2].map((i) => (
                <StepDot key={i} active={stepIndex === i} done={stepIndex > i} />
              ))}
            </div>
          )}

          {/* ── STEP: day ── */}
          {step === "day" && (
            <div className="px-6 pb-8">
              <p className="text-[14px] text-[#888880] mb-6 leading-relaxed">
                1-hour video consultation with our hair loss specialist via Zoom.
                Choose a day to get started.
              </p>
              <div className="grid grid-cols-2 gap-3">
                {(["tomorrow"] as DayOption[]).map((day) => (
                  <button
                    key={day}
                    onClick={() => handleDaySelect(day)}
                    className="flex flex-col items-start gap-1.5 p-5 rounded-2xl border-2 border-[#e5e5e0] bg-white
                      hover:border-[#3a6b2c] hover:bg-[#eef4eb] transition-all duration-200 active:scale-[0.98] text-left"
                  >
                    <span className="text-[22px]">{day === "today" ? "📅" : "🗓️"}</span>
                    <span className="text-[15px] font-bold text-[#111111] capitalize">{day}</span>
                    <span className="text-[11px] text-[#888880]">{formatDisplayDate(day)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── STEP: slot ── */}
          {step === "slot" && selectedDay && (
            <div className="px-6 pb-8">
              <div className="flex items-center gap-3 mb-4">
                <button
                  onClick={() => setStep("day")}
                  className="w-8 h-8 rounded-xl bg-[#f0f0ed] flex items-center justify-center hover:bg-[#e4e4e0] transition-colors"
                >
                  <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4">
                    <path d="M15 18l-6-6 6-6" stroke="#111" strokeWidth="2" strokeLinecap="round"/>
                  </svg>
                </button>
                <div>
                  <p className="text-[12px] font-bold uppercase tracking-wider text-[#3a6b2c]">
                    {formatDisplayDate(selectedDay)}
                  </p>
                  <p className="text-[13px] text-[#888880]">Select a 1-hour time slot</p>
                </div>
              </div>

              {availableSlots.length === 0 ? (
                <div className="bg-[#fff8e8] border border-[#e08c00]/30 rounded-2xl p-5 text-center">
                  <p className="text-[14px] text-[#8a5e00] font-medium">No slots available for today.</p>
                  <p className="text-[12px] text-[#888880] mt-1">Please select tomorrow instead.</p>
                  <button
                    onClick={() => handleDaySelect("tomorrow")}
                    className="mt-3 text-[13px] font-semibold text-white bg-[#3a6b2c] px-4 py-2 rounded-xl"
                  >
                    Switch to Tomorrow
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {availableSlots.map((slot) => (
                    <button
                      key={`${slot.hour}-${slot.minute}`}
                      onClick={() => handleSlotSelect(slot)}
                      className="py-3 px-2 rounded-xl border-2 border-[#e5e5e0] bg-white text-[13px] font-semibold
                        text-[#111111] hover:border-[#3a6b2c] hover:bg-[#eef4eb] hover:text-[#3a6b2c]
                        transition-all duration-150 active:scale-[0.97]"
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── STEP: confirm ── */}
          {step === "confirm" && selectedDay && selectedSlot && (
            <div className="px-6 pb-8">
              <div className="flex items-center gap-3 mb-5">
                <button
                  onClick={() => setStep("slot")}
                  className="w-8 h-8 rounded-xl bg-[#f0f0ed] flex items-center justify-center hover:bg-[#e4e4e0] transition-colors"
                >
                  <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4">
                    <path d="M15 18l-6-6 6-6" stroke="#111" strokeWidth="2" strokeLinecap="round"/>
                  </svg>
                </button>
                <p className="text-[14px] font-semibold text-[#111111]">Confirm your appointment</p>
              </div>

              {/* Summary card */}
              <div className="bg-white border border-[#e5e5e0] rounded-2xl overflow-hidden mb-5 shadow-sm">
                <div className="bg-[#3a6b2c] px-5 py-3">
                  <p className="text-[11px] font-bold tracking-widest uppercase text-[rgba(255,255,255,0.7)]">Appointment Details</p>
                </div>
                <div className="divide-y divide-[#f0f0ed]">
                  {[
                    { label: "Patient",   value: patientName || "—" },
                    { label: "Date",      value: formatDisplayDate(selectedDay) },
                    { label: "Time",      value: `${selectedSlot.label} (PKT)` },
                    { label: "Duration",  value: "1 Hour" },
                    { label: "Platform",  value: "Zoom Video Call" },
                    { label: "Confirmation", value: email },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex items-center justify-between px-5 py-3">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#888880]">{label}</span>
                      <span className="text-[13px] font-semibold text-[#111111] text-right max-w-[55%] truncate">{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-[#eef4eb] rounded-xl px-4 py-3 mb-5 flex gap-2">
                <span className="text-[#3a6b2c] text-[14px] mt-0.5">🛒</span>
                <p className="text-[12px] text-[#2a4a1c] leading-relaxed">
                  You'll be redirected to checkout to complete your booking.
                </p>
              </div>

              {error && (
                <div className="bg-[#fdecea] border border-[#c0392b]/20 rounded-xl px-4 py-3 mb-4">
                  <p className="text-[13px] text-[#c0392b]">{error}</p>
                </div>
              )}

              <button
                onClick={handleSchedule}
                disabled={loading}
                className="w-full bg-[#3a6b2c] hover:bg-[#2f5624] disabled:bg-[#cccccc] disabled:cursor-not-allowed
                  text-white font-bold text-[16px] py-5 rounded-2xl transition-all duration-200 active:scale-[0.99]
                  flex items-center justify-center gap-3 shadow-md"
              >
                {loading ? (
                  <>
                    <svg className="animate-spin w-5 h-5" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="3" strokeDasharray="31.4 31.4" strokeLinecap="round"/>
                    </svg>
                    Processing…
                  </>
                ) : (
                  <>
                    Proceed to Checkout
                    <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5">
                      <path d="M5 12h14M13 6l6 6-6 6" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </FontWrapper>
  );
}