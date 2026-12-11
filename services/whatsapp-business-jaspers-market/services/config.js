/**
 * Copyright 2021-present, Facebook, Inc. All rights reserved.
 *
 * This source code is licensed under the BSD-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

"use strict";

// Use dotenv to read .env vars into Node
require("dotenv").config();

// Required environment variables
const ENV_VARS = [
  "ACCESS_TOKEN",
  "APP_SECRET",
  "VERIFY_TOKEN",
  "REDIS_HOST",
  "REDIS_PORT"
];

const MEDIA_ID_ENV_VARS = [
  "GROCERIES_MEDIA_ID",
  "STRAWBERRIES_MEDIA_ID",
  "SHEET_PAN_DINNER_MEDIA_ID",
  "SALAD_BOWL_MEDIA_ID",
];
const MEDIA_ID_PLACEHOLDER = "1234567890";

function getMediaId(key) {
  const value = process.env[key];
  return value && value.trim();
}

function isPlaceholderValue(value, key) {
  if (!value || !String(value).trim()) return true;
  const trimmed = String(value).trim();
  return trimmed === MEDIA_ID_PLACEHOLDER || trimmed === `ADD_${key}_HERE`;
}

function parsePositiveInt(raw, fallback) {
  const parsed = Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const config = Object.freeze({
  // Application information
  appSecret: process.env.APP_SECRET,
  accessToken: process.env.ACCESS_TOKEN,
  verifyToken: process.env.VERIFY_TOKEN || "genewise_whatsapp_verify_token_2026",
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || "1525285697328816",
  wabaId: process.env.WHATSAPP_WABA_ID || "1452405133324986",
  graphApiVersion: process.env.WHATSAPP_API_VERSION || "v25.0",

  // WhatsApp media uploaded for outbound templates
  groceriesMediaId: getMediaId("GROCERIES_MEDIA_ID"),
  strawberriesMediaId: getMediaId("STRAWBERRIES_MEDIA_ID"),
  sheetPanDinnerMediaId: getMediaId("SHEET_PAN_DINNER_MEDIA_ID"),
  saladBowlMediaId: getMediaId("SALAD_BOWL_MEDIA_ID"),

  // Server configuration
  port: process.env.PORT || 8080,
  redisHost: process.env.REDIS_HOST || "localhost",
  redisPort: process.env.REDIS_PORT || 6379,

  // WhatsApp OTP System Configuration
  otpTemplateName: process.env.WHATSAPP_OTP_TEMPLATE_NAME || "jaspers_market_order_confirmation_v1",
  otpLocale: process.env.WHATSAPP_OTP_LOCALE || "en_US",
  otpTtlSeconds: parsePositiveInt(process.env.OTP_TTL_SECONDS, 300),
  otpResendCooldownSeconds: parsePositiveInt(process.env.OTP_RESEND_COOLDOWN_SECONDS, 30),
  otpMaxAttempts: parsePositiveInt(process.env.OTP_MAX_ATTEMPTS, 5),
  otpHmacSecret:
    process.env.OTP_HMAC_SECRET ||
    process.env.APP_SECRET ||
    "genewise_whatsapp_otp_hmac_dev_secret_2026",
  otpSandboxMode:
    process.env.OTP_SANDBOX_MODE === "true" ||
    isPlaceholderValue(process.env.ACCESS_TOKEN, "APP_TOKEN") ||
    !process.env.ACCESS_TOKEN,
  otpExposePreview:
    process.env.OTP_EXPOSE_PREVIEW === "true" ||
    process.env.OTP_SANDBOX_MODE === "true" ||
    !process.env.ACCESS_TOKEN ||
    isPlaceholderValue(process.env.ACCESS_TOKEN, "APP_TOKEN"),

  isLiveWhatsAppConfigured: function () {
    return Boolean(
      process.env.OTP_SANDBOX_MODE !== "true" &&
      process.env.ACCESS_TOKEN &&
      !isPlaceholderValue(process.env.ACCESS_TOKEN, "APP_TOKEN") &&
      process.env.WHATSAPP_PHONE_NUMBER_ID &&
      !isPlaceholderValue(process.env.WHATSAPP_PHONE_NUMBER_ID, "WHATSAPP_PHONE_NUMBER_ID")
    );
  },

  checkEnvVariables: function () {
    ENV_VARS.forEach(function (key) {
      if (!process.env[key]) {
        console.warn("WARNING: Missing the environment variable " + key);
      }
    });

    const invalidMediaIds = MEDIA_ID_ENV_VARS.filter(function (key) {
      const normalizedValue = getMediaId(key);
      return (
        !normalizedValue ||
        normalizedValue === MEDIA_ID_PLACEHOLDER ||
        normalizedValue === "ADD_" + key + "_HERE"
      );
    });

    if (invalidMediaIds.length > 0) {
      throw new Error(
        "Missing or invalid media ID environment variables: " +
          invalidMediaIds.join(", ")
      );
    }
  },

  checkRuntimeConfig: function () {
    if (this.isLiveWhatsAppConfigured()) {
      console.log(
        `[WhatsApp OTP] Live Meta Cloud API ${this.graphApiVersion} enabled (Phone Number ID: ${this.phoneNumberId}, Template: ${this.otpTemplateName}).`
      );
      return;
    }
    if (this.otpSandboxMode) {
      console.log(
        "[WhatsApp OTP] Running in local Sandbox / Hybrid mode (REST /otp/send, /otp/verify + /webhook active)."
      );
      return;
    }
    this.checkEnvVariables();
  }
});

module.exports = config;
