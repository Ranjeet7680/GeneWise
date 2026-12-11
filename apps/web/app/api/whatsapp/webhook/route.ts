import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

const DEFAULT_VERIFY_TOKEN = "genewise_whatsapp_verify_token_2026";
const DEFAULT_PHONE_NUMBER_ID = "1525285697328816";

function getVerifyToken(): string {
  return process.env.WHATSAPP_VERIFY_TOKEN || process.env.VERIFY_TOKEN || DEFAULT_VERIFY_TOKEN;
}

function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const appSecret = process.env.WHATSAPP_APP_SECRET || process.env.APP_SECRET;
  if (!appSecret || !signatureHeader) {
    return true;
  }
  const parts = signatureHeader.split("=");
  const signatureHash = parts[1] || "";
  const expectedHash = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest("hex");
  if (signatureHash.length !== expectedHash.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(signatureHash), Buffer.from(expectedHash));
}

/**
 * Meta WhatsApp Business Cloud API Webhook Verification Handshake
 * GET /api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...
 */
export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get("hub.mode");
  const token = req.nextUrl.searchParams.get("hub.verify_token");
  const challenge = req.nextUrl.searchParams.get("hub.challenge");

  if (mode === "subscribe" && token === getVerifyToken() && challenge !== null) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json(
    {
      error: "Webhook verification failed",
      hint: "Provide matching hub.mode=subscribe and hub.verify_token",
    },
    { status: 403 }
  );
}

/**
 * Meta WhatsApp Business Cloud API Webhook Event Receiver
 * POST /api/whatsapp/webhook
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyMetaSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid X-Hub-Signature-256" }, { status: 403 });
  }

  let body: any = {};
  try {
    body = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  // Forward to external WhatsApp Jasper's Market service if configured
  const waGatewayUrl = process.env.WHATSAPP_OTP_SERVICE_URL?.replace(/\/+$/, "");
  if (waGatewayUrl && !waGatewayUrl.includes("127.0.0.1") && !waGatewayUrl.includes("localhost")) {
    try {
      await fetch(`${waGatewayUrl}/webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(signature ? { "x-hub-signature-256": signature } : {}),
        },
        body: rawBody,
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      // Do not fail webhook 200 ack to Meta on transient downstream errors
    }
  }

  // Process inbound OTP trigger & attribution logging cleanly on Vercel Serverless
  if (body?.object === "whatsapp_business_account" && Array.isArray(body.entry)) {
    for (const entry of body.entry) {
      for (const change of entry.changes || []) {
        const value = change?.value;
        if (!value) continue;

        const senderPhoneNumberId = value.metadata?.phone_number_id || DEFAULT_PHONE_NUMBER_ID;
        for (const msg of value.messages || []) {
          const textBody = msg?.text?.body?.trim();
          if (textBody === "Get started" || textBody === "Try it out") {
            console.log(
              JSON.stringify({
                event_name: "entry_source_attributed",
                schema_version: 1,
                source_surface:
                  textBody === "Get started" ? "developer_docs" : "simplified_devx_onboarding",
                inbound_message_id: msg.id,
                receiver_phone_number_id: senderPhoneNumberId,
                event_timestamp: msg.timestamp ?? null,
              })
            );
          }
        }
      }
    }
  }

  return new NextResponse("EVENT_RECEIVED", {
    status: 200,
    headers: { "Content-Type": "text/plain" },
  });
}
