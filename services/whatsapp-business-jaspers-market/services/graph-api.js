/**
 * Copyright 2021-present, Facebook, Inc. All rights reserved.
 *
 * This source code is licensed under the BSD-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

"use strict";

const crypto = require('crypto');
const config = require("./config");
const {
  buildAuthenticationOtpTemplatePayload,
  buildLimitedTimeOfferTemplatePayload,
  buildMediaCardCarouselPayload,
  buildOtpInteractivePayload,
  buildTemplateBodyOtpPayload,
  buildUtilityTemplatePayload,
} = require("./message-payloads");

module.exports = class GraphApi {
  static async #makeApiCall(messageId, senderPhoneNumberId, requestBody) {
    // Sandbox / local mode when real Meta Cloud API credentials are not configured
    if (!config.isLiveWhatsAppConfigured()) {
      const simulatedId = `wamid.sandbox.${crypto.randomBytes(8).toString('hex')}`;
      console.log('[WhatsApp GraphApi Sandbox] Simulated Cloud API dispatch:', {
        senderPhoneNumberId,
        to: requestBody.to,
        type: requestBody.type,
        simulatedId,
      });
      return {
        messaging_product: "whatsapp",
        contacts: [{ input: requestBody.to, wa_id: requestBody.to }],
        messages: [{ id: simulatedId }],
        sandbox: true,
        payload: requestBody,
      };
    }

    const apiVersion = config.graphApiVersion || "v25.0";
    const endpoint = `https://graph.facebook.com/${apiVersion}/${senderPhoneNumberId}/messages`;

    try {
      // Mark as read and send typing indicator for replies to inbound webhooks
      if (messageId) {
        const typingBody = {
          messaging_product: "whatsapp",
          status: "read",
          message_id: messageId,
          typing_indicator: {
            type: "text"
          }
        };

        await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(typingBody),
        }).catch(() => {});
      }

      const httpResp = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
      });

      const responseData = await httpResp.json();
      if (!httpResp.ok) {
        const errDetail = responseData?.error?.message || `Graph API HTTP ${httpResp.status}`;
        const err = new Error(errDetail);
        err.graphError = responseData?.error;
        throw err;
      }

      console.log('Meta Graph API call successful:', responseData);
      return responseData;
    } catch (error) {
      console.error('Error making Meta Graph API call:', error.message || error);
      throw error;
    }
  }

  static async sendTextMessage(messageId, senderPhoneNumberId, recipientPhoneNumber, textBody) {
    const requestBody = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipientPhoneNumber,
      type: "text",
      text: {
        preview_url: false,
        body: textBody,
      },
    };
    return this.#makeApiCall(messageId, senderPhoneNumberId, requestBody);
  }

  static async messageWithInteractiveReply(messageId, senderPhoneNumberId, recipientPhoneNumber, messageText, replyCTAs) {
    const requestBody = {
      messaging_product: "whatsapp",
      to: recipientPhoneNumber,
      type: "interactive",
      interactive: {
        type: "button",
        body: {
          text: messageText
        },
        action: {
          buttons: replyCTAs.map(cta => ({
            type: "reply",
            reply: {
              id: cta.id,
              title: cta.title
            }
          }))
        }
      }
    };

    return this.#makeApiCall(messageId, senderPhoneNumberId, requestBody);
  }

  static async messageWithUtilityTemplate(messageId, senderPhoneNumberId, recipientPhoneNumber, options) {
    const requestBody = buildUtilityTemplatePayload({
      recipientPhoneNumber,
      ...options,
    });

    return this.#makeApiCall(messageId, senderPhoneNumberId, requestBody);
  }

  static async messageWithLimitedTimeOfferTemplate(messageId, senderPhoneNumberId, recipientPhoneNumber, options) {
    const expirationTimeMs = Date.now() + (48 * 60 * 60 * 1000);
    const requestBody = buildLimitedTimeOfferTemplatePayload({
      recipientPhoneNumber,
      expirationTimeMs,
      ...options,
    });

    return this.#makeApiCall(messageId, senderPhoneNumberId, requestBody);
  }

  static async messageWithMediaCardCarousel(messageId, senderPhoneNumberId, recipientPhoneNumber, options) {
    const requestBody = buildMediaCardCarouselPayload({
      recipientPhoneNumber,
      ...options,
    });

    return this.#makeApiCall(messageId, senderPhoneNumberId, requestBody);
  }

  static async messageWithAuthenticationOtpTemplate(messageId, senderPhoneNumberId, recipientPhoneNumber, options) {
    const requestBody = buildAuthenticationOtpTemplatePayload({
      recipientPhoneNumber,
      templateName: options?.templateName || config.otpTemplateName,
      locale: options?.locale || config.otpLocale,
      otpCode: options?.otpCode,
    });

    return this.#makeApiCall(messageId, senderPhoneNumberId, requestBody);
  }

  static async messageWithTemplateBodyOtp(messageId, senderPhoneNumberId, recipientPhoneNumber, options) {
    const requestBody = buildTemplateBodyOtpPayload({
      recipientPhoneNumber,
      templateName: options?.templateName || config.otpTemplateName,
      locale: options?.locale || config.otpLocale,
      recipientName: options?.recipientName || "GeneWise User",
      otpCode: options?.otpCode,
      expiryLabel: options?.expiryLabel || "Expires in 5 minutes",
    });

    return this.#makeApiCall(messageId, senderPhoneNumberId, requestBody);
  }

  static async messageWithInteractiveOtp(messageId, senderPhoneNumberId, recipientPhoneNumber, options) {
    const requestBody = buildOtpInteractivePayload({
      recipientPhoneNumber,
      ...options,
    });

    return this.#makeApiCall(messageId, senderPhoneNumberId, requestBody);
  }
};
