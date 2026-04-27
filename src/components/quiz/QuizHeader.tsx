"use client";

interface QuizHeaderProps {
  current: number;
  total: number;
}

export default function QuizHeader({ current, total }: QuizHeaderProps) {
  return (
    <div className="flex items-center gap-4 w-full max-w-2xl mx-auto px-6 pt-8">
      {/* Logo */}
      <div className="w-14 h-14 rounded-full bg-[#e8ede5] flex items-center justify-center flex-shrink-0">
        <img
          src="https://res.cloudinary.com/daxjhteb5/image/upload/v1776740481/logomark_ycue4d.png"
          alt="Logo"
          className="w-8 h-8 object-contain"
        />
      </div>

      {/* Step counter */}
      <p className="text-xs font-semibold text-[#888880] tracking-widest uppercase">
        Step {current + 1} of {total}
      </p>
    </div>
  );
}