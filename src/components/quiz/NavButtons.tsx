"use client";

interface NavButtonsProps {
  onBack: () => void;
  onNext: () => void;
  canNext: boolean;
  showBack?: boolean;
  nextLabel?: string;
}

export default function NavButtons({
  onBack,
  onNext,
  canNext,
  showBack = true,
  nextLabel = "Continue",
}: NavButtonsProps) {
  return (
    <div className={`flex gap-3 mt-7 ${showBack ? "" : ""}`}>
      {showBack && (
        <button
          onClick={onBack}
          className="flex-1 px-7 py-5 rounded-2xl border-2 border-[#3a6b2c] text-[#3a6b2c]
            font-semibold text-[17px] bg-transparent hover:bg-[#eef4eb]
            transition-all duration-200 active:scale-[0.99]"
        >
          ← Back
        </button>
      )}
      <button
        onClick={onNext}
        disabled={!canNext}
        className={`
          px-7 py-5 rounded-2xl font-semibold text-[17px] text-white
          transition-all duration-200 active:scale-[0.99]
          disabled:bg-[#cccccc] disabled:cursor-not-allowed
          ${showBack ? "flex-[2]" : "w-full"}
          ${canNext ? "bg-[#3a6b2c] hover:bg-[#2e5524]" : "bg-[#cccccc]"}
        `}
      >
        {nextLabel} {canNext && "→"}
      </button>
    </div>
  );
}
