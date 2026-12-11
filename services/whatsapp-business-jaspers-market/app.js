/**
 * Copyright 2021-present, Facebook, Inc. All rights reserved.
 *
 * This source code is licensed under the BSD-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

"use strict";

const crypto = require('crypto');

const { urlencoded, json } = require('body-parser');
require('dotenv').config();
const express = require('express');

const config = require('./services/config');
const Conversation = require('./services/conversation');
const OtpService = require('./services/otp');
const Cache = require('./services/redis');

const app = express();

// Enable CORS for local GeneWise Next.js / FastAPI gateway integration
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Hub-Signature-256");
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

// Parse application/x-www-form-urlencoded
app.use(
  urlencoded({
    extended: true
  })
);

// Parse application/json. Verify that callback came from Facebook when header is present
app.use(json({ verify: verifyRequestSignature }));

// Handle webhook verification handshake
app.get("/webhook", function (req, res) {
  if (
    req.query["hub.mode"] != "subscribe" ||
    req.query["hub.verify_token"] != config.verifyToken
  ) {
    res.sendStatus(403);
    return;
  }

  res.send(req.query["hub.challenge"]);
});

// Handle incoming messages
app.post('/webhook', async (req, res) => {
  if (req.body && req.body.object === "whatsapp_business_account" && Array.isArray(req.body.entry)) {
    for (const entry of req.body.entry) {
      for (const change of (entry.changes || [])) {
        const value = change.value;
        if (value) {
          const senderPhoneNumberId = value.metadata?.phone_number_id || config.phoneNumberId;

          if (Array.isArray(value.statuses)) {
            for (const status of value.statuses) {
              await Conversation.handleStatus(senderPhoneNumberId, status);
            }
          }

          if (Array.isArray(value.messages)) {
            for (const rawMessage of value.messages) {
              await Conversation.handleMessage(senderPhoneNumberId, rawMessage);
            }
          }
        }
      }
    }
  }

  res.status(200).send('EVENT_RECEIVED');
});

// WhatsApp OTP System REST API
app.post('/otp/send', async (req, res) => {
  try {
    const {
      phone,
      country_code = "",
      purpose = "login",
      brand_name = "GeneWise Clinical Vault",
      recipient_name = "GeneWise User",
      bypass_cooldown = false,
      interactive = false,
    } = req.body || {};

    const result = await OtpService.sendOtp({
      phone,
      countryCode: country_code,
      purpose,
      brandName: brand_name,
      recipientName: recipient_name,
      bypassCooldown: Boolean(bypass_cooldown),
      useInteractiveMessage: Boolean(interactive),
    });

    return res.status(200).json(result);
  } catch (error) {
    const statusCode = error.statusCode || 500;
    return res.status(statusCode).json({
      success: false,
      error: error.message || "Failed to send WhatsApp OTP.",
      retry_after_seconds: error.retryAfterSeconds,
    });
  }
});

app.post('/otp/verify', async (req, res) => {
  try {
    const { phone, country_code = "", otp } = req.body || {};
    const result = await OtpService.verifyOtp({
      phone,
      countryCode: country_code,
      otp,
    });

    if (!result.valid) {
      return res.status(result.statusCode || 400).json(result);
    }

    return res.status(200).json(result);
  } catch (error) {
    return res.status(500).json({
      valid: false,
      error: error.message || "Failed to verify WhatsApp OTP.",
    });
  }
});

app.get('/otp/status', async (req, res) => {
  const phone = req.query.phone;
  const countryCode = req.query.country_code || "";
  if (!phone) {
    return res.status(400).json({ error: "Query parameter 'phone' is required." });
  }
  const status = await OtpService.getStatus(String(phone), String(countryCode));
  if (!status) {
    return res.status(400).json({ error: "Invalid phone number." });
  }
  return res.status(200).json(status);
});

app.get('/health', (req, res) => {
  res.json({
    status: "healthy",
    service: "whatsapp-business-jaspers-market-otp",
    mode: config.isLiveWhatsAppConfigured() ? "live_whatsapp_cloud_api" : "sandbox_whatsapp",
    cache_backend: Cache.getBackendMode(),
    otp_ttl_seconds: config.otpTtlSeconds,
    otp_max_attempts: config.otpMaxAttempts,
  });
});

// Default route for health check
app.get('/', (req, res) => {
  res.json({
    message: "Jasper's Market WhatsApp Business & GeneWise OTP Server is running",
    mode: config.isLiveWhatsAppConfigured() ? "live_whatsapp_cloud_api" : "sandbox_whatsapp",
    cache_backend: Cache.getBackendMode(),
    endpoints: [
      'GET /webhook - Meta WhatsApp webhook verification',
      'POST /webhook - Meta WhatsApp incoming messages & statuses',
      'POST /otp/send - Generate & send 6-digit WhatsApp OTP',
      'POST /otp/verify - Verify 6-digit WhatsApp OTP',
      'GET /otp/status?phone=... - Query OTP delivery & verification state',
      'GET /health - Service health check'
    ]
  });
});

// Verify that the callback came from Facebook.
function verifyRequestSignature(req, res, buf) {
  let signature = req.headers["x-hub-signature-256"];

  if (!signature) {
    // Only warn on Meta webhook route
    if (req.originalUrl && req.originalUrl.startsWith("/webhook")) {
      console.warn(`Couldn't find "x-hub-signature-256" in headers.`);
    }
  } else {
    let elements = signature.split("=");
    let signatureHash = elements[1];
    let expectedHash = crypto
      .createHmac("sha256", config.appSecret || "")
      .update(buf)
      .digest("hex");
    if (signatureHash != expectedHash) {
      throw new Error("Couldn't validate the request signature.");
    }
  }
}

if (require.main === module) {
  config.checkRuntimeConfig();
  const listener = app.listen(config.port, () => {
    console.log(`WhatsApp Business & OTP Server is listening on port ${listener.address().port}`);
  });
}

module.exports = {
  app,
  verifyRequestSignature,
};
