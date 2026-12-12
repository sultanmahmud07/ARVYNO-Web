import nodemailer from "nodemailer";
import { Order } from "@/types/order";
import { BRAND } from "@/lib/constants";
import { formatCustomerLocation, formatOrderForWhatsApp } from "@/lib/utils";

export interface EmailDispatchResult {
  adminSent: boolean;
  customerSent: boolean;
  error?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createTransporter() {
  const user = process.env.SMTP_USER?.trim().replace(/^["']|["']$/g, "");
  const pass = process.env.SMTP_PASS?.replace(/[\s"']/g, "");
  const host = process.env.SMTP_HOST?.trim().replace(/^["']|["']$/g, "") || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);

  if (!user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    connectionTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user,
      pass,
    },
  });
}

function buildOrderHtml(order: Order, isAdmin: boolean): string {
  const fullLocation = formatCustomerLocation(order.customer);
  const zoneLabel =
    order.customer.zone === "inside_dhaka"
      ? "Inside Dhaka City"
      : "Outside Dhaka (All BD)";
  const deliveryFeeText =
    order.deliveryFee === 0 ? "FREE" : `৳${order.deliveryFee.toLocaleString("en-US")}`;
  const cleanCustomerPhone = order.customer.phone.replace(/[^0-9]/g, "");
  const customerWaPhone = cleanCustomerPhone.startsWith("880")
    ? cleanCustomerPhone
    : cleanCustomerPhone.startsWith("0")
      ? `88${cleanCustomerPhone}`
      : `880${cleanCustomerPhone}`;

  const itemRows = order.items
    .map(
      (item, idx) => `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #262626;color:#999999;font-size:12px;">${idx + 1}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #262626;color:#f8f8f6;font-size:13px;font-weight:600;">
          ${escapeHtml(item.name)}
          <div style="font-size:11px;color:#999999;font-weight:400;margin-top:2px;">
            Size: ${escapeHtml(item.size)} &bull; Color: ${escapeHtml(item.color)}
          </div>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #262626;color:#f8f8f6;font-size:12px;text-align:center;">${item.quantity}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #262626;color:#e5c76b;font-size:13px;font-weight:700;text-align:right;">
          ৳${(item.price * item.quantity).toLocaleString("en-US")}
        </td>
      </tr>`
    )
    .join("");

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>ARVYNO Order #${escapeHtml(order.id)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#080808;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f8f8f6;">
  <div style="max-width:620px;margin:0 auto;background-color:#111111;border:1px solid #262626;border-radius:16px;overflow:hidden;">
    <div style="padding:24px 28px;background:linear-gradient(135deg,#17140d 0%,#0d0d0d 100%);border-bottom:1px solid #2a2414;">
      <div style="font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#c9a227;font-weight:700;">
        ARVYNO &mdash; WEAR YOUR IDENTITY
      </div>
      <h1 style="margin:8px 0 4px;font-size:22px;color:#ffffff;">
        ${isAdmin ? "New Order Received" : "Order Confirmed"} &mdash; #${escapeHtml(order.id)}
      </h1>
      <p style="margin:0;font-size:12px;color:#a0a0a0;">
        Placed on ${new Date(order.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })} (BDT)
      </p>
    </div>

    <div style="padding:24px 28px;">
      <div style="background-color:#161616;border:1px solid #262626;border-radius:12px;padding:16px;margin-bottom:20px;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#c9a227;font-weight:700;margin-bottom:10px;">
          Customer &amp; Delivery Details
        </div>
        <p style="margin:4px 0;font-size:13px;"><strong>Name:</strong> ${escapeHtml(order.customer.fullName)}</p>
        <p style="margin:4px 0;font-size:13px;"><strong>Phone:</strong> <a href="tel:${escapeHtml(order.customer.phone)}" style="color:#e5c76b;text-decoration:none;">${escapeHtml(order.customer.phone)}</a></p>
        ${order.customer.email ? `<p style="margin:4px 0;font-size:13px;"><strong>Email:</strong> ${escapeHtml(order.customer.email)}</p>` : ""}
        <p style="margin:4px 0;font-size:13px;"><strong>Zone:</strong> ${escapeHtml(zoneLabel)}</p>
        <p style="margin:4px 0;font-size:13px;"><strong>Address:</strong> ${escapeHtml(fullLocation)}</p>
        ${order.customer.deliveryNote ? `<p style="margin:6px 0 0;font-size:12px;color:#e5c76b;"><strong>Note:</strong> ${escapeHtml(order.customer.deliveryNote)}</p>` : ""}
        ${
          isAdmin
            ? `<div style="margin-top:12px;">
                 <a href="https://wa.me/${escapeHtml(customerWaPhone)}" style="display:inline-block;padding:8px 14px;background-color:#25D366;color:#000000;font-size:11px;font-weight:700;border-radius:8px;text-decoration:none;text-transform:uppercase;letter-spacing:0.8px;">
                   Message Customer on WhatsApp
                 </a>
               </div>`
            : ""
        }
      </div>

      <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
        <thead>
          <tr>
            <th style="padding:8px;border-bottom:2px solid #2b2b2b;text-align:left;font-size:11px;color:#888888;text-transform:uppercase;">#</th>
            <th style="padding:8px;border-bottom:2px solid #2b2b2b;text-align:left;font-size:11px;color:#888888;text-transform:uppercase;">Product</th>
            <th style="padding:8px;border-bottom:2px solid #2b2b2b;text-align:center;font-size:11px;color:#888888;text-transform:uppercase;">Qty</th>
            <th style="padding:8px;border-bottom:2px solid #2b2b2b;text-align:right;font-size:11px;color:#888888;text-transform:uppercase;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${itemRows}
        </tbody>
      </table>

      <div style="background-color:#161616;border:1px solid #2a2414;border-radius:12px;padding:16px;">
        <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px;">
          <span style="color:#a0a0a0;">Subtotal:</span>
          <span style="font-weight:600;">৳${order.subtotal.toLocaleString("en-US")}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:10px;">
          <span style="color:#a0a0a0;">Delivery Fee:</span>
          <span style="font-weight:600;color:#e5c76b;">${deliveryFeeText}</span>
        </div>
        <div style="border-top:1px solid #2b2b2b;padding-top:10px;display:flex;justify-content:space-between;font-size:16px;font-weight:700;">
          <span>Payable (Cash on Delivery):</span>
          <span style="color:#e5c76b;">৳${order.total.toLocaleString("en-US")}</span>
        </div>
      </div>
    </div>

    <div style="padding:16px 28px;background-color:#0b0b0b;border-top:1px solid #1f1f1f;font-size:11px;color:#777777;text-align:center;">
      ARVYNO Atelier &bull; ${escapeHtml(BRAND.siteUrl)} &bull; WhatsApp: ${escapeHtml(BRAND.contact.whatsappDisplay)}
    </div>
  </div>
</body>
</html>`;
}

/**
 * Sends order confirmation emails via Nodemailer:
 * 1. Always notifies the admin email (`arvyno365@gmail.com` or `process.env.ADMIN_EMAIL`)
 * 2. Sends an order receipt to the customer when customer email is provided
 */
export async function sendOrderEmails(order: Order): Promise<EmailDispatchResult> {
  const transporter = createTransporter();
  if (!transporter) {
    return {
      adminSent: false,
      customerSent: false,
      error: "SMTP credentials (SMTP_USER / SMTP_PASS) are not configured.",
    };
  }

  const adminEmail =
    process.env.ADMIN_EMAIL?.trim() || BRAND.contact.adminEmail || "arvyno365@gmail.com";
  const fromAddress =
    process.env.SMTP_FROM?.trim() || `"ARVYNO Atelier" <${process.env.SMTP_USER}>`;
  const plainText = formatOrderForWhatsApp(order);

  let adminSent = false;
  let customerSent = false;
  const errors: string[] = [];

  try {
    await transporter.sendMail({
      from: fromAddress,
      to: adminEmail,
      ...(order.customer.email ? { replyTo: order.customer.email } : {}),
      subject: `[NEW ORDER #${order.id}] ${order.customer.fullName} — ৳${order.total} (COD)`,
      text: plainText,
      html: buildOrderHtml(order, true),
    });
    adminSent = true;
  } catch (err) {
    errors.push(err instanceof Error ? `Admin email failed: ${err.message}` : "Admin email failed");
  }

  if (order.customer.email) {
    try {
      await transporter.sendMail({
        from: fromAddress,
        to: order.customer.email,
        subject: `ARVYNO Order Confirmed — #${order.id}`,
        text: plainText,
        html: buildOrderHtml(order, false),
      });
      customerSent = true;
    } catch (err) {
      errors.push(
        err instanceof Error ? `Customer email failed: ${err.message}` : "Customer email failed"
      );
    }
  }

  return {
    adminSent,
    customerSent,
    error: errors.length > 0 ? errors.join(" | ") : undefined,
  };
}
