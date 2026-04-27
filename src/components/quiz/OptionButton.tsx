"use client";

interface OptionButtonProps {
  label: string;
  tag?: string;
  disabled?: boolean;
  selected: boolean;
  onClick: () => void;
}

export default function OptionButton({
  label,
  tag,
  disabled = false,
  selected,
  onClick,
}: OptionButtonProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`
        w-full flex items-center gap-4 px-6 py-5 rounded-2xl text-left
        text-[17px] font-normal border-2 transition-all duration-200
        disabled:opacity-40 disabled:cursor-not-allowed
        ${
          selected
            ? "bg-[#eef4eb] border-[#3a6b2c] text-[#3a6b2c] font-medium"
            : "bg-[#f0f0ed] border-transparent text-[#111111] hover:bg-[#e4e4e0]"
        }
      `}
    >
      {/* Radio circle */}
      <span
        className={`
          w-[22px] h-[22px] rounded-full border-2 flex-shrink-0 flex items-center justify-center transition-all duration-200
          ${selected ? "border-[#3a6b2c] bg-[#3a6b2c]" : "border-[#d5d5cf]"}
        `}
      >
        {selected && (
          <span className="w-2 h-2 rounded-full bg-white block" />
        )}
      </span>

      <span className="flex-1">{label}</span>

      {tag && (
        <span className="text-[11px] font-semibold text-red-600 bg-red-50 px-3 py-1 rounded-full tracking-wide">
          {tag}
        </span>
      )}
    </button>
  );
}
