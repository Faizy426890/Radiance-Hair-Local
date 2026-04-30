import { NextRequest, NextResponse } from "next/server";
import { MongoClient } from "mongodb";
import nodemailer from "nodemailer";
import jsPDF from "jspdf";
import type { AnalysisResult } from "@/types/quiz";

const URI = process.env.MONGODB_URI as string;
const DB = "hairquiz";
const COL_CONTACTS = "contacts";

const EMAIL_USER = process.env.EMAIL_USER || "noreply@hairquiz.com";
const EMAIL_PASSWORD = process.env.EMAIL_PASSWORD || "";

// ═════════════════════════════════════════════════════════════════════════════
// PRESCRIBER CONFIGURATION
// ═════════════════════════════════════════════════════════════════════════════
const PRESCRIBER = {
  name: "Dr. Daniyal Ahmed",
  city: "Lahore",
  postal: "54700",
  country: "Pakistan",
  clinic: "Radiance 360",
};

declare global {
  var _mongoClient: MongoClient | undefined;
}

async function getContactsCol() {
  if (!global._mongoClient) {
    global._mongoClient = new MongoClient(URI);
    await global._mongoClient.connect();
  }
  return global._mongoClient.db(DB).collection(COL_CONTACTS);
}

async function sendToDjango(
  email: string,
  phone: string,
  pdfBuffer: any,
  pdfFilename: string,
  checkoutLink: string
) {
  const formData = new FormData();
  const blob = new Blob([pdfBuffer], { type: "application/pdf" });
  formData.append("email", email);
  formData.append("phone", "92" + phone);
  formData.append("checkout_link", checkoutLink);
  formData.append("pdf", blob, pdfFilename);

  const response = await fetch(`${process.env.PRODUCTION_URL}/api/prescription/`, {
    method: "POST",
    body: formData,
  });
  const data = await response.json();
  console.log("Django response:", data);
  if (!response.ok) throw new Error("Failed to send to Django");
  return data;
}

// ═════════════════════════════════════════════════════════════════════════════
// COLOR PALETTE
// ═════════════════════════════════════════════════════════════════════════════
type RGB = [number, number, number];
const C: Record<string, RGB> = {
  forest:    [27,  67,  50],   // #1B4332 deep green
  sage:      [82,  121, 111],  // #52796F muted sage
  mint:      [132, 169, 140],  // #84A98C light mint
  cream:     [248, 245, 240],  // #F8F5F0
  warmGray:  [232, 226, 217],  // #E8E2D9
  charcoal:  [45,  52,  54],   // #2D3436
  softGray:  [108, 117, 125],  // #6C757D
  gold:      [184, 134, 11],   // #B8860B
  ivory:     [250, 250, 248],  // #FAFAF8
  red:       [192, 57,  43],   // #C0392B
  amber:     [230, 126, 34],   // #E67E22
  blue:      [36,  113, 163],  // #2471A3
  white:     [255, 255, 255],
  // light tints
  lightGreen:[238, 246, 241],
  lightBlue: [235, 244, 251],
  lightAmber:[255, 248, 231],
  lightRed:  [253, 237, 236],
  lightGold: [255, 243, 205],
  lightBlue2:[214, 234, 248],
};

// ═════════════════════════════════════════════════════════════════════════════
// PDF HELPERS
// ═════════════════════════════════════════════════════════════════════════════

function setFill(doc: jsPDF, col: RGB) { doc.setFillColor(col[0], col[1], col[2]); }
function setDraw(doc: jsPDF, col: RGB) { doc.setDrawColor(col[0], col[1], col[2]); }
function setTxt(doc: jsPDF, col: RGB)  { doc.setTextColor(col[0], col[1], col[2]); }

/** Rounded rectangle. x,y = top-left in jsPDF coords (y increases downward). */
function rrect(
  doc: jsPDF,
  x: number, y: number, w: number, h: number,
  fill: RGB | null, stroke: RGB | null,
  r = 2, lw = 0.5
) {
  if (fill)   setFill(doc, fill);
  if (stroke) { setDraw(doc, stroke); doc.setLineWidth(lw); }
  const style = fill && stroke ? "FD" : fill ? "F" : "D";
  doc.roundedRect(x, y, w, h, r, r, style);
}

/**
 * Proper word-wrap using jsPDF's own string-width measurement.
 * Never breaks mid-word.
 */
function wrapWords(doc: jsPDF, text: string, maxWidth: number): string[] {
  const words = String(text ?? "").split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (doc.getTextWidth(test) <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

/** Draw a smooth arc clockwise from 12-o'clock for a score gauge. */
function drawScoreArc(
  doc: jsPDF,
  cx: number, cy: number, radius: number, lw: number, score: number
) {
  // Background ring
  setDraw(doc, C.warmGray);
  doc.setLineWidth(lw);
  doc.circle(cx, cy, radius, "S");

  // Coloured arc
  const arcColor = score >= 60 ? C.forest : score >= 35 ? C.amber : C.red;
  setDraw(doc, arcColor);
  doc.setLineWidth(lw);
  const arcDeg = (score / 100) * 360;
  const steps  = Math.max(36, Math.round(arcDeg));
  for (let i = 0; i < steps; i++) {
    const a1 = ((-90 + arcDeg * i / steps) * Math.PI) / 180;
    const a2 = ((-90 + arcDeg * (i + 1) / steps) * Math.PI) / 180;
    doc.line(
      cx + radius * Math.cos(a1), cy + radius * Math.sin(a1),
      cx + radius * Math.cos(a2), cy + radius * Math.sin(a2),
    );
  }
}

/** Draw a section label + filler line to the right. */
function sectionLabel(doc: jsPDF, text: string, x: number, y: number, maxX: number) {
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.sage);
  doc.text(text, x, y);
  const tw = doc.getTextWidth(text);
  setDraw(doc, C.warmGray);
  doc.setLineWidth(0.4);
  doc.line(x + tw + 2, y - 1, maxX, y - 1);
} 

async function loadImageAsBase64(url: string): Promise<string> {
  const res = await fetch(url);

  if (!res.ok) {
    throw new Error(`Image fetch failed: ${res.status}`);
  }

  const contentType = res.headers.get("content-type");

  if (!contentType || !contentType.startsWith("image")) {
    const text = await res.text();
    console.error("Invalid image response:", text.slice(0, 200));
    throw new Error("URL did not return an image");
  }

  const arrayBuffer = await res.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString("base64");

  return `data:${contentType};base64,${base64}`;
}

// ═════════════════════════════════════════════════════════════════════════════
// MAIN GENERATOR
// ═════════════════════════════════════════════════════════════════════════════
async function generatePrescriptionPDF(result: AnalysisResult, answers: any): Promise<Buffer> {
  const doc  = new jsPDF({ unit: "mm", format: "a4" });
  const PW   = doc.internal.pageSize.getWidth();   // 210
  const PH   = doc.internal.pageSize.getHeight();  // 297
  const ML   = 14;          // left margin
  const MR   = PW - 14;     // right margin
  const CW   = MR - ML;     // content width  (~182 mm)
  const GAP  = 2.5;

  // ── BACKGROUND ────────────────────────────────────────────────────────────
  setFill(doc, C.ivory);
  doc.rect(0, 0, PW, PH, "F");

  // Left accent bar
  setFill(doc, C.forest);
  doc.rect(0, 0, 4, PH, "F");

  // Top strip
  setFill(doc, C.forest);
  doc.rect(0, 0, PW, 3, "F");

  // ── HEADER ────────────────────────────────────────────────────────────────
  // Logo image
  const logoUrl = "https://res.cloudinary.com/daxjhteb5/image/upload/v1776740481/logomark_ycue4d.png";
  const sign = "https://res.cloudinary.com/dlasb4krd/image/upload/v1777512638/c6sqcqgixopcrrsgnxew.png"

  const logoBase64 = await loadImageAsBase64(logoUrl);
  
  // Load signature image (will be placed at the end)
  let logoBase64sign;
  try {
    logoBase64sign = await loadImageAsBase64(sign);
  } catch (err) {
    console.error("Signature failed:", err);
  }
  
  try {
    doc.addImage(logoBase64, "PNG", 18, 5, 10, 10);
  } catch (error) {
    console.error("Failed to load logo image:", error);
    const LCX = ML + 7, LCY = 12;
    setFill(doc, C.forest);
    doc.circle(LCX, LCY, 7, "F");
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    setTxt(doc, C.white);
    doc.text("R", LCX, LCY + 1, { align: "center" });
    doc.setFontSize(4);
    doc.setFont("helvetica", "normal");
    doc.text("RADIANCE", LCX, LCY + 5, { align: "center" });
  }

  // Clinic name
  const NX = ML + 17;
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.forest);
  doc.text("Radiance 360", NX, 10);
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "normal");
  setTxt(doc, C.sage);
  doc.text("Hair Analysis Insights", NX, 15);

  // Prescriber (right-aligned)
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.charcoal);
  doc.text(PRESCRIBER.name, MR, 10, { align: "right" });
  doc.setFontSize(7);
  doc.setFont("helvetica", "normal");
  setTxt(doc, C.softGray);
  doc.text("Trichologist & Hair Restoration Specialist", MR, 14, { align: "right" });
  doc.setFontSize(6.5);
  setTxt(doc, C.softGray);
  doc.text("danialsagittarius@gmail.com", MR, 18, { align: "right" });

  // Date badge
  const dateStr = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const DBW = 34, DBH = 5.5;
  const DBX = MR - DBW, DBY = 21;
  rrect(doc, DBX, DBY, DBW, DBH, C.warmGray, null, 1.5);
  doc.setFontSize(6.5);
  doc.setFont("helvetica", "normal");
  setTxt(doc, C.softGray);
  doc.text(`DATE: ${dateStr}`, DBX + DBW / 2, DBY + 3.8, { align: "center" });

  // Divider
  setDraw(doc, C.forest);
  doc.setLineWidth(1);
  doc.line(ML, 29, MR, 29);
  setDraw(doc, C.mint);
  doc.setLineWidth(0.3);
  doc.line(ML, 30.2, MR, 30.2);

  // Prescription micro-label
  doc.setFontSize(7);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.sage);
  doc.text("MEDICAL PRESCRIPTION", ML, 34);

  // Faint Rx watermark
  doc.setFontSize(18);
  doc.setFont("helvetica", "bolditalic");
  doc.setTextColor(27, 67, 50);
  doc.setGState(new (doc as any).GState({ opacity: 0.06 }));
  doc.text("℞", MR, 34, { align: "right" });
  doc.setGState(new (doc as any).GState({ opacity: 1 }));

  let y = 39; // cursor — increases downward

  // ── PATIENT STRIP ─────────────────────────────────────────────────────────
  const PSH = 11;
  rrect(doc, ML, y, CW, PSH, C.forest, null, 3);

  doc.setFontSize(6);
  doc.setFont("helvetica", "normal");
  setTxt(doc, C.mint);
  doc.text("PATIENT", ML + 3.5, y + 3.5);

  doc.setFontSize(10.5);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.white);
  doc.text(result.patientName, ML + 3.5, y + 8.5);

  // Right: AGE / GENDER / ID
  const RS = ML + CW * 0.46;
  const CU = (MR - RS) / 3;
  const fields: [string, string][] = [
    ["AGE",    String(answers.age ?? "—")],
    ["GENDER", String(answers.gender ?? "—")],
    ["ID",     `GX-${Date.now().toString().slice(-6)}`],
  ];
  fields.forEach(([lbl, val], i) => {
    const dx = RS + i * CU;
    doc.setFontSize(5.5);
    doc.setFont("helvetica", "normal");
    setTxt(doc, C.mint);
    doc.text(lbl, dx, y + 3.5);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    setTxt(doc, C.white);
    doc.text(val, dx, y + 8.5);
  });

  y += PSH + 2.5;

  // ── ASSESSMENT ROW ────────────────────────────────────────────────────────
  const C1W  = CW * 0.33;
  const C2W  = CW - C1W - GAP;
  const C2X  = ML + C1W + GAP;
  const BOXH = 34;

  // Score box
  rrect(doc, ML, y, C1W, BOXH, C.cream, C.warmGray, 4, 0.6);

  const score   = result.hairScore ?? 0;
  const SCX     = ML + C1W / 2;
  const SCY     = y + BOXH / 2 + 1;
  const ARC_R   = 9;
  const ARC_LW  = 3;

  doc.setFontSize(6);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.sage);
  doc.text("HAIR HEALTH SCORE", SCX, y + 3.5, { align: "center" });

  drawScoreArc(doc, SCX, SCY, ARC_R, ARC_LW, score);

  doc.setFontSize(15);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.charcoal);
  doc.text(String(score), SCX, SCY + 1.5, { align: "center" });
  doc.setFontSize(5.5);
  doc.setFont("helvetica", "normal");
  setTxt(doc, C.softGray);
  doc.text("/ 100", SCX, SCY + 6, { align: "center" });

  const STGY = y + BOXH - 7;
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.forest);
  doc.text(`Stage ${result.hairStage}`, SCX, STGY, { align: "center" });
  doc.setFontSize(6.5);
  doc.setFont("helvetica", "normal");
  setTxt(doc, C.softGray);
  doc.text(result.stageName ?? "", SCX, STGY + 4.5, { align: "center" });

  // Diagnosis box
  rrect(doc, C2X, y, C2W, BOXH, C.cream, C.warmGray, 4, 0.6);

  doc.setFontSize(6.5);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.sage);
  doc.text("DIAGNOSIS & CONDITION", C2X + 2.5, y + 3.5);

  setDraw(doc, C.mint);
  doc.setLineWidth(0.3);
  doc.line(C2X + 2.5, y + 5, C2X + C2W - 2.5, y + 5);

  const DIAG_TXT_W  = C2W - 9;
  const BOX_BOTTOM  = y + BOXH - 7;
  let dy = y + 9;

  for (const point of (result.riskFactors?.length ? [] : []).concat(
    (result as any).diagnosisPoints ?? []
  ).concat(
    // fallback: build from conditionSummary
    []
  )) {
    if (dy > BOX_BOTTOM) break;
    const wrapped = wrapWords(doc, point, DIAG_TXT_W);
    doc.setFontSize(5.5);
    setFill(doc, C.forest);
    doc.circle(C2X + 4, dy + 0.8, 1.2, "F");
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    setTxt(doc, C.charcoal);
    doc.text(wrapped[0] ?? "", C2X + 7, dy + 1.5);
    dy += 4.5;
  }

  // Build diagnosis bullet points from available data
  const diagPoints: string[] = [];
  if (result.conditionSummary) {
    // Split summary into sentences as bullet points
    result.conditionSummary
      .split(/(?<=[.!?])\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .forEach((s) => diagPoints.push(s.trim()));
  }
  if (result.hairStage !== undefined) {
    diagPoints.unshift(`Androgenetic Alopecia – Stage ${result.hairStage} (${result.stageName})`);
  }

  dy = y + 9;
  for (const point of diagPoints.slice(0, 4)) {
    if (dy > BOX_BOTTOM) break;
    const wrapped = wrapWords(doc, point, DIAG_TXT_W);
    for (let li = 0; li < Math.min(wrapped.length, 2); li++) {
      if (dy > BOX_BOTTOM) break;
      if (li === 0) {
        setFill(doc, C.forest);
        doc.circle(C2X + 4, dy + 0.8, 1.2, "F");
      }
      doc.setFontSize(7);
      doc.setFont("helvetica", "normal");
      setTxt(doc, C.charcoal);
      doc.text(wrapped[li], C2X + 7, dy + 1.5);
      dy += 4.5;
    }
    dy += 0.8;
  }

  // Risk tags row at bottom of diagnosis box
  if (result.riskFactors?.length) {
    const RY = y + BOXH - 6;
    doc.setFontSize(5.5);
    doc.setFont("helvetica", "bold");
    setTxt(doc, C.softGray);
    doc.text("RISKS:", C2X + 2.5, RY + 1.5);
    let rx = C2X + 13;
    for (const risk of result.riskFactors.slice(0, 3)) {
      doc.setFontSize(5.5);
      const tw  = doc.getTextWidth(risk);
      const rw  = tw + 3.5;
      if (rx + rw > C2X + C2W - 2) break;
      rrect(doc, rx, RY - 0.5, rw, 4.5, C.lightGold, null, 1.5);
      doc.setFont("helvetica", "bold");
      setTxt(doc, C.gold);
      doc.text(risk, rx + 1.8, RY + 2.8);
      rx += rw + 1.5;
    }
  }

  y += BOXH + 2.5;

  // ── TREATMENT PLAN HEADER ─────────────────────────────────────────────────
  sectionLabel(doc, "PRESCRIBED TREATMENT PLAN", ML, y, MR);
  y += 3.5;

  // Doctor alert
  if (result.doctorConsultation && result.doctorReason) {
    const AH = 8;
    rrect(doc, ML, y, CW, AH, C.lightRed, C.red, 3, 0.6);
    setFill(doc, C.red);
    doc.circle(ML + 4, y + AH / 2, 2.5, "F");
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    setTxt(doc, C.white);
    doc.text("!", ML + 4, y + AH / 2 + 1.5, { align: "center" });
    doc.setFont("helvetica", "bold");
    setTxt(doc, C.red);
    doc.text("MEDICAL CONSULTATION REQUIRED", ML + 8.5, y + 3);
    const rl = wrapWords(doc, result.doctorReason, CW - 12);
    doc.setFontSize(6.5);
    doc.setFont("helvetica", "normal");
    setTxt(doc, C.charcoal);
    doc.text(rl[0] ?? "", ML + 8.5, y + 6.5);
    y += AH + 2;
  }

  // Safety notes
  if (result.safetyNotes?.length) {
    for (const note of result.safetyNotes.slice(0, 2)) {
      const nl   = wrapWords(doc, note, CW - 12);
      const NAH  = Math.max(8, nl.length * 4 + 6);
      rrect(doc, ML, y, CW, NAH, C.lightAmber, C.amber, 3, 0.5);
      setFill(doc, C.amber);
      doc.circle(ML + 4, y + NAH / 2, 2.5, "F");
      doc.setFontSize(6.5);
      doc.setFont("helvetica", "bold");
      setTxt(doc, C.white);
      doc.text("i", ML + 4, y + NAH / 2 + 1.5, { align: "center" });
      doc.setFont("helvetica", "bold");
      setTxt(doc, C.amber);
      doc.text("IMPORTANT SAFETY NOTE", ML + 8.5, y + 3.5);
      doc.setFont("helvetica", "normal");
      setTxt(doc, C.charcoal);
      nl.forEach((line, li) => doc.text(line, ML + 8.5, y + 7 + li * 4));
      y += NAH + 2;
    }
  }

  // ── PRODUCT CARDS ─────────────────────────────────────────────────────────
  const BW    = 8.5;   // badge column width
  const NX_P  = ML + BW + 5;  // name start x

  for (const product of result.recommendedProducts) {
    const isRx    = product.type === "treatment";
    const tagCol  = isRx ? C.forest : C.blue;
    const bgCol   = isRx ? C.lightGreen : C.lightBlue;
    const CARD_H  = 14;

    rrect(doc, ML, y, CW, CARD_H, bgCol, tagCol, 3.5, 0.5);

    // Left type badge
    rrect(doc, ML + 1.5, y + 1.5, BW, CARD_H - 3, tagCol, null, 2.5);
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    setTxt(doc, C.white);
    doc.text(isRx ? "Rx" : "SC", ML + 1.5 + BW / 2, y + CARD_H / 2 + 1.5, { align: "center" });

    // Product name
    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    setTxt(doc, C.charcoal);
    doc.text(product.name, NX_P, y + 5);

    // Priority badge — placed right after name
    const pri     = product.priority ?? "primary";
    const priTxt  = pri === "primary" ? "PRIMARY" : "SECONDARY";
    const priBg   = pri === "primary" ? C.lightGreen : C.lightAmber;
    const priCol  = pri === "primary" ? C.forest : C.amber;
    doc.setFontSize(5.5);
    doc.setFont("helvetica", "bold");
    const priTW   = doc.getTextWidth(priTxt);
    const priBW   = priTW + 3.5;
    const nameW   = doc.getTextWidth(product.name);
    doc.setFontSize(9); // restore to measure name correctly
    const nameWPx = doc.getTextWidth(product.name);
    doc.setFontSize(5.5);
    const priX    = Math.min(NX_P + nameWPx + 2.5, MR - 28 - priBW);
    rrect(doc, priX, y + 1.5, priBW, 4, priBg, null, 1.5);
    doc.setFont("helvetica", "bold");
    setTxt(doc, priCol);
    doc.text(priTxt, priX + 1.8, y + 4.5);

    // Quantity — right-aligned same row
    const qtyStr = `QTY: ${(product as any).quantity ?? "1 bottle"}`;
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    setTxt(doc, tagCol);
    doc.text(qtyStr, MR - 1.5, y + 5, { align: "right" });

    // Ingredient pills (bottom row)
    let px = NX_P;
    const PY = y + 10;
    doc.setFontSize(5.5);
    for (const ing of (product.keyIngredients ?? []).slice(0, 4)) {
      const itw = doc.getTextWidth(ing);
      const iw  = itw + 3.5;
      if (px + iw > MR - 1.5) break;
      rrect(doc, px, PY - 1.5, iw, 4, C.lightBlue2, null, 1.5);
      doc.setFont("helvetica", "bold");
      setTxt(doc, C.blue);
      doc.text(ing, px + 1.8, PY + 1.5);
      px += iw + 1.5;
    }

    y += CARD_H + 2;
  }

  y += 1;

  // ── DIRECTIONS FOR USE ────────────────────────────────────────────────────
  if (result.usageInstructions?.length) {
    sectionLabel(doc, "DIRECTIONS FOR USE", ML, y, MR);
    y += 3.5;

    const DCW      = CW / 3;
    const DIR_KEYS = ["howToUse", "frequency", "timing"] as const;
    const DIR_HDRS = ["HOW TO USE", "FREQUENCY", "BEST TIME"];
    const LH       = 4;

    for (const inst of result.usageInstructions) {
      // Word-wrap each column
      const colLines = DIR_KEYS.map((k) =>
        wrapWords(doc, (inst as any)[k] ?? "—", DCW - 4.5)
      );
      const maxLines = Math.max(...colLines.map((cl) => cl.length));
      const INST_H   = Math.max(12, 5 + maxLines * LH + 3.5);

      rrect(doc, ML, y, CW, INST_H, C.cream, C.warmGray, 3, 0.5);

      // Header bar
      setFill(doc, C.warmGray);
      doc.rect(ML, y, CW, 5, "F");
      doc.setFontSize(7.5);
      doc.setFont("helvetica", "bold");
      setTxt(doc, C.charcoal);
      doc.text(inst.product, ML + 2.5, y + 3.5);

      // Three columns
      for (let i = 0; i < 3; i++) {
        const cx = ML + i * DCW + 2.5;
        doc.setFontSize(5.5);
        doc.setFont("helvetica", "bold");
        setTxt(doc, C.sage);
        doc.text(DIR_HDRS[i], cx, y + 8.5);
        colLines[i].forEach((line, li) => {
          doc.setFontSize(7);
          doc.setFont("helvetica", "normal");
          setTxt(doc, C.charcoal);
          doc.text(line, cx, y + 8.5 + (li + 1) * LH);
        });
      }

      y += INST_H + 2;
    }
  }

  y += 1;

  // ── PROGNOSIS & FOLLOW-UP ─────────────────────────────────────────────────
  const HALF_W    = (CW - GAP) / 2;
  const PTXT_W    = HALF_W - 5;
  const progLines = wrapWords(doc, result.prognosis ?? "", PTXT_W);
  const LHP       = 4;
  const PROG_H    = Math.max(12, 5 + progLines.length * LHP + 2);

  // Prognosis box
  rrect(doc, ML, y, HALF_W, PROG_H, C.cream, C.warmGray, 3, 0.5);
  doc.setFontSize(6);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.sage);
  doc.text("PROGNOSIS", ML + 2.5, y + 3.5);
  progLines.forEach((line, li) => {
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "normal");
    setTxt(doc, C.charcoal);
    doc.text(line, ML + 2.5, y + 3.5 + (li + 1) * LHP);
  });

  // Follow-up box
  const FUX = ML + HALF_W + GAP;
  rrect(doc, FUX, y, HALF_W, PROG_H, C.lightAmber, C.amber, 3, 0.5);
  doc.setFontSize(6);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.amber);
  doc.text("FOLLOW-UP SCHEDULE", FUX + 2.5, y + 3.5);
  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.gold);
  doc.text(result.followUpTimeline ?? "Reassess in 12 weeks", FUX + 2.5, y + PROG_H / 2 + 1.5);
  doc.setFontSize(5.5);
  doc.setFont("helvetica", "normal");
  setTxt(doc, C.softGray);
  doc.text("Progress photos required at each visit", FUX + 2.5, y + PROG_H - 2.5);

  y += PROG_H + 3.5;

  // ── SIGNATURE SECTION (BEFORE FOOTER) ─────────────────────────────────────
  // Reserve space for signature at bottom - calculate from page bottom
  const SIGNATURE_HEIGHT = 35; // Height needed for signature
  const FOOTER_HEIGHT = 10;    // Space for footer
  const SIGNATURE_Y = PH - FOOTER_HEIGHT - SIGNATURE_HEIGHT;
  
  // Add signature if it loaded successfully and there's space
  if (logoBase64sign) {
    // If current content is approaching signature area, add new page
    if (y > SIGNATURE_Y - 5) {
      doc.addPage();
      // Redraw background on new page
      setFill(doc, C.ivory);
      doc.rect(0, 0, PW, PH, "F");
      setFill(doc, C.forest);
      doc.rect(0, 0, 4, PH, "F");
      setFill(doc, C.forest);
      doc.rect(0, 0, PW, 3, "F");
      y = 20; // Reset y position for new page
    }
    
    // Position signature at bottom of current page
    const signatureY = Math.max(y + 5, SIGNATURE_Y);
    
    // Add signature label
    doc.setFontSize(6);
    doc.setFont("helvetica", "bold");
    setTxt(doc, C.sage);
    doc.text("PRESCRIBER SIGNATURE", ML, signatureY);
    
    // Add signature image
    try {
      doc.addImage(logoBase64sign, "PNG", ML, signatureY + 2, 30, 25);
    } catch (err) {
      console.error("Failed to add signature image:", err);
    }
    
    // Add prescriber name below signature
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    setTxt(doc, C.charcoal);
    doc.text(PRESCRIBER.name, ML, signatureY + 28);
    doc.setFontSize(6);
    doc.setFont("helvetica", "normal");
    setTxt(doc, C.softGray);
    doc.text("Trichologist & Hair Restoration Specialist", ML, signatureY + 32);
    
    y = signatureY + SIGNATURE_HEIGHT;
  }

  // ── FOOTER ────────────────────────────────────────────────────────────────
  // Position footer at absolute bottom
  const footerY = PH - 8;
  
  setDraw(doc, C.warmGray);
  doc.setLineWidth(0.4);
  doc.line(ML, footerY, MR, footerY);
 
  // Footer text centered
  const footer = "Installation · Valid 12 weeks from issue · For medical use only · Not a substitute for in-person clinical evaluation";
  doc.setFontSize(5.5);
  setTxt(doc, C.softGray);
  doc.text(footer, PW / 2, footerY + 3, { align: "center" });

  // Clinic name right-aligned
  doc.setFontSize(6.5);
  doc.setFont("helvetica", "bold");
  setTxt(doc, C.forest);
  doc.text("Radiance 360", MR, footerY + 3, { align: "right" });

  return Buffer.from(doc.output("arraybuffer"));
}

// ═════════════════════════════════════════════════════════════════════════════
// EMAIL FUNCTION
// ═════════════════════════════════════════════════════════════════════════════
async function sendPrescriptionEmail(
  email: string,
  patientName: string,
  pdfBuffer: Buffer,
  newName: string
): Promise<boolean> {
  try {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: EMAIL_USER, pass: EMAIL_PASSWORD },
    });
    await transporter.sendMail({
      from: `"Radiance 360" <${EMAIL_USER}>`,
      to: email,
      subject: "Your Personalized Hair Treatment Plan - Radiance",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="color: #1B4332;">Hello ${patientName},</h2>
          <p>Your personalized hair loss treatment plan has been prepared by ${PRESCRIBER.name}.</p>
          <p>Please find your detailed prescription attached. Review the instructions carefully and follow the recommended treatment protocol.</p>
          <div style="background: #f5f5f5; padding: 15px; border-left: 4px solid #1B4332; margin: 20px 0;">
            <strong>Next Steps:</strong><br>
            1. Review your prescription<br>
            2. Follow usage instructions<br>
            3. Schedule follow-up as indicated<br>
            4. Take progress photos monthly
          </div>
          <p>Best regards,<br><strong>${PRESCRIBER.name}</strong><br>Radiance Hair Clinic</p>
          <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
          <p style="font-size: 12px; color: #666;">
            This is an automated message. For questions, contact us at email or whatsapp.
          </p>
        </div>
      `,
      attachments: [{
        filename: newName,
        content: pdfBuffer,
        contentType: "application/pdf",
      }],
    });
    return true;
  } catch (err) {
    console.error("Email sending error:", err);
    return false;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// API ROUTES
// ═════════════════════════════════════════════════════════════════════════════
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, result, answers, phone, checkoutItems } = body;

    // ✅ FIX: checkoutItems is an array
    console.log("Variant IDs:", checkoutItems?.map((i: any) => i.variant_id));

    if (!email || !result) {
      return NextResponse.json({ error: "Email and result are required" }, { status: 400 });
    }

    // Validate checkoutItems
    if (!checkoutItems || !Array.isArray(checkoutItems) || checkoutItems.length === 0) {
      return NextResponse.json({ error: "No checkout items provided" }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const pdfFilename = `Radiance_Prescription_${result.patientName.replace(/\s+/g, "_")}.pdf`;

    // Step 1: Generate Shopify checkout link
    let checkoutUrl = "";
    try {
      const checkoutRes = await fetch(
        `${process.env.PRODUCTION_URL}/api/shopify/multi-checkout/`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: checkoutItems.map((i: any) => ({
              variant_id: String(i.variant_id),
              quantity: 1,
            })),
          }),
        }
      );
      const checkoutData = await checkoutRes.json();
      if (!checkoutRes.ok || !checkoutData.checkout_url) {
        throw new Error(checkoutData.error ?? "Could not generate checkout link.");
      }
      checkoutUrl = checkoutData.checkout_url;
    } catch (err) {
      console.error("Checkout generation error:", err);
      return NextResponse.json({ error: "Failed to generate checkout link" }, { status: 502 });
    }

    const pdfBuffer = await generatePrescriptionPDF(result, answers);

    const whatsApp = await sendToDjango(normalizedEmail, phone, pdfBuffer, pdfFilename, checkoutUrl);

    // Step 4: Send email – keep original PDF name
    const pdfPath = whatsApp.data.pdf;
    console.log("PDF Path:", pdfPath);
    // Extract original name from the returned path, or fallback to pdfFilename
    const originalName = pdfPath.split("/").pop() || pdfFilename;

    const emailSent = await sendPrescriptionEmail(normalizedEmail, result.patientName, pdfBuffer, originalName);
    if (!emailSent) {
      return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
    }

    // Step 5: Update database
    const col = await getContactsCol();
    await col.updateOne(
      { email: normalizedEmail },
      {
        $set: {
          analysisCompleted: true,
          analysisCompletedAt: new Date(),
          prescriber: PRESCRIBER.name,
        },
      }
    );

    // Step 6: Return checkout URL
    return NextResponse.json(
      { success: true, message: "Prescription generated and sent successfully", checkout_url: checkoutUrl },
      { status: 200 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[/api/send-prescription]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export function GET() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}