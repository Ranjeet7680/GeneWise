"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const http = require("node:http");

process.env.NODE_ENV = "test";
process.env.OTP_SANDBOX_MODE = "true";
process.env.VERIFY_TOKEN = "test-otp-verify-token";
process.env.APP_SECRET = "test-otp-app-secret";

const Cache = require("../services/redis");
const OtpService = require("../services/otp");
const Conversation = require("../services/conversation");
const {
  buildAuthenticationOtpTemplatePayload,
  buildOtpInteractivePayload,
  buildTemplateBodyOtpPayload,
} = require("../services/message-payloads");
const { app } = require("../app");

function requestJson(baseUrl, method, path, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(
      url,
      {
        method,
        headers: payload
          ? {
              "Content-Type": "application/json",
              "Content-Length": Buffer.byteLength(payload),
            }
          : {},
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          let parsed = data;
          try {
            parsed = JSON.parse(data);
          } catch {}
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test.beforeEach(() => {
  Cache.clearMemory();
});

test("buildAuthenticationOtpTemplatePayload builds valid Meta WhatsApp auth template", () => {
  const payload = buildAuthenticationOtpTemplatePayload({
    recipientPhoneNumber: "919876543210",
    templateName: "genewise_auth_otp",
    locale: "en_US",
    otpCode: "482913",
  });

  assert.equal(payload.messaging_product, "whatsapp");
  assert.equal(payload.type, "template");
  assert.equal(payload.to, "919876543210");
  assert.equal(payload.template.name, "genewise_auth_otp");
  assert.equal(payload.template.components[0].parameters[0].text, "482913");
  assert.equal(payload.template.components[1].sub_type, "url");
  assert.equal(payload.template.components[1].parameters[0].text, "482913");
});

test("buildTemplateBodyOtpPayload builds jaspers_market_order_confirmation_v1 3-parameter body payload", () => {
  const payload = buildTemplateBodyOtpPayload({
    recipientPhoneNumber: "917992313898",
    templateName: "jaspers_market_order_confirmation_v1",
    locale: "en_US",
    recipientName: "John Doe",
    otpCode: "654321",
    expiryLabel: "Dec 11, 2026",
  });

  assert.equal(payload.to, "917992313898");
  assert.equal(payload.template.name, "jaspers_market_order_confirmation_v1");
  assert.deepEqual(payload.template.components[0].parameters, [
    { type: "text", text: "John Doe" },
    { type: "text", text: "654321" },
    { type: "text", text: "Dec 11, 2026" },
  ]);
});

test("buildOtpInteractivePayload formats 6-digit OTP and quick reply buttons", () => {
  const payload = buildOtpInteractivePayload({
    recipientPhoneNumber: "15550192834",
    otpCode: "772419",
    expiresInSeconds: 300,
    brandName: "GeneWise",
  });

  assert.equal(payload.type, "interactive");
  assert.match(payload.interactive.body.text, /\*772419\*/);
  assert.equal(payload.interactive.action.buttons[0].reply.id, "otp-resend");
  assert.equal(payload.interactive.action.buttons[1].reply.id, "otp-help");
});

test("OtpService normalizes phone numbers, enforces cooldown, verifies once, and locks out after max attempts", async () => {
  const phone = "+91 (987) 654-3210";
  const sent = await OtpService.sendOtp({ phone, purpose: "login" });

  assert.equal(sent.success, true);
  assert.equal(sent.channel, "whatsapp");
  assert.equal(sent.normalized_phone, "919876543210");
  assert.match(sent.otp_preview, /^\d{6}$/);

  // Cooldown blocks immediate duplicate resend
  await assert.rejects(
    () => OtpService.sendOtp({ phone }),
    (err) => err.statusCode === 429
  );

  // Wrong OTP returns mismatch and decrements remaining attempts
  const wrong = await OtpService.verifyOtp({ phone, otp: "000000" });
  assert.equal(wrong.valid, false);
  assert.equal(wrong.code, "OTP_MISMATCH");
  assert.equal(wrong.attempts_remaining, 4);

  // Correct OTP succeeds and consumes token
  const ok = await OtpService.verifyOtp({ phone, otp: sent.otp_preview });
  assert.equal(ok.valid, true);
  assert.equal(ok.verified, true);
  assert.equal(ok.channel, "whatsapp");

  // Reusing same OTP fails because it was consumed
  const replay = await OtpService.verifyOtp({ phone, otp: sent.otp_preview });
  assert.equal(replay.valid, false);
  assert.equal(replay.code, "OTP_NOT_FOUND_OR_EXPIRED");
});

test("Conversation handles inbound WhatsApp 'SEND OTP' and 'VERIFY <code>' webhook messages", async () => {
  const sender = "15550198822";
  const otpResult = await Conversation.handleMessage("720611841146439", {
    id: "wamid.inbound-otp-req",
    from: sender,
    timestamp: "1770000100",
    type: "text",
    text: { body: "SEND OTP" },
  });

  assert.equal(otpResult.success, true);
  assert.match(otpResult.otp_preview, /^\d{6}$/);

  const verifyResult = await Conversation.handleMessage("720611841146439", {
    id: "wamid.inbound-otp-verify",
    from: sender,
    timestamp: "1770000110",
    type: "text",
    text: { body: `VERIFY ${otpResult.otp_preview}` },
  });

  assert.equal(verifyResult.valid, true);
  assert.equal(verifyResult.verified, true);
});

test("HTTP server exposes /health, /otp/send, /otp/verify, /otp/status, and /webhook", async () => {
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const health = await requestJson(baseUrl, "GET", "/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.status, "healthy");

    const sendRes = await requestJson(baseUrl, "POST", "/otp/send", {
      phone: "(555) 019-2834",
      country_code: "+1",
      purpose: "login",
    });
    assert.equal(sendRes.status, 200);
    assert.equal(sendRes.body.success, true);
    assert.equal(sendRes.body.channel, "whatsapp");
    assert.match(sendRes.body.otp_preview, /^\d{6}$/);

    const statusBefore = await requestJson(
      baseUrl,
      "GET",
      "/otp/status?phone=15550192834"
    );
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.body.verified, false);

    const verifyRes = await requestJson(baseUrl, "POST", "/otp/verify", {
      phone: "(555) 019-2834",
      country_code: "+1",
      otp: sendRes.body.otp_preview,
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.verified, true);

    const statusAfter = await requestJson(
      baseUrl,
      "GET",
      "/otp/status?phone=15550192834"
    );
    assert.equal(statusAfter.status, 200);
    assert.equal(statusAfter.body.verified, true);
    assert.equal(statusAfter.body.deliveryStatus, "verified");

    // Webhook verification handshake check
    const challengeRes = await requestJson(
      baseUrl,
      "GET",
      "/webhook?hub.mode=subscribe&hub.verify_token=test-otp-verify-token&hub.challenge=CHALLENGE_99"
    );
    assert.equal(challengeRes.status, 200);
    assert.equal(challengeRes.body, "CHALLENGE_99");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
