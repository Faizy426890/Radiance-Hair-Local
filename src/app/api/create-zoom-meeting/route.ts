import { NextResponse } from "next/server";
import axios from "axios";
import nodemailer from "nodemailer";

// ── Credentials ────────────────────────────────────────────────
const ZOOM_ACCOUNT_ID    = process.env.ZOOM_ACCOUNT_ID    || "e7MXQE2JS7ub1DP2QZtMPg";
const ZOOM_CLIENT_ID     = process.env.ZOOM_CLIENT_ID     || "Ww_CUMlMQOC8WvaY6dg7Jg";
const ZOOM_CLIENT_SECRET = process.env.ZOOM_CLIENT_SECRET || "TfIXQBqTHKNHXD4J8LuvxGVUYVpZ645J";

const EMAIL_USER     = "su92-bssem-f22-054@superior.edu.pk";
const EMAIL_PASSWORD = "fbap hqqo jlxc ytnn";

// ─────────────────────────────────────────────────────────────
// 🔐 Get Access Token  (exact pattern from your working snippet)
// ─────────────────────────────────────────────────────────────
async function getAccessToken(): Promise<string> {
  const res = await axios.post(
    `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${ZOOM_ACCOUNT_ID}`,
    {},
    {
      headers: {
        Authorization:
          "Basic " +
          Buffer.from(`${ZOOM_CLIENT_ID}:${ZOOM_CLIENT_SECRET}`).toString("base64"),
      },
    }
  ); 
  return res.data.access_token;
}

// ─────────────────────────────────────────────────────────────
// 🎥 Create Meeting — /users/me/meetings (your working pattern)
// ─────────────────────────────────────────────────────────────
async function createMeeting(token: string, startTime: string, patientName: string) {
  const res = await axios.post(
    "https://api.zoom.us/v2/users/me/meetings",
    {
      topic:      `Hair Consultation – ${patientName}`,
      type:       2,
      start_time: new Date(startTime).toISOString(),
      duration:   60,
      timezone:   "Asia/Karachi",
      agenda:     "Hair Loss Doctor Consultation via Radiance360",
     settings: {
  join_before_host: true,
  approval_type: 0,
  waiting_room: false,
  auto_recording: "cloud",
}
    },
    {
      headers: {
        Authorization:  `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    }
  );
  return res.data;
}

// ─────────────────────────────────────────────────────────────
// 📧 Send confirmation email with Zoom link
// ─────────────────────────────────────────────────────────────
async function sendConfirmationEmail(
  toEmail: string,
  patientName: string,
  meetingLink: string,
  startTime: string,
  timeSlot: string
) {
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: EMAIL_USER, pass: EMAIL_PASSWORD },
  });

  const formattedDate = new Date(startTime).toLocaleDateString("en-PK", {
    weekday: "long",
    year:    "numeric",
    month:   "long",
    day:     "numeric",
    timeZone: "Asia/Karachi",
  });

  const html = `
    <!DOCTYPE html><html><head><meta charset="utf-8"/>
    <style>
      body{font-family:Georgia,serif;background:#fafaf8;margin:0;padding:0}
      .container{max-width:560px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e5e5e0}
      .header{background:#3a6b2c;padding:32px 36px}
      .header h1{color:white;margin:0;font-size:22px;font-weight:700}
      .header p{color:rgba(255,255,255,0.75);margin:6px 0 0;font-size:13px;font-family:sans-serif}
      .body{padding:32px 36px}
      .info-box{background:#f0f0ed;border-radius:12px;padding:20px 24px;margin:20px 0}
      .info-row{display:flex;justify-content:space-between;margin-bottom:10px}
      .info-row:last-child{margin-bottom:0}
      .info-label{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:#888880;font-family:sans-serif}
      .info-value{font-size:14px;color:#111;font-weight:600;font-family:sans-serif}
      .cta-btn{display:block;background:#3a6b2c;color:white;text-decoration:none;text-align:center;padding:16px 24px;border-radius:12px;font-size:15px;font-weight:700;margin:24px 0;font-family:sans-serif}
      .note{font-size:12px;color:#888880;font-family:sans-serif;line-height:1.6;margin-top:20px;padding-top:20px;border-top:1px solid #e5e5e0}
      .footer{background:#f0f0ed;padding:16px 36px;text-align:center}
      .footer p{font-size:11px;color:#aaa;margin:0;font-family:sans-serif}
    </style></head><body>
    <div class="container">
      <div class="header">
        <h1>Your Consultation is Confirmed</h1>
        <p>Radiance360 Hair Analysis</p>
      </div>
      <div class="body">
        <p style="font-size:16px;color:#111;margin-bottom:20px">Dear ${patientName},</p>
        <p style="font-size:14px;color:#555;font-family:sans-serif;line-height:1.7">
          Your doctor consultation has been successfully scheduled. Please join at your appointed time.
        </p>
        <div class="info-box">
          <div class="info-row"><span class="info-label">Date</span><span class="info-value">${formattedDate}</span></div>
          <div class="info-row"><span class="info-label">Time Slot</span><span class="info-value">${timeSlot} (PKT)</span></div>
          <div class="info-row"><span class="info-label">Duration</span><span class="info-value">1 Hour</span></div>
          <div class="info-row"><span class="info-label">Platform</span><span class="info-value">Zoom Video Call</span></div>
        </div>
        <a href="${meetingLink}" class="cta-btn">Join Zoom Meeting →</a>
        <p class="note">
          Please join 2–3 minutes early. Ensure your camera and mic are working.<br/>
          Meeting link: <a href="${meetingLink}" style="color:#3a6b2c">${meetingLink}</a>
        </p>
      </div>
      <div class="footer"><p>© ${new Date().getFullYear()} Radiance360 · Secure Zoom</p></div>
    </div>
    </body></html>
  `;

  await transporter.sendMail({
    from:    `"Radiance360 Hair Analysis" <${EMAIL_USER}>`,
    to:      toEmail,
    subject: `✅ Your Doctor Consultation – ${formattedDate} at ${timeSlot}`,
    html,
  });
}

// ─────────────────────────────────────────────────────────────
// 🚀 POST handler
// ─────────────────────────────────────────────────────────────
export async function POST(req: Request) {
  const debugLog = (step: string, data?: any) => {
    console.log(`\n================ ${step} ================`);
    if (data) console.log(JSON.stringify(data, null, 2));
    console.log(`========================================\n`);
  };

  try {
    debugLog("API HIT");

    const body = await req.json();
    debugLog("REQUEST BODY", body);

    const { email, patientName, startTime, timeSlot } = body;

    if (!email || !startTime) {
      debugLog("VALIDATION FAILED", { email, startTime });

      return NextResponse.json(
        {
          success: false,
          stage: "validation",
          error: "Missing required fields: email and startTime",
        },
        { status: 400 }
      );
    }

    // ─────────────────────────────
    // 1. GET ZOOM TOKEN
    // ─────────────────────────────
    debugLog("GETTING ZOOM TOKEN");

    const token = await getAccessToken();

    debugLog("ZOOM TOKEN RECEIVED", {
      tokenPreview: token?.slice(0, 30) + "...",
    });

    // ─────────────────────────────
    // 2. CREATE MEETING
    // ─────────────────────────────
    debugLog("CREATING ZOOM MEETING");

    const meeting = await createMeeting(
      token,
      startTime,
      patientName || "Patient"
    );

    debugLog("MEETING CREATED SUCCESSFULLY", {
      id: meeting.id,
      join_url: meeting.join_url,
      start_url: meeting.start_url,
      status: meeting.status,
    });

    // ─────────────────────────────
    // 3. BOT CALL (SAFE WRAPPED)
    // ─────────────────────────────
    let botResult = null;

    try {
      debugLog("CALLING BOT SERVICE");

      botResult = await axios.post("https://api.radiance360.shop/schedule-bot", {
        start_url: meeting.start_url,
        start_time: startTime,
        patientName: patientName || "Patient",
      });

      debugLog("BOT SUCCESS", botResult.data);
    } catch (botErr: any) {
      debugLog("BOT FAILED (NON-FATAL)", {
        message: botErr.message,
        data: botErr?.response?.data,
      });
    }

    // ─────────────────────────────
    // 4. EMAIL (SAFE WRAPPED)
    // ─────────────────────────────
    try {
      debugLog("SENDING EMAIL");

      await sendConfirmationEmail(
        email,
        patientName || "Patient",
        meeting.join_url,
        startTime,
        timeSlot || startTime
      );

      debugLog("EMAIL SENT SUCCESSFULLY");
    } catch (emailErr: any) {
      debugLog("EMAIL FAILED (NON-FATAL)", {
        message: emailErr.message,
      });
    }

    // ─────────────────────────────
    // 5. FINAL RESPONSE
    // ─────────────────────────────
    debugLog("FINAL RESPONSE RETURNING");

    return NextResponse.json({
      success: true,
      stage: "completed",
      meeting_link: meeting.join_url,
      start_url: meeting.start_url,
      meeting_id: meeting.id,

      // debugging info (remove in prod if needed)
      bot_status: botResult ? "success" : "failed_or_skipped",
    });
  } catch (err: any) {
    console.error("\n❌ GLOBAL ERROR CAUGHT ❌");
    console.error("Message:", err.message);
    console.error("Response Data:", err?.response?.data);
    console.error("Stack:", err?.stack);

    return NextResponse.json(
      {
        success: false,
        stage: "global_error",
        error: err?.response?.data || err.message,
      },
      { status: 500 }
    );
  }
}