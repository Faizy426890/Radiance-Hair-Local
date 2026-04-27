"use client";

interface ProgressBarProps {
  current: number;
  total: number;
}

export default function ProgressBar({ current, total }: ProgressBarProps) {
  const pct = Math.round(((current + 1) / total) * 100);

  return (
    <div className="w-full h-[3px] bg-[#e8e8e4] sticky top-0 z-50">
      <div
        className="h-full bg-[#3a6b2c] rounded-r-full transition-all duration-500 ease-in-out"
        style={{ width: `${pct}%` }}
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      />
    </div>
  );
}
