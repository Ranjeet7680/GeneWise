/**
 * Copyright 2021-present, Facebook, Inc. All rights reserved.
 *
 * This source code is licensed under the BSD-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

"use strict";

function buildUtilityTemplatePayload(options) {
  const {
    recipientPhoneNumber,
    templateName,
    locale,
    imageId,
  } = options;

  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipientPhoneNumber,
    type: "template",
    template: {
      name: templateName,
      language: {
        code: locale,
      },
      components: [
        {
          type: "header",
          parameters: [
            {
              type: "image",
              image: {
                id: imageId,
              },
            },
          ],
        },
      ],
    },
  };
}

function buildLimitedTimeOfferTemplatePayload(options) {
  const {
    recipientPhoneNumber,
    templateName,
    locale,
    imageId,
    offerCode,
    expirationTimeMs,
  } = options;

  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipientPhoneNumber,
    type: "template",
    template: {
      name: templateName,
      language: {
        code: locale,
      },
      components: [
        {
          type: "header",
          parameters: [
            {
              type: "image",
              image: {
                id: imageId,
              },
            },
          ],
        },
        {
          type: "limited_time_offer",
          parameters: [
            {
              type: "limited_time_offer",
              limited_time_offer: {
                expiration_time_ms: expirationTimeMs,
              },
            },
          ],
        },
        {
          type: "button",
          sub_type: "copy_code",
          index: 0,
          parameters: [
            {
              type: "coupon_code",
              coupon_code: offerCode,
            },
          ],
        },
      ],
    },
  };
}

function buildMediaCardCarouselPayload(options) {
  const {
    recipientPhoneNumber,
    templateName,
    locale,
    imageIds,
  } = options;

  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipientPhoneNumber,
    type: "template",
    template: {
      name: templateName,
      language: {
        code: locale,
      },
      components: [
        {
          type: "carousel",
          cards: imageIds.map((imageId, index) => ({
            card_index: index,
            components: [
              {
                type: "header",
                parameters: [
                  {
                    type: "image",
                    image: {
                      id: imageId,
                    },
                  },
                ],
              },
            ],
          })),
        },
      ],
    },
  };
}

/**
 * Builds an official Meta WhatsApp Cloud API Body-Parameter Template payload
 * (compatible with jaspers_market_order_confirmation_v1 and custom utility templates).
 */
function buildTemplateBodyOtpPayload(options) {
  const {
    recipientPhoneNumber,
    templateName = "jaspers_market_order_confirmation_v1",
    locale = "en_US",
    recipientName = "GeneWise User",
    otpCode,
    expiryLabel = "Expires in 5 minutes",
  } = options;

  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipientPhoneNumber,
    type: "template",
    template: {
      name: templateName,
      language: {
        code: locale,
      },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: String(recipientName) },
            { type: "text", text: String(otpCode) },
            { type: "text", text: String(expiryLabel) },
          ],
        },
      ],
    },
  };
}

/**
 * Builds an official Meta WhatsApp Cloud API Authentication Template payload
 * (one-time passcode body + copy-code button parameter).
 */
function buildAuthenticationOtpTemplatePayload(options) {
  const {
    recipientPhoneNumber,
    templateName = "genewise_auth_otp",
    locale = "en_US",
    otpCode,
  } = options;

  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipientPhoneNumber,
    type: "template",
    template: {
      name: templateName,
      language: {
        code: locale,
      },
      components: [
        {
          type: "body",
          parameters: [
            {
              type: "text",
              text: String(otpCode),
            },
          ],
        },
        {
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [
            {
              type: "text",
              text: String(otpCode),
            },
          ],
        },
      ],
    },
  };
}

/**
 * Builds an interactive session WhatsApp OTP notification payload
 * with Resend OTP and Security Info quick-reply buttons.
 */
function buildOtpInteractivePayload(options) {
  const {
    recipientPhoneNumber,
    otpCode,
    expiresInSeconds = 300,
    brandName = "GeneWise Clinical Vault",
    resendButtonId = "otp-resend",
    resendTitle = "Resend OTP",
    helpButtonId = "otp-help",
    helpTitle = "Security Info",
  } = options;

  const expiresMins = Math.max(1, Math.round(expiresInSeconds / 60));

  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipientPhoneNumber,
    type: "interactive",
    interactive: {
      type: "button",
      header: {
        type: "text",
        text: `${brandName} · Verification`,
      },
      body: {
        text: `Your 6-digit verification code is *${otpCode}*.\nValid for ${expiresMins} minutes. Never share this code with anyone.`,
      },
      footer: {
        text: "End-to-end encrypted WhatsApp OTP",
      },
      action: {
        buttons: [
          {
            type: "reply",
            reply: {
              id: resendButtonId,
              title: resendTitle,
            },
          },
          {
            type: "reply",
            reply: {
              id: helpButtonId,
              title: helpTitle,
            },
          },
        ],
      },
    },
  };
}

module.exports = {
  buildAuthenticationOtpTemplatePayload,
  buildLimitedTimeOfferTemplatePayload,
  buildMediaCardCarouselPayload,
  buildOtpInteractivePayload,
  buildTemplateBodyOtpPayload,
  buildUtilityTemplatePayload,
};
