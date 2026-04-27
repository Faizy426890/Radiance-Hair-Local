"use client";

import { NORWOOD_STAGES } from "@/data/quizSteps";
import type { Answers } from "@/types/quiz";

interface ResultScreenProps {
  answers: Answers;
  onRestart: () => void;
}

const rows: { label: string; key: string }[] = [
  { label: "Name",         key: "name" },
  { label: "Gender",       key: "gender" },
  { label: "Age Group",    key: "age" },
  { label: "Hair Stage",   key: "stage" },
  { label: "Family History", key: "family" },
  { label: "Duration",     key: "duration" },
  { label: "Severity",     key: "severity" },
  { label: "Dandruff",     key: "dandruff" },
  { label: "Scalp Type",   key: "scalp" },
  { label: "Minoxidil",    key: "minoxidil" },
  { label: "Finasteride",  key: "finasteride" },
  { label: "Health",       key: "health" },
];

function formatValue(key: string, answers: Answers): string | null {
  if (key === "name") {
    const parts = [answers.firstName, answers.lastName].filter(Boolean);
    return parts.length ? (parts as string[]).join(" ") : null;
  }
  if (key === "stage") {
    const n = answers.stage as number;
    if (n === undefined) return null;
    const s = NORWOOD_STAGES[n];
    return `Stage ${n} – ${s?.label ?? ""}`;
  }
  if (key === "health") {
    const h = answers.health as string[];
    return h?.length ? h.join(", ") : null;
  }
  const v = answers[key];
  return v !== undefined ? String(v) : null;
}

export default function ResultScreen({ answers, onRestart }: ResultScreenProps) {
  const displayRows = rows
    .map(r => ({ label: r.label, value: formatValue(r.key, answers) }))
    .filter(r => r.value);

  return (
    <div className="w-full max-w-2xl mx-auto px-6 pb-16 animate-[fadeUp_0.35s_ease-out]">
      {/* Icon */}
      <div className="flex justify-center mt-12 mb-8">
        <div className="w-20 h-20 rounded-full bg-[#eef4eb] flex items-center justify-center">
          <svg viewBox="0 0 40 40" fill="none" className="w-10 h-10">
            <path
              d="M10 21l7 7 13-16"
              stroke="#3a6b2c"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      <h1 className="font-serif text-4xl font-bold text-center text-[#111111] mb-4 leading-tight">
        Assessment Complete
      </h1>
      <p className="text-center text-[#888880] text-base leading-relaxed mb-10 max-w-md mx-auto">
        A certified provider will review your responses and recommend a
        personalised treatment plan within 24 hours.
      </p>

      {/* Summary card */}
      <div className="bg-[#f0f0ed] rounded-3xl p-6 mb-8">
        <h2 className="text-xs font-bold tracking-widest uppercase text-[#888880] mb-4">
          Your Responses
        </h2>
        <div className="divide-y divide-[#d5d5cf]">
          {displayRows.map(r => (
            <div key={r.label} className="flex justify-between items-start py-3 gap-4">
              <span className="text-[13px] text-[#888880] flex-shrink-0">{r.label}</span>
              <span className="text-[13px] font-medium text-[#111111] text-right">{r.value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* CTA */}
      <button className="w-full bg-[#111111] hover:bg-[#222222] text-white font-semibold text-[17px] py-5 px-7 rounded-2xl transition-all duration-200 active:scale-[0.99] mb-4">
        Submit &amp; View My Plan
      </button>
      <button
        onClick={onRestart}
        className="w-full border-2 border-[#d5d5cf] text-[#888880] hover:border-[#3a6b2c] hover:text-[#3a6b2c] font-semibold text-[15px] py-4 px-7 rounded-2xl transition-all duration-200"
      >
        Start Over
      </button>
    </div>
  );
}
