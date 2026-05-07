"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Image from "next/image";
import type { AnalysisResult } from "@/types/quiz";
import type { CapturedScanImage } from "@/lib";
import { NORWOOD_STAGES } from "@/data/quizSteps";
import catalogData from "@/lib/data.json";
import DoctorConsultation from "./DoctorConsultation";

interface AIResultProps {
  result: AnalysisResult;
  onRestart: () => void;
  email?: string;
  answers: any;
  phone: string;
  scanImages?: CapturedScanImage[];
  scalpIssues?: ScalpIssue[];
}

interface ShopifyVariant {
  id: number; product_id: number; title: string; price: string;
  compare_at_price: string; option1: string; option2: string;
  option3: string | null; sku: string | null; inventory_quantity: number;
  inventory_policy: string; requires_shipping: boolean; taxable: boolean;
  weight: number; weight_unit: string; inventory_item_id: number;
  admin_graphql_api_id: string; position: number;
}
interface ShopifyProduct { id: number; title: string; vendor: string; image: string; variants: ShopifyVariant[]; }
interface CheckoutItem { variant_id: number; price: string; productTitle: string; payMethod: "COD" | "Prepaid"; }

interface HighlightRegion { x: number; y: number; radius: number; }
interface ScalpIssue {
  problem: string;
  severity: "Mild" | "Moderate" | "Severe";
  confidence: number;
  explanation: string;
  affectedImage: number;
  highlightRegion: HighlightRegion;
  recommendation: string;
}

function tokenise(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).filter(Boolean);
}
function scoreMatch(cat: string, ai: string) {
  const ct = tokenise(cat), at = tokenise(ai), cs = new Set(ct);
  if (ct.length === at.length && at.every(t => cs.has(t))) return 1000;
  if (!at.every(t => cs.has(t))) return 0;
  return 500 - ct.filter(t => !new Set(at).has(t)).length * 10;
}
function findProduct(catalog: ShopifyProduct[], name: string) {
  let best = 0, found: ShopifyProduct | undefined;
  for (const p of catalog) { const s = scoreMatch(p.title, name); if (s > best) { best = s; found = p; } }
  return best > 0 ? found : undefined;
}
function fmt(n: string | number) { return `PKR ${Number(n).toLocaleString("en-PK")}`; }
function pct(price: string, cmp: string) {
  const p = Number(price), c = Number(cmp);
  return (!c || c <= p) ? null : Math.round(((c - p) / c) * 100);
}

// ── Score Ring ────────────────────────────────────────────────────────────────
function ScoreRing({ score }: { score: number }) {
  const r = 38, circ = 2 * Math.PI * r;
  const color = score >= 70 ? "#2D6A2D" : score >= 40 ? "#8B6914" : "#C0392B";
  return (
    <div className="relative inline-flex items-center justify-center">
      <svg width="92" height="92" className="-rotate-90">
        <circle cx="46" cy="46" r={r} fill="none" stroke="#E8F0E8" strokeWidth="6" />
        <circle cx="46" cy="46" r={r} fill="none" stroke={color} strokeWidth="6"
          strokeDasharray={`${(score / 100) * circ} ${circ}`} strokeLinecap="round"
          style={{ transition: "stroke-dasharray 1.2s cubic-bezier(.4,0,.2,1)" }} />
      </svg>
      <div className="absolute flex flex-col items-center leading-none">
        <span className="text-[20px] font-black" style={{ color }}>{score}</span>
        <span className="text-[8px] font-bold tracking-[0.15em] uppercase text-gray-500 mt-0.5">Score</span>
      </div>
    </div>
  );
}

// ── Priority Badge ────────────────────────────────────────────────────────────
function Badge({ p }: { p: string }) {
  const s =
    p === "primary"   ? "bg-[#050d0c] text-white" :
    p === "secondary" ? "bg-[#E8F0E8] text-[#2D6A2D] border border-[#b8d4b8]" :
                        "bg-gray-100 text-gray-500 border border-gray-200";
  return <span className={`text-[9px] font-bold uppercase tracking-[0.1em] px-2 py-0.5 rounded-full flex-shrink-0 ${s}`}>{p}</span>;
}

// ── Severity pill ─────────────────────────────────────────────────────────────
function SeverityPill({ severity }: { severity: string }) {
  const s =
    severity === "Severe"   ? "bg-red-100 text-red-700 border border-red-200" :
    severity === "Moderate" ? "bg-amber-100 text-amber-700 border border-amber-200" :
                              "bg-green-100 text-green-700 border border-green-200";
  return <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${s}`}>{severity}</span>;
}

// ── Scalp Image with animated damage circle overlay ───────────────────────────
function ScalpImageWithCircle({
  dataUrl,
  region,
  isActive,
  onClick,
}: {
  dataUrl: string;
  region: HighlightRegion;
  isActive: boolean;
  onClick?: () => void;
}) {
  const imgRef = useRef<HTMLImageElement>(null);

  return (
    <div
      className="relative w-full mx-auto rounded-2xl overflow-hidden bg-gray-900"
      style={{ aspectRatio: "1/1", maxWidth: "320px", cursor: onClick ? "pointer" : "default" }}
      onClick={onClick}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={dataUrl}
        alt="Scalp scan"
        className="w-full h-full object-cover"
        style={{ opacity: isActive ? 1 : 0.55, transition: "opacity 0.3s" }}
      />

      {/* Subtle dark vignette */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(circle at center, transparent 40%, rgba(0,0,0,0.25) 100%)",
        }}
      />

      {/* Click hint overlay */}
      {onClick && (
        <div className="absolute bottom-2 right-2 pointer-events-none">
          <div className="bg-black/50 text-white text-[9px] font-semibold px-2 py-1 rounded-full backdrop-blur-sm">
            tap to cycle
          </div>
        </div>
      )}

      {/* SVG circle overlay — radius scaled to 45% of original for a tighter highlight */}
      {isActive && (
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{ overflow: "visible" }}
        >
          {/* Soft outer glow */}
          <circle
            cx={region.x * 100}
            cy={region.y * 100}
            r={region.radius * 45 * 1.1}
            fill="rgba(239,68,68,0.08)"
          />
          {/* Damage highlight circle */}
          <circle
            cx={region.x * 100}
            cy={region.y * 100}
            r={region.radius * 45}
            fill="rgba(239,68,68,0.15)"
            stroke="#ef4444"
            strokeWidth="0.6"
            strokeDasharray="2 1.5"
          >
            <animate attributeName="stroke-dashoffset" from="0" to="-20" dur="2s" repeatCount="indefinite" />
          </circle>
          {/* Pulsing ring */}
          <circle
            cx={region.x * 100}
            cy={region.y * 100}
            r={region.radius * 45}
            fill="none"
            stroke="rgba(239,68,68,0.5)"
            strokeWidth="0.3"
          >
            <animate
              attributeName="r"
              values={`${region.radius * 45};${region.radius * 45 * 1.25};${region.radius * 45}`}
              dur="2s"
              repeatCount="indefinite"
            />
            <animate attributeName="opacity" values="0.8;0;0.8" dur="2s" repeatCount="indefinite" />
          </circle>
          {/* Crosshair dot */}
          <circle
            cx={region.x * 100}
            cy={region.y * 100}
            r="0.9"
            fill="#ef4444"
          />
        </svg>
      )}
    </div>
  );
}

// ── Scalp Issues Section ───────────────────────────────────────────────────────
function ScalpIssuesSection({
  scanImages,
  scalpIssues: preloadedIssues = [],
}: {
  scanImages: CapturedScanImage[];
  scalpIssues?: ScalpIssue[];
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(
    preloadedIssues.length > 0 ? 0 : null
  );

  const imagePayload = useMemo(() => {
    const ANGLE_LABELS: Record<string, string> = {
      scalp_top:   "Crown",
      scalp_left:  "Left Side",
      scalp_right: "Right Side",
    };
    const valid = scanImages.filter(
      (img) => typeof img.dataUrl === "string" && img.dataUrl.startsWith("data:image/")
    );
    return [...valid]
      .sort((a, b) => (a.isBestFrame ? -1 : 1) - (b.isBestFrame ? -1 : 1))
      .map((img) => ({
        dataUrl:     img.dataUrl,
        label:       ANGLE_LABELS[img.instruction] ?? img.instruction,
        instruction: img.instruction,
      }));
  }, [scanImages]);

  const issues = preloadedIssues;

  if (!scanImages.length && !preloadedIssues.length) return null;

  const activeIssue = activeIdx !== null ? issues[activeIdx] : null;
  const activeImage = activeIssue ? imagePayload[activeIssue.affectedImage] : null;

  // Cycle to the next issue when the image is clicked
  const handleImageClick = useCallback(() => {
    if (issues.length === 0) return;
    setActiveIdx(prev => {
      if (prev === null) return 0;
      return (prev + 1) % issues.length;
    });
  }, [issues.length]);

  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-gray-100 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center flex-shrink-0">
          <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4">
            <circle cx="11" cy="11" r="8" stroke="#ef4444" strokeWidth="2" />
            <path d="M21 21l-4.35-4.35" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-gray-900">Scalp Analysis</p>
          <p className="text-[11px] text-gray-500 truncate">AI-detected hair &amp; scalp conditions</p>
        </div>
        {scanImages.length > 0 && (
          <span className="ml-auto text-[10px] font-semibold text-gray-400 bg-gray-100 px-2 py-1 rounded-full flex-shrink-0">
            {scanImages.length} {scanImages.length === 1 ? "frame" : "frames"}
          </span>
        )}
      </div>

      <div className="p-4 sm:p-5">
        {issues.length > 0 && (
          <div className="flex flex-col gap-4">
            {/* Pill button toggles */}
            <div className="flex flex-col gap-2.5">
              <p className="text-[10px] font-bold tracking-[0.15em] uppercase text-gray-500">
                Detected Conditions — tap to view
              </p>
              <div className="flex gap-2 flex-wrap">
                {issues.map((issue, i) => {
                  const isActive = activeIdx === i;
                  return (
                    <button
                      key={i}
                      onClick={() => setActiveIdx(isActive ? null : i)}
                      className={`
                        flex-shrink-0 inline-flex items-center gap-2
                        px-4 sm:px-5 py-2.5 sm:py-3
                        rounded-full
                        text-[12px] sm:text-[13px] font-semibold
                        transition-all duration-200 cursor-pointer
                        ${isActive
                          ? "bg-black text-white border-2 border-black shadow-md"
                          : "bg-white text-gray-900 border-2 border-gray-300 hover:border-gray-900"
                        }
                      `}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                        style={{
                          background: isActive
                            ? "#fff"
                            : issue.severity === "Severe"
                              ? "#ef4444"
                              : issue.severity === "Moderate"
                                ? "#f59e0b"
                                : "#22c55e",
                        }}
                      />
                      <span className="whitespace-nowrap">{issue.problem}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Detail panel */}
            {activeIssue && activeImage && (
              <div
                className="rounded-2xl overflow-hidden bg-gray-50 border border-gray-200"
                style={{ animation: "fadeUp 0.3s ease-out both" }}
              >
                {/* Image — clickable to cycle issues */}
                <div className="p-4 sm:p-5 flex justify-center bg-gradient-to-b from-gray-50 to-white">
                  <ScalpImageWithCircle
                    dataUrl={activeImage.dataUrl}
                    region={activeIssue.highlightRegion}
                    isActive={true}
                    onClick={issues.length > 1 ? handleImageClick : undefined}
                  />
                </div>

                {/* Issue detail */}
                <div className="px-4 sm:px-5 pb-5 space-y-3 bg-white">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-[15px] sm:text-[16px] font-bold text-gray-900">
                      {activeIssue.problem}
                    </p>
                    <div className="flex items-center gap-2">
                      <SeverityPill severity={activeIssue.severity} />
                      <span className="text-[11px] text-gray-400 font-semibold tabular-nums">
                        {activeIssue.confidence}%
                      </span>
                    </div>
                  </div>

                  {/* Issue counter */}
                  {issues.length > 1 && activeIdx !== null && (
                    <p className="text-[10px] text-gray-400 font-medium">
                      {activeIdx + 1} of {issues.length} conditions — tap image to cycle
                    </p>
                  )}

                  {/* Confidence bar */}
                  <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${activeIssue.confidence}%`,
                        background:
                          activeIssue.severity === "Severe"   ? "#ef4444" :
                          activeIssue.severity === "Moderate" ? "#f59e0b" :
                                                                "#22c55e",
                      }}
                    />
                  </div>

                  <p className="text-[13px] text-gray-600 leading-relaxed">
                    {activeIssue.explanation}
                  </p>

                  {activeIssue.recommendation && (
                    <div className="flex gap-2.5 bg-[#f0f7f0] border border-[#c8dfc8] rounded-xl px-3 py-2.5">
                      <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4 flex-shrink-0 mt-0.5">
                        <path d="M9 12l2 2 4-4M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                          stroke="#2D6A2D" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                      <p className="text-[12px] text-[#2D6A2D] leading-relaxed font-medium">
                        {activeIssue.recommendation}
                      </p>
                    </div>
                  )}

                  {/* Disclaimer */}
                  <div className="flex gap-2 pt-1 border-t border-gray-100 mt-2">
                    <svg viewBox="0 0 24 24" fill="none" className="w-3.5 h-3.5 flex-shrink-0 mt-[2px]">
                      <circle cx="12" cy="12" r="10" stroke="#9ca3af" strokeWidth="1.5" />
                      <path d="M12 8v4M12 16h.01" stroke="#9ca3af" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                    <p className="text-[10px] text-gray-400 leading-relaxed">
                      Highlighted region is an approximate AI estimate. Final assessment is best
                      confirmed by a hair specialist during consultation.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Empty state */}
            {activeIdx === null && (
              <p className="text-[12px] text-gray-400 text-center py-3">
                Tap a condition above to see its location in the scan
              </p>
            )}
          </div>
        )}

        {issues.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <span className="text-2xl">✅</span>
            <p className="text-[14px] font-semibold text-gray-700">No significant issues detected</p>
            <p className="text-[12px] text-gray-400">Your scalp appears healthy across all scanned angles.</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Product Card ──────────────────────────────────────────────────────────────
function ProductCard({ product, priority, selectedPaymentMethod, selectedQuantity, onQuantityChange }: {
  product: ShopifyProduct;
  priority: string;
  selectedPaymentMethod: "COD" | "Prepaid";
  selectedQuantity: string;
  onQuantityChange: (qty: string, variantId: number, price: string) => void;
}) {
  const pieceOptions = useMemo(() => Array.from(new Set(
    product.variants
      .filter(v => v.option1?.toLowerCase().includes("piece"))
      .map(v => v.option1)
  )).sort((a, b) => parseInt(a) - parseInt(b)), [product.variants]);

  const isShampoo = pieceOptions.length === 0;

  const findVariant = useCallback((qty: string, payMethod: "COD" | "Prepaid"): ShopifyVariant | undefined => {
    if (isShampoo) {
      return product.variants.find(v => v.option2 === payMethod || v.option1 === payMethod);
    }
    return product.variants.find(v =>
      v.option1 === qty && v.option3 === payMethod
    );
  }, [isShampoo, product.variants]);

  const currentVariant = findVariant(selectedQuantity, selectedPaymentMethod);
  const discount = currentVariant ? pct(currentVariant.price, currentVariant.compare_at_price) : null;

  const handleQuantityClick = (qty: string) => {
    const variant = findVariant(qty, selectedPaymentMethod);
    if (variant) onQuantityChange(qty, variant.id, variant.price);
  };

  return (
    <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow duration-200">
      <div className="flex gap-4 p-4 pb-3">
        <div className="relative w-[72px] h-[72px] flex-shrink-0 rounded-xl overflow-hidden bg-[#F2F7F2]">
          <Image src={product.image} alt={product.title} fill className="object-cover" unoptimized />
          {discount && (
            <div className="absolute top-1.5 left-1.5 bg-[#e11709] text-white text-[9px] font-bold px-1.5 py-0.5 rounded-md">
              -{discount}%
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2 mb-1">
            <h3 className="text-[13px] font-bold text-gray-900 leading-snug">{product.title}</h3>
            <Badge p={priority} />
          </div>
          <p className="text-[10px] text-gray-500 mb-2">
            {product.vendor === "vendor-unknown" ? "Radiance360" : product.vendor}
          </p>
          {currentVariant && (
            <div className="flex items-baseline gap-2">
              <span className="text-[17px] font-black text-gray-900">{fmt(currentVariant.price)}</span>
              {Number(currentVariant.compare_at_price) > Number(currentVariant.price) && (
                <span className="text-[11px] text-gray-400 line-through">{fmt(currentVariant.compare_at_price)}</span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-gray-50 px-4 py-3 space-y-2 bg-gray-50/50">
        {pieceOptions.length > 1 && (
          <div className="flex gap-1.5 flex-wrap">
            {pieceOptions.map(qty => (
              <button
                key={qty}
                onClick={() => handleQuantityClick(qty)}
                className={`px-3 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                  selectedQuantity === qty
                    ? "border-[#2D6A2D] bg-[#2D6A2D] text-white"
                    : "border-gray-200 text-gray-600 hover:border-[#2D6A2D] hover:text-[#2D6A2D] bg-white"
                }`}
              >
                {qty}
              </button>
            ))}
          </div>
        )}

        <div className="bg-[#E8F0E8] border border-[#c8dfc8] rounded-xl px-4 py-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="block text-[12px] font-bold text-[#2D6A2D]">
                {selectedPaymentMethod === "COD" ? "Cash on Delivery" : "Prepaid"}
              </span>
              <span className="block text-[10px] text-gray-600 mt-0.5">
                {selectedPaymentMethod === "COD" ? "Pay when you receive" : "Pay now"}
              </span>
            </div>
            <span className="text-[16px] font-black text-gray-900">
              {currentVariant ? fmt(currentVariant.price) : fmt(0)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Order Summary ─────────────────────────────────────────────────────────────
function OrderSummary({ items }: { items: CheckoutItem[] }) {
  const total = items.reduce((s, i) => s + Number(i.price), 0);
  return (
    <div className="bg-white border border-[#c8dfc8] rounded-2xl overflow-hidden shadow-sm">
      <div className="bg-[#E8F0E8] px-5 py-3 border-b border-[#c8dfc8]">
        <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-[#2D6A2D]">Order Summary</p>
      </div>
      <div className="p-5 space-y-2.5">
        {items.map((item, i) => (
          <div key={i} className="flex justify-between items-center">
            <span className="text-[13px] text-gray-700 truncate">
              {item.productTitle}
              <span className="ml-1.5 text-[10px] font-medium text-[#2D6A2D] bg-[#E8F0E8] px-1.5 py-0.5 rounded-full">
                {item.payMethod}
              </span>
            </span>
            <span className="text-[13px] font-bold text-gray-900 ml-3 flex-shrink-0">{fmt(item.price)}</span>
          </div>
        ))}
        <div className="flex justify-between items-center pt-3 border-t border-gray-100">
          <span className="text-[11px] text-gray-500 uppercase tracking-wide font-bold">Total</span>
          <span className="text-[22px] font-black text-gray-900">{fmt(total)}</span>
        </div>
      </div>
    </div>
  );
}

// ── Main AIResult Component ───────────────────────────────────────────────────
export default function AIResult({ result, onRestart, email, answers, phone, scanImages = [], scalpIssues = [] }: AIResultProps) {
  const catalog: ShopifyProduct[] = useMemo(() => {
    const rawProducts = (catalogData as any).products;
    return rawProducts.map((p: any) => ({
      ...p,
      image: typeof p.image === "string" ? p.image : p.image?.src || "",
    }));
  }, []);

  const [showConsultation,      setShowConsultation]      = useState(false);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<"COD" | "Prepaid">("Prepaid");
  const [paymentError,          setPaymentError]          = useState("");
  const [loading,               setLoading]               = useState(false);
  const [error,                 setError]                 = useState("");
  const [done,                  setDone]                  = useState(false);
  const [selectedQuantities,    setSelectedQuantities]    = useState<Record<number, string>>({});

  const matched = useMemo(() => {
    return result.recommendedProducts
      .map(p => ({ ai: p, shopify: findProduct(catalog, p.name) }))
      .filter(x => x.shopify !== undefined) as { ai: (typeof result.recommendedProducts)[number]; shopify: ShopifyProduct }[];
  }, [result.recommendedProducts, catalog]);

  const getQuantityOptions = useCallback((product: ShopifyProduct): string[] => {
    const opts = Array.from(new Set(
      product.variants.filter(v => v.option1?.toLowerCase().includes("piece")).map(v => v.option1)
    ));
    return opts.length ? opts.sort((a, b) => parseInt(a) - parseInt(b)) : ["1 Piece"];
  }, []);

  useEffect(() => {
    const initial: Record<number, string> = {};
    matched.forEach(({ shopify }) => {
      const opts = getQuantityOptions(shopify);
      initial[shopify.id] = opts[0];
    });
    setSelectedQuantities(initial);
  }, [matched, getQuantityOptions]);

  const variantMap = useMemo(() => {
    const map: Record<number, { variantId: number; price: string; payMethod: "COD" | "Prepaid" }> = {};
    for (const { shopify } of matched) {
      const qty = selectedQuantities[shopify.id] || getQuantityOptions(shopify)[0];
      const hasPieces = shopify.variants.some(v => v.option1?.toLowerCase().includes("piece"));
      let variant: ShopifyVariant | undefined;
      if (!hasPieces) {
        variant = shopify.variants.find(v => v.option2 === selectedPaymentMethod || v.option1 === selectedPaymentMethod);
      } else {
        variant = shopify.variants.find(v => v.option1 === qty && v.option3 === selectedPaymentMethod);
      }
      if (!variant) variant = shopify.variants[0];
      if (variant) map[shopify.id] = { variantId: variant.id, price: variant.price, payMethod: selectedPaymentMethod };
    }
    return map;
  }, [matched, selectedQuantities, selectedPaymentMethod, getQuantityOptions]);

  const handleQuantityChange = (productId: number, qty: string) => {
    setSelectedQuantities(prev => ({ ...prev, [productId]: qty }));
  };

  const checkoutItems: CheckoutItem[] = useMemo(() => matched
    .map(({ shopify }) => {
      const v = variantMap[shopify.id];
      if (!v) return null;
      return { variant_id: v.variantId, price: v.price, productTitle: shopify.title, payMethod: v.payMethod };
    })
    .filter(Boolean) as CheckoutItem[], [matched, variantMap]);

  const handleCheckout = async () => {
    if (loading || done) return;
    setLoading(true); setError("");
    try {
      const res = await fetch("/api/send-prescription", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, result, answers, phone, checkoutItems: checkoutItems.map(i => ({ variant_id: String(i.variant_id), quantity: 1 })) }),
      });
      const data = await res.json();
      if (!res.ok || !data.checkout_url) throw new Error(data.error ?? "Could not generate checkout link.");
      setDone(true); window.location.href = data.checkout_url;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setLoading(false);
    }
  };

  const stageData = NORWOOD_STAGES[result.hairStage];

  return (
    <>
      {showConsultation && (
        <DoctorConsultation email={email || ""} patientName={result.patientName || "Patient"} onClose={() => setShowConsultation(false)} />
      )}

      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 pb-20 space-y-5" style={{ animation: "fadeUp .4s ease-out both" }}>

        {/* Hero Card */}
        <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-white border border-gray-200 shadow-sm">
          <div className="p-5 sm:p-8">
            <div className="flex items-start justify-between gap-4 sm:gap-6 flex-wrap">
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-bold tracking-[0.25em] uppercase text-gray-500 mb-2">Assessment Report</p>
                <h1 className="text-2xl sm:text-[32px] font-black text-gray-900 leading-tight mb-2 sm:mb-3">{result.patientName}</h1>
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-gray-100 text-gray-700 text-[12px] font-bold border border-gray-200">
                    Stage {result.hairStage}
                  </span>
                  <span className="text-[13px] text-gray-600 font-medium">{result.stageName}</span>
                </div>
              </div>
              <ScoreRing score={result.hairScore} />
            </div>

            {stageData && (
              <div className="mt-6 grid grid-cols-[80px,1fr] gap-4 sm:gap-5 bg-gray-50 rounded-2xl p-4 sm:p-5 border border-gray-200">
                <div className="relative w-20 h-20 flex-shrink-0">
                  <Image src={stageData.img} alt={stageData.label} fill className="object-contain" unoptimized />
                </div>
                <p className="text-[13px] sm:text-[14px] text-gray-700 leading-relaxed self-center">{result.conditionSummary}</p>
              </div>
            )}
          </div>
        </div>

        {/* Scalp Issues Panel */}
        {(scanImages.length > 0 || scalpIssues.length > 0) && (
          <ScalpIssuesSection scanImages={scanImages} scalpIssues={scalpIssues} />
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 shadow-sm">
            <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-gray-500 mb-2">Prognosis</p>
            <p className="text-[13px] sm:text-[14px] text-gray-700 leading-relaxed">{result.prognosis}</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 shadow-sm">
            <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-gray-500 mb-2">Follow-up</p>
            <p className="text-[15px] sm:text-[16px] font-black text-gray-900 leading-tight">{result.followUpTimeline}</p>
            <p className="text-[11px] text-gray-500 mt-2">Progress photos at check-in</p>
          </div>
          <div className="bg-gray-900 rounded-2xl p-5 sm:p-6 shadow-sm">
            <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-white/40 mb-2">Hair Score</p>
            <p className="text-[24px] sm:text-[28px] font-black text-white leading-tight">{result.hairScore}/100</p>
            <p className="text-[11px] text-white/50 mt-2">Based on assessment</p>
          </div>
        </div>

        {/* Doctor Alert */}
        {result.doctorConsultation && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 sm:p-6 flex gap-4 sm:gap-5">
            <div className="w-10 h-10 rounded-xl bg-amber-400 flex items-center justify-center flex-shrink-0">
              <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5">
                <path d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </div>
            <div className="flex-1">
              <p className="text-[14px] font-bold text-amber-900 mb-1">Specialist Review Recommended</p>
              <p className="text-[13px] text-amber-700 leading-relaxed">{result.doctorReason}</p>
            </div>
          </div>
        )}

        {/* Safety & Risks */}
        {(result.safetyNotes.length > 0 || result.riskFactors.length > 0) && (
          <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-8 shadow-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
              {result.safetyNotes.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <div className="h-[2px] w-8 rounded bg-gray-900" />
                    <p className="text-[11px] font-bold tracking-[0.2em] uppercase text-gray-700">Safety Notes</p>
                  </div>
                  <div className="space-y-3">
                    {result.safetyNotes.map((n, i) => (
                      <div key={i} className="flex gap-3">
                        <div className="w-1.5 h-1.5 rounded-full bg-gray-500 flex-shrink-0 mt-[6px]" />
                        <p className="text-[13px] text-gray-700 leading-relaxed">{n}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {result.riskFactors.length > 0 && (
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <div className="h-[2px] w-8 rounded bg-gray-900" />
                    <p className="text-[11px] font-bold tracking-[0.2em] uppercase text-gray-700">Risk Factors</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {result.riskFactors.map((r, i) => (
                      <span key={i} className="text-[12px] text-gray-700 bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-full">
                        {r}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Clinical Note */}
        <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-8 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <div className="h-[2px] w-8 rounded bg-gray-900" />
            <p className="text-[11px] font-bold tracking-[0.2em] uppercase text-gray-700">Clinical Note</p>
          </div>
          <p className="text-[13px] sm:text-[14px] text-gray-700 leading-relaxed">{result.whyThisPlan}</p>
        </div>

        {/* Usage Guide */}
        {result.usageInstructions.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-8 shadow-sm">
            <div className="flex items-center gap-2 mb-5">
              <div className="h-[2px] w-8 rounded bg-gray-900" />
              <p className="text-[11px] font-bold tracking-[0.2em] uppercase text-gray-700">Usage Guide</p>
            </div>
            <div className="grid gap-4">
              {result.usageInstructions.map((u, i) => (
                <div key={i} className="border border-gray-200 rounded-xl overflow-hidden">
                  <div className="bg-gray-50 px-5 py-3 border-b border-gray-200">
                    <p className="text-[13px] font-bold text-gray-900">{u.product}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-0 sm:divide-x divide-gray-200">
                    {([["How", u.howToUse], ["When", u.timing], ["Frequency", u.frequency]] as [string, string][]).map(([l, v]) => (
                      <div key={l} className="px-5 py-4">
                        <p className="text-[9px] font-bold uppercase tracking-widest text-gray-500 mb-1.5">{l}</p>
                        <p className="text-[12px] text-gray-700 leading-snug">{v}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Payment Method Selector */}
        {matched.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <div className="h-[2px] w-8 rounded bg-gray-900" />
              <p className="text-[11px] font-bold tracking-[0.2em] uppercase text-gray-700">Select Payment Method</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-4">
              <button
                onClick={() => { setSelectedPaymentMethod("Prepaid"); setPaymentError(""); }}
                className={`flex-1 px-5 sm:px-6 py-4 rounded-xl border-2 transition-all cursor-pointer ${
                  selectedPaymentMethod === "Prepaid" ? "border-[#2D6A2D] bg-[#E8F0E8]" : "border-gray-200 hover:border-gray-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="text-left">
                    <p className="text-[14px] font-bold text-gray-900">Prepaid</p>
                    <p className="text-[11px] text-gray-600 mt-0.5">Pay now and save</p>
                  </div>
                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${selectedPaymentMethod === "Prepaid" ? "border-[#2D6A2D] bg-[#2D6A2D]" : "border-gray-400"}`}>
                    {selectedPaymentMethod === "Prepaid" && <div className="w-2 h-2 rounded-full bg-white" />}
                  </div>
                </div>
              </button>
              <button
                onClick={() => { setSelectedPaymentMethod("COD"); setPaymentError(""); }}
                className={`flex-1 px-5 sm:px-6 py-4 rounded-xl border-2 transition-all cursor-pointer ${
                  selectedPaymentMethod === "COD" ? "border-[#2D6A2D] bg-[#E8F0E8]" : "border-gray-200 hover:border-gray-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="text-left">
                    <p className="text-[14px] font-bold text-gray-900">Cash on Delivery</p>
                    <p className="text-[11px] text-gray-600 mt-0.5">Pay when you receive</p>
                  </div>
                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${selectedPaymentMethod === "COD" ? "border-[#2D6A2D] bg-[#2D6A2D]" : "border-gray-400"}`}>
                    {selectedPaymentMethod === "COD" && <div className="w-2 h-2 rounded-full bg-white" />}
                  </div>
                </div>
              </button>
            </div>
            {paymentError && (
              <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-xl">
                <p className="text-[13px] text-red-700 font-medium">{paymentError}</p>
              </div>
            )}
          </div>
        )}

        {/* Products */}
        {matched.length > 0 && (
          <div>
            <div className="flex items-center gap-2 mb-5">
              <div className="h-[2px] w-8 rounded bg-gray-900" />
              <p className="text-[11px] font-bold tracking-[0.2em] uppercase text-gray-700">Your Products</p>
            </div>

            <div className="flex gap-3 overflow-x-auto pb-3 mb-4 no-scrollbar">
              {matched.map(({ ai }, i) => (
                <div key={i} className="flex-shrink-0 bg-white border border-gray-200 rounded-xl px-4 py-3 min-w-[180px] shadow-sm">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[13px] font-bold text-gray-900 truncate">{ai.name}</span>
                    <Badge p={ai.priority} />
                  </div>
                  <div className="flex gap-1.5 flex-wrap">
                    {ai.keyIngredients.slice(0, 2).map((ing, j) => (
                      <span key={j} className="text-[10px] text-gray-600 bg-gray-100 px-2 py-0.5 rounded-full font-medium border border-gray-200">{ing}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {matched.map(({ ai, shopify }) => (
                <ProductCard
                  key={shopify.id}
                  product={shopify}
                  priority={ai.priority}
                  selectedPaymentMethod={selectedPaymentMethod}
                  selectedQuantity={selectedQuantities[shopify.id] || getQuantityOptions(shopify)[0]}
                  onQuantityChange={(qty) => handleQuantityChange(shopify.id, qty)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Order Summary */}
        {checkoutItems.length > 0 && <OrderSummary items={checkoutItems} />}

        {/* CTA Block */}
        <div className="space-y-4 pt-2">
          {error && <p className="text-[13px] text-red-600 bg-red-50 border border-red-100 rounded-xl px-5 py-3">{error}</p>}

          <button
            onClick={handleCheckout}
            disabled={loading || done || !checkoutItems.length}
            className="w-full font-black text-[16px] py-5 rounded-2xl transition-all active:scale-[0.99] flex items-center justify-center gap-3 shadow-md disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ background: loading || done ? "#888" : "linear-gradient(135deg, #2D6A2D 0%, #3a8a3a 100%)", color: "white" }}
          >
            {loading ? (
              <>
                <svg className="animate-spin w-5 h-5" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="3" strokeDasharray="31.4 31.4" strokeLinecap="round"/>
                </svg>
                Preparing…
              </>
            ) : done ? "✓ Redirecting…" : (
              <>
                Get PDF Plan &amp; Checkout
                <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5">
                  <path d="M5 12h14M13 6l6 6-6 6" stroke="white" strokeWidth="2.5" strokeLinecap="round"/>
                </svg>
              </>
            )}
          </button>

          <p className="text-[11px] text-gray-500 text-center">🔒 PDF emailed · Secure checkout via Shopify</p>

          <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="flex items-center gap-5 p-5 sm:p-6">
              <div className="w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center flex-shrink-0">
                <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6">
                  <path d="M15 10l5-3v10l-5-3v-4zM3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" stroke="#111" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <div className="flex-1">
                <p className="text-[15px] font-bold text-gray-900">Speak with a Hair Specialist</p>
                <p className="text-[12px] text-gray-500 mt-0.5">1-hr live Zoom · Personalised advice</p>
              </div>
            </div>
            <div className="px-5 sm:px-6 pb-6">
              <button
                onClick={() => setShowConsultation(true)}
                className="w-full border-2 border-gray-900 text-gray-900 hover:bg-gray-900 hover:text-white font-bold text-[14px] py-4 rounded-xl transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer"
              >
                Book Doctor Consultation →
              </button>
            </div>
          </div>

          <button onClick={onRestart} className="w-full text-gray-400 hover:text-gray-600 font-medium text-[14px] py-3 rounded-xl transition-colors cursor-pointer">
            ← Start Again
          </button>
        </div>
      </div>

      <style>{`
        @keyframes fadeUp { from { opacity:0; transform:translateY(16px); } to { opacity:1; transform:translateY(0); } }
        .no-scrollbar::-webkit-scrollbar { display:none; }
        .no-scrollbar { -ms-overflow-style:none; scrollbar-width:none; }
      `}</style>
    </>
  );
}