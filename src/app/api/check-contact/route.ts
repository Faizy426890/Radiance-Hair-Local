// app/api/check-contact/route.ts
// Check if email has already completed AI analysis (blocked for 90 days)
// If not completed or no record exists, allow to proceed

import { NextRequest, NextResponse } from "next/server";
import { MongoClient } from "mongodb";

const URI = process.env.MONGODB_URI as string;
const DB  = "hairquiz";
const COL_CONTACTS = "contacts";

// ── Singleton client (survives hot-reload in dev via globalThis) ──────────────
declare global {
  // eslint-disable-next-line no-var
  var _mongoClient: MongoClient | undefined;
}

async function getContactsCol() {
  if (!global._mongoClient) {
    global._mongoClient = new MongoClient(URI);
    await global._mongoClient.connect();
  }
  return global._mongoClient.db(DB).collection(COL_CONTACTS);
}

// ── POST /api/check-contact ───────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  let body: { email?: string; phone?: string };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { email, phone } = body;

  if (!email || !phone) {
    return NextResponse.json(
      { error: "email and phone are required" },
      { status: 400 }
    );
  }

  const normalizedEmail = email.toLowerCase().trim();

  try {
    const col = await getContactsCol();

    // Check if email exists AND has completed analysis
    const existing = await col.findOne({ email: normalizedEmail });
    // const existing: any = false

    if (existing && existing.analysisCompleted) {
      // Email has completed analysis - block for 90 days
      return NextResponse.json(
        { blocked: true, createdAt: existing.analysisCompletedAt },
        { status: 200 }
      );
    }

    // If no record exists, create it. If record exists but not completed, update it.
    if (!existing) {
      await col.insertOne({
        email: normalizedEmail,
        phone: phone.trim(),
        createdAt: new Date(),
        analysisCompleted: false,
        analysisCompletedAt: null,
      });
    }

    return NextResponse.json({ blocked: false }, { status: 200 });
  } catch (err: unknown) {
    console.error("MongoDB error:", err);
    return NextResponse.json({ error: "Database error" }, { status: 500 });
  }
}

// Block all other methods cleanly
export function GET()    { return NextResponse.json({ error: "Method not allowed" }, { status: 405 }); }
export function PUT()    { return NextResponse.json({ error: "Method not allowed" }, { status: 405 }); }
export function DELETE() { return NextResponse.json({ error: "Method not allowed" }, { status: 405 }); }
