import { Order } from "@/types/order";
import { BRAND } from "@/lib/constants";
import { formatOrderForWhatsApp } from "@/lib/utils";

export interface WhatsAppDispatchResult {
  sent: boolean;
  provider?: string;
  error?: string;
}

/**
 * Normalizes target WhatsApp number to digits with country code (e.g. "8801886957897").
 */
function getAdminWhatsAppNumber(): string {
  const raw =
    process.env.WHATSAPP_ADMIN_NUMBER?.trim() ||
    BRAND.contact.whatsappRaw ||
    "8801886957897";
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) {
    return `88${digits}`;
  }
  return digits;
}

/**
 * Automatically dispatches the formatted order summary to ARVYNO's WhatsApp (01886-957897).
 * Supports three server-side integration methods via environment variables:
 * 1. Custom Webhook / Gateway (`WHATSAPP_WEBHOOK_URL` + optional `WHATSAPP_WEBHOOK_TOKEN`)
 * 2. Meta WhatsApp Cloud API (`WHATSAPP_CLOUD_ACCESS_TOKEN` + `WHATSAPP_CLOUD_PHONE_NUMBER_ID`)
 * 3. CallMeBot Personal WhatsApp API (`CALLMEBOT_API_KEY`)
 */
export async function sendWhatsAppOrderAlert(
  order: Order
): Promise<WhatsAppDispatchResult> {
  const adminWhatsApp = getAdminWhatsAppNumber();
  const message = formatOrderForWhatsApp(order);

  // 1. Custom WhatsApp Webhook / Third-Party Gateway (UltraMsg, Green-API, Evolution API, etc.)
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  if (webhookUrl) {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      const token = process.env.WHATSAPP_WEBHOOK_TOKEN?.trim();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch(webhookUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          to: adminWhatsApp,
          phone: adminWhatsApp,
          chatId: `${adminWhatsApp}@c.us`,
          message,
          body: message,
          orderId: order.id,
          order,
        }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return {
          sent: false,
          provider: "webhook",
          error: `Webhook HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ""}`,
        };
      }

      return { sent: true, provider: "webhook" };
    } catch (err) {
      return {
        sent: false,
        provider: "webhook",
        error: err instanceof Error ? err.message : "Webhook dispatch failed",
      };
    }
  }

  // 2. Meta WhatsApp Cloud API
  const cloudToken = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const cloudPhoneId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  if (cloudToken && cloudPhoneId) {
    try {
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(cloudPhoneId)}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cloudToken}`,
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: adminWhatsApp,
            type: "text",
            text: {
              preview_url: false,
              body: message,
            },
          }),
        }
      );

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return {
          sent: false,
          provider: "meta-cloud-api",
          error: `WhatsApp Cloud API HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ""}`,
        };
      }

      return { sent: true, provider: "meta-cloud-api" };
    } catch (err) {
      return {
        sent: false,
        provider: "meta-cloud-api",
        error:
          err instanceof Error ? err.message : "Meta Cloud API dispatch failed",
      };
    }
  }

  // 3. CallMeBot Free Personal WhatsApp API
  const callMeBotKey = process.env.CALLMEBOT_API_KEY?.trim();
  if (callMeBotKey) {
    try {
      const apiUrl = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
        `+${adminWhatsApp}`
      )}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(
        callMeBotKey
      )}`;

      const res = await fetch(apiUrl, { method: "GET" });
      if (!res.ok) {
        return {
          sent: false,
          provider: "callmebot",
          error: `CallMeBot HTTP ${res.status}`,
        };
      }

      return { sent: true, provider: "callmebot" };
    } catch (err) {
      return {
        sent: false,
        provider: "callmebot",
        error: err instanceof Error ? err.message : "CallMeBot dispatch failed",
      };
    }
  }

  return {
    sent: false,
    error:
      "Server WhatsApp API credentials (CALLMEBOT_API_KEY, WHATSAPP_CLOUD_*, or WHATSAPP_WEBHOOK_URL) are not configured.",
  };
}
