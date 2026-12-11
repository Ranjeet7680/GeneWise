/**
 * Copyright 2021-present, Facebook, Inc. All rights reserved.
 *
 * This source code is licensed under the BSD-style license found in the
 * LICENSE file in the root directory of this source tree.
 */

"use strict";

const constants = require("./constants");
const config = require("./config");
const Attribution = require('./attribution');
const GraphApi = require('./graph-api');
const Message = require('./message');
const OtpService = require('./otp');
const Status = require('./status');
const Cache = require('./redis');


function sendTryOutDemoMessage(messageId, senderPhoneNumberId, recipientPhoneNumber, messageBody) {
  return GraphApi.messageWithInteractiveReply(
    messageId,
    senderPhoneNumberId,
    recipientPhoneNumber,
    messageBody,
    [
      {
        id: constants.REPLY_INTERACTIVE_MEDIA_ID,
        title: constants.REPLY_INTERACTIVE_WITH_MEDIA_CTA,
      },
      {
        id: constants.REPLY_MEDIA_CAROUSEL_ID,
        title: constants.REPLY_MEDIA_CARD_CAROUSEL_CTA,
      },
      {
        id: constants.REPLY_OFFER_ID,
        title: constants.REPLY_OFFER_CTA,
      }
    ]
  );
}

function sendInteractiveMediaMessage(messageId, senderPhoneNumberId, recipientPhoneNumber) {
  return GraphApi.messageWithUtilityTemplate(
    messageId,
    senderPhoneNumberId,
    recipientPhoneNumber,
    {
      templateName: "grocery_delivery_utility",
      locale: "en_US",
      imageId: config.groceriesMediaId,
    }
  );
}

function sendLimitedTimeOfferMessage(messageId, senderPhoneNumberId, recipientPhoneNumber) {
  return GraphApi.messageWithLimitedTimeOfferTemplate(
    messageId,
    senderPhoneNumberId,
    recipientPhoneNumber,
    {
      templateName: "strawberries_limited_offer",
      locale: "en_US",
      imageId: config.strawberriesMediaId,
      offerCode: "BERRIES20",
    }
  );
}

function sendMediaCarouselMessage(messageId, senderPhoneNumberId, recipientPhoneNumber) {
  return GraphApi.messageWithMediaCardCarousel(
    messageId,
    senderPhoneNumberId,
    recipientPhoneNumber,
    {
      templateName: "recipe_media_carousel",
      locale: "en_US",
      imageIds: [
        config.sheetPanDinnerMediaId,
        config.saladBowlMediaId,
      ]
    }
  );
}

async function markMessageForFollowUp(messageId) {
  await Cache.insert(messageId);
}

function isOtpRequestText(textBody) {
  if (typeof textBody !== "string") return false;
  const normalized = textBody.trim().toLowerCase();
  return constants.OTP_TRIGGER_KEYWORDS.includes(normalized);
}

function extractVerifyOtpCode(textBody) {
  if (typeof textBody !== "string") return null;
  const match = textBody.trim().match(/^(?:verify(?:\s+otp)?\s+)(\d{6})$/i);
  return match ? match[1] : null;
}

module.exports = class Conversation {
  constructor(phoneNumberId) {
    this.phoneNumberId = phoneNumberId;
  }

  static async handleMessage(senderPhoneNumberId, rawMessage) {
    const message = new Message(rawMessage);
    Attribution.logAttributionEvent(message, senderPhoneNumberId);

    switch (message.type) {
      case constants.REPLY_INTERACTIVE_MEDIA_ID:
        let interactiveMediaResponse = await sendInteractiveMediaMessage(
          message.id,
          senderPhoneNumberId,
          message.senderPhoneNumber
        );
        await markMessageForFollowUp(interactiveMediaResponse.messages[0].id);
        break;
      case constants.REPLY_MEDIA_CAROUSEL_ID:
        let mediaCarouselResponse = await sendMediaCarouselMessage(
          message.id,
          senderPhoneNumberId,
          message.senderPhoneNumber
        );
        await markMessageForFollowUp(mediaCarouselResponse.messages[0].id);
        break;
      case constants.REPLY_OFFER_ID:
        let ltoResponse = await sendLimitedTimeOfferMessage(
          message.id,
          senderPhoneNumberId,
          message.senderPhoneNumber
        );
        await markMessageForFollowUp(ltoResponse.messages[0].id);
        break;
      case constants.REPLY_OTP_RESEND_ID:
        try {
          return await OtpService.sendOtp({
            phone: message.senderPhoneNumber,
            senderPhoneNumberId,
            replyToMessageId: message.id,
            purpose: "whatsapp_interactive_resend",
            bypassCooldown: true,
            useInteractiveMessage: true,
          });
        } catch (err) {
          return GraphApi.sendTextMessage(
            message.id,
            senderPhoneNumberId,
            message.senderPhoneNumber,
            err.message
          );
        }
      case constants.REPLY_OTP_HELP_ID:
        return GraphApi.sendTextMessage(
          message.id,
          senderPhoneNumberId,
          message.senderPhoneNumber,
          "GeneWise Security: OTP codes expire in 5 minutes and allow up to 5 attempts. Never share your code."
        );
      default: {
        const otpToVerify = extractVerifyOtpCode(message.textBody);
        if (otpToVerify) {
          const result = await OtpService.verifyOtp({
            phone: message.senderPhoneNumber,
            otp: otpToVerify,
          });
          if (typeof GraphApi.sendTextMessage === "function") {
            await GraphApi.sendTextMessage(
              message.id,
              senderPhoneNumberId,
              message.senderPhoneNumber,
              result.valid
                ? "Verified! Your GeneWise WhatsApp OTP has been confirmed."
                : `Verification failed: ${result.error}`
            );
          }
          return result;
        }

        if (isOtpRequestText(message.textBody)) {
          return await OtpService.sendOtp({
            phone: message.senderPhoneNumber,
            senderPhoneNumberId,
            replyToMessageId: message.id,
            purpose: "whatsapp_inbound_otp",
            useInteractiveMessage: true,
          });
        }

        sendTryOutDemoMessage(
          message.id,
          senderPhoneNumberId,
          message.senderPhoneNumber,
          constants.APP_DEFAULT_MESSAGE
        );
        break;
      }
    }
  }

  static async handleStatus(senderPhoneNumberId, rawStatus) {
    const status = new Status(rawStatus);

    if (typeof OtpService.updateDeliveryStatus === "function" && status.status) {
      await OtpService.updateDeliveryStatus(status.messageId, status.status);
    }

    // Only handle delivered and read statuses
    if (!(status.status === 'delivered' || status.status === 'read')) {
      return;
    }

    // Only send a follow up message if the current message is flagged
    // as needing one in the cache.
    if (await Cache.remove(status.messageId)) {
      await sendTryOutDemoMessage(
        undefined,
        senderPhoneNumberId,
        status.recipientPhoneNumber,
        constants.APP_TRY_ANOTHER_MESSAGE
      );
    }
  }
};
