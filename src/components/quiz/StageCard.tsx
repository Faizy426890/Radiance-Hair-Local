"use client";

import Image from "next/image";
import type { StageOption } from "@/types/quiz";

interface StageCardProps {
  stage: StageOption;
  selected: boolean;
  onClick: () => void;
}

export default function StageCard({ stage, selected, onClick }: StageCardProps) {
  return (
    <button
      onClick={onClick}
      className={`
        flex flex-col items-center gap-2 p-4 rounded-2xl border-2 text-center
        transition-all duration-200 hover:bg-[#e4e4e0]
        ${selected
          ? "bg-[#eef4eb] border-[#3a6b2c]"
          : "bg-[#f0f0ed] border-transparent"
        }
      `}
    >
      <span
        className={`text-[11px] font-bold tracking-widest uppercase ${
          selected ? "text-[#4e8f3a]" : "text-[#888880]"
        }`}
      >
        Stage {stage.n}
      </span>

      <div className="relative w-[90px] h-[90px] sm:w-[100px] sm:h-[100px]">
        <Image
          src={stage.img}
          alt={`Norwood Stage ${stage.n} – ${stage.label}`}
          fill
          className="object-contain"
          unoptimized
        />
      </div>

      <span
        className={`text-[13px] font-medium leading-tight ${
          selected ? "text-[#3a6b2c]" : "text-[#111111]"
        }`}
      >
        {stage.label}
      </span>
    </button>
  );
}
