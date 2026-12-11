/**
 * Copyright 2021-present, Facebook, Inc. All rights reserved.
 *
 * This source code is licensed under the BSD-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

"use strict";

module.exports = Object.freeze({
  // Expected messages from the user
  USER_START_MESSAGE: "Get started",
  USER_TRY_OUT_MESSAGE: "Try it out",

  // Response messages
  APP_DEFAULT_MESSAGE: "Welcome to Jasper's Market! What can we help you with today?",
  APP_TRY_ANOTHER_MESSAGE: "Is there anything else we can help you with?",

  // CTA texts
  REPLY_INTERACTIVE_WITH_MEDIA_CTA: "Shop online",
  REPLY_MEDIA_CARD_CAROUSEL_CTA: "Get recipe ideas",
  REPLY_OFFER_CTA: "Current promo",

  // Reply Button IDs
  REPLY_INTERACTIVE_MEDIA_ID: "reply-interactive-with-media",
  REPLY_MEDIA_CAROUSEL_ID: "reply-media-card-carousel",
  REPLY_OFFER_ID: "reply-offer",

  // WhatsApp OTP System Constants
  OTP_TRIGGER_KEYWORDS: Object.freeze(["otp", "send otp", "get otp", "verify otp", "login otp"]),
  REPLY_OTP_RESEND_ID: "otp-resend",
  REPLY_OTP_RESEND_CTA: "Resend OTP",
  REPLY_OTP_HELP_ID: "otp-help",
  REPLY_OTP_HELP_CTA: "Security Info"
});
