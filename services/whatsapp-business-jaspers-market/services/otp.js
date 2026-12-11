/**
 * WhatsApp Business Cryptographic OTP Engine
 * Integrates with Meta WhatsApp Cloud API (Jasper's Market / GeneWise Gateway)
 */

"use strict";

const crypto = require("crypto");
const config = require("./config");
const constants = require("./constants");
const GraphApi = require("./graph-api");
const Cache = require("./redis");

const OTP_KEY_PREFIX = "otp:code:";
const COOLDOWN_KEY_PREFIX = "otp:cooldown:";
const STATUS_KEY_PREFIX = "otp:status:";
const MESSAGE_PHONE_PREFIX = "otp:msg:";

function normalizePhone(rawPhone, countryCode = "") {
  const raw = String(rawPhone || "").trim();
  const ccDigits = String(countryCode || "").replace(/\D/g, "");
  const digitsOnly = raw.replace(/\D/g, "");
  if (!digitsOnly || digitsOnly.length < 6) {
    return null;
  }

  // Avoid duplicating country code if caller passed both "+91" and "+91 98..."
  if (raw.startsWith("+") || !ccDigits || digitsOnly.startsWith(ccDigits)) {
    return digitsOnly;
  }
  return `${ccDigits}${digitsOnly}`;
}

function generateSixDigitOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtp(normalizedPhone, otpCode) {
  return crypto
    .createHmac("sha256", config.otpHmacSecret)
    .update(`${normalizedPhone}:${String(otpCode).trim()}`)
    .digest("hex");
}

function constantTimeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

class OtpService {
  static normalizePhone = normalizePhone;
  static generateSixDigitOtp = generateSixDigitOtp;
  static hashOtp = hashOtp;

  /**
   * Generate and dispatch a 6-digit OTP over WhatsApp Cloud API (or Sandbox fallback).
   */
  static async sendOtp({
    phone,
    countryCode = "",
    senderPhoneNumberId = config.phoneNumberId,
    replyToMessageId = undefined,
    purpose = "login",
    brandName = "GeneWise Clinical Vault",
    recipientName = "GeneWise User",
    bypassCooldown = false,
    useInteractiveMessage = false,
  }) {
    const normalizedPhone = normalizePhone(phone, countryCode);
    if (!normalizedPhone) {
      const err = new Error("Invalid phone number. Provide at least 6 numeric digits.");
      err.statusCode = 400;
      throw err;
    }

    const cooldownKey = `${COOLDOWN_KEY_PREFIX}${normalizedPhone}`;
    if (!bypassCooldown) {
      const activeCooldown = await Cache.getJson(cooldownKey);
      if (activeCooldown) {
        const ttl = await Cache.ttl(cooldownKey);
        const waitSec = ttl > 0 ? ttl : config.otpResendCooldownSeconds;
        const err = new Error(`OTP resend cooldown active. Wait ${waitSec}s before requesting another code.`);
        err.statusCode = 429;
        err.retryAfterSeconds = waitSec;
        throw err;
      }
    }

    const otpCode = generateSixDigitOtp();
    const otpHash = hashOtp(normalizedPhone, otpCode);
    const now = Date.now();
    const expiresIn = config.otpTtlSeconds;
    const expiresAt = now + expiresIn * 1000;
    const dateLabel = new Date(now).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    let apiResponse;
    let deliveryMode = config.isLiveWhatsAppConfigured() ? "live_whatsapp_cloud_api" : "sandbox_whatsapp";
    let graphFallbackReason = null;

    try {
      if (useInteractiveMessage || !config.isLiveWhatsAppConfigured()) {
        apiResponse = await GraphApi.messageWithInteractiveOtp(
          replyToMessageId,
          senderPhoneNumberId,
          normalizedPhone,
          {
            otpCode,
            expiresInSeconds: expiresIn,
            brandName,
            resendButtonId: constants.REPLY_OTP_RESEND_ID,
            resendTitle: constants.REPLY_OTP_RESEND_CTA,
            helpButtonId: constants.REPLY_OTP_HELP_ID,
            helpTitle: constants.REPLY_OTP_HELP_CTA,
          }
        );
      } else if (
        config.otpTemplateName === "jaspers_market_order_confirmation_v1" &&
        typeof GraphApi.messageWithTemplateBodyOtp === "function"
      ) {
        apiResponse = await GraphApi.messageWithTemplateBodyOtp(
          replyToMessageId,
          senderPhoneNumberId,
          normalizedPhone,
          {
            templateName: config.otpTemplateName,
            locale: config.otpLocale,
            recipientName: `${recipientName} (${brandName} OTP)`,
            otpCode,
            expiryLabel: `${dateLabel} • Valid 5 min`,
          }
        );
      } else {
        apiResponse = await GraphApi.messageWithAuthenticationOtpTemplate(
          replyToMessageId,
          senderPhoneNumberId,
          normalizedPhone,
          {
            templateName: config.otpTemplateName,
            locale: config.otpLocale,
            otpCode,
          }
        );
      }
    } catch (apiError) {
      // Fallback gracefully to sandbox simulation if Meta Graph API rejects (e.g. unverified test recipient or expired token)
      deliveryMode = "sandbox_fallback";
      graphFallbackReason = apiError.message;
      apiResponse = {
        messages: [{ id: `wamid.fallback.${crypto.randomBytes(6).toString("hex")}` }],
        sandbox: true,
        apiError: apiError.message,
      };
    }

    const messageId =
      apiResponse?.messages?.[0]?.id ||
      `wamid.otp.${crypto.randomBytes(6).toString("hex")}`;

    const otpRecord = {
      phone: normalizedPhone,
      displayPhone: String(phone || normalizedPhone),
      hash: otpHash,
      purpose,
      channel: "whatsapp",
      deliveryMode,
      messageId,
      deliveryStatus: deliveryMode === "live_whatsapp_cloud_api" ? "sent" : "delivered_sandbox",
      attempts: 0,
      maxAttempts: config.otpMaxAttempts,
      createdAt: new Date(now).toISOString(),
      expiresAt,
      verified: false,
    };

    await Cache.setJson(`${OTP_KEY_PREFIX}${normalizedPhone}`, otpRecord, expiresIn);
    await Cache.setJson(
      cooldownKey,
      { sentAt: now },
      config.otpResendCooldownSeconds
    );
    await Cache.setJson(
      `${STATUS_KEY_PREFIX}${normalizedPhone}`,
      {
        phone: normalizedPhone,
        channel: "whatsapp",
        deliveryMode,
        messageId,
        deliveryStatus: otpRecord.deliveryStatus,
        verified: false,
        expiresAt,
        updatedAt: new Date(now).toISOString(),
      },
      expiresIn
    );
    await Cache.setJson(
      `${MESSAGE_PHONE_PREFIX}${messageId}`,
      { phone: normalizedPhone },
      expiresIn
    );

    const exposeSecretInResponse =
      config.otpExposePreview || deliveryMode !== "live_whatsapp_cloud_api";

    const response = {
      success: true,
      channel: "whatsapp",
      delivery_mode: deliveryMode,
      cache_backend: Cache.getBackendMode(),
      phone: otpRecord.displayPhone,
      normalized_phone: normalizedPhone,
      message_id: messageId,
      message_status: apiResponse?.messages?.[0]?.message_status || otpRecord.deliveryStatus,
      template_name: config.otpTemplateName,
      expires_in: expiresIn,
      resend_in: config.otpResendCooldownSeconds,
      whatsapp_deep_link: exposeSecretInResponse
        ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(`VERIFY ${otpCode}`)}`
        : `https://wa.me/${normalizedPhone}`,
      message:
        deliveryMode === "live_whatsapp_cloud_api"
          ? `6-digit OTP sent to WhatsApp via Meta Cloud API (${config.graphApiVersion}). Check your WhatsApp messages.`
          : graphFallbackReason
          ? `WhatsApp Sandbox OTP generated (Meta API notice: ${graphFallbackReason}).`
          : "6-digit OTP generated via WhatsApp Business Cloud API Gateway (Sandbox mode).",
    };

    if (exposeSecretInResponse) {
      response.otp_preview = otpCode;
    }

    return response;
  }

  /**
   * Verify a 6-digit OTP using constant-time HMAC comparison & one-time consumption.
   */
  static async verifyOtp({ phone, countryCode = "", otp }) {
    const normalizedPhone = normalizePhone(phone, countryCode);
    const code = String(otp || "").replace(/\s+/g, "");

    if (!normalizedPhone) {
      return {
        valid: false,
        statusCode: 400,
        code: "INVALID_PHONE",
        error: "Valid phone number is required.",
      };
    }

    if (!/^\d{6}$/.test(code)) {
      return {
        valid: false,
        statusCode: 400,
        code: "INVALID_OTP_FORMAT",
        error: "OTP must be a 6-digit numeric code.",
      };
    }

    const otpKey = `${OTP_KEY_PREFIX}${normalizedPhone}`;
    const record = await Cache.getJson(otpKey);

    if (!record) {
      return {
        valid: false,
        statusCode: 400,
        code: "OTP_NOT_FOUND_OR_EXPIRED",
        error: "Verification code expired or not requested. Please request a new WhatsApp OTP.",
      };
    }

    if (Date.now() > record.expiresAt) {
      await Cache.deleteKey(otpKey);
      return {
        valid: false,
        statusCode: 400,
        code: "OTP_EXPIRED",
        error: "Verification code has expired. Please request a new WhatsApp OTP.",
      };
    }

    if (record.attempts >= record.maxAttempts) {
      await Cache.deleteKey(otpKey);
      return {
        valid: false,
        statusCode: 429,
        code: "OTP_MAX_ATTEMPTS_EXCEEDED",
        error: "Maximum verification attempts exceeded. Request a fresh WhatsApp OTP.",
      };
    }

    const expectedHash = hashOtp(normalizedPhone, code);
    const isMatch = constantTimeEqualHex(record.hash, expectedHash);

    if (!isMatch) {
      const nextAttempts = record.attempts + 1;
      const remaining = Math.max(0, record.maxAttempts - nextAttempts);
      const remainingTtl = Math.max(1, Math.ceil((record.expiresAt - Date.now()) / 1000));

      if (remaining === 0) {
        await Cache.deleteKey(otpKey);
      } else {
        await Cache.setJson(
          otpKey,
          { ...record, attempts: nextAttempts },
          remainingTtl
        );
      }

      return {
        valid: false,
        statusCode: 400,
        code: "OTP_MISMATCH",
        attempts_remaining: remaining,
        error:
          remaining > 0
            ? `Invalid WhatsApp OTP. ${remaining} attempt(s) remaining.`
            : "Maximum verification attempts exceeded. Request a fresh WhatsApp OTP.",
      };
    }

    // Consume OTP on successful verification (one-time use)
    await Cache.deleteKey(otpKey);

    const verifiedAt = new Date().toISOString();
    await Cache.setJson(
      `${STATUS_KEY_PREFIX}${normalizedPhone}`,
      {
        phone: normalizedPhone,
        channel: "whatsapp",
        deliveryMode: record.deliveryMode,
        messageId: record.messageId,
        deliveryStatus: "verified",
        verified: true,
        verifiedAt,
        updatedAt: verifiedAt,
      },
      300
    );

    return {
      valid: true,
      verified: true,
      channel: "whatsapp",
      delivery_mode: record.deliveryMode,
      phone: record.displayPhone,
      normalized_phone: normalizedPhone,
      purpose: record.purpose,
      verified_at: verifiedAt,
      message: "WhatsApp OTP verified successfully.",
    };
  }

  static async getStatus(phone, countryCode = "") {
    const normalizedPhone = normalizePhone(phone, countryCode);
    if (!normalizedPhone) return null;
    const status = await Cache.getJson(`${STATUS_KEY_PREFIX}${normalizedPhone}`);
    if (!status) {
      return {
        phone: normalizedPhone,
        verified: false,
        deliveryStatus: "none",
      };
    }
    const ttl = await Cache.ttl(`${OTP_KEY_PREFIX}${normalizedPhone}`);
    return {
      ...status,
      active_otp_ttl_seconds: ttl > 0 ? ttl : 0,
    };
  }

  static async updateDeliveryStatus(messageId, deliveryStatus) {
    if (!messageId) return false;
    const msgRef = await Cache.getJson(`${MESSAGE_PHONE_PREFIX}${messageId}`);
    if (!msgRef || !msgRef.phone) return false;

    const statusKey = `${STATUS_KEY_PREFIX}${msgRef.phone}`;
    const current = await Cache.getJson(statusKey);
    if (!current) return false;

    const ttl = await Cache.ttl(statusKey);
    await Cache.setJson(
      statusKey,
      {
        ...current,
        deliveryStatus: current.verified ? "verified" : deliveryStatus,
        updatedAt: new Date().toISOString(),
      },
      ttl > 0 ? ttl : 300
    );
    return true;
  }
}

module.exports = OtpService;
