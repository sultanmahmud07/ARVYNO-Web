import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPrice(price: number): string {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(price).replace("BDT", "৳").trim();
}

export function calculateDiscountPercentage(price: number, compareAtPrice?: number): number | null {
  if (!compareAtPrice || compareAtPrice <= price) return null;
  return Math.round(((compareAtPrice - price) / compareAtPrice) * 100);
}

export function generateOrderId(): string {
  const timestamp = Date.now().toString().slice(-4);
  const random = Math.floor(1000 + Math.random() * 9000);
  return `ARV-${timestamp}${random}`;
}

export function formatCustomerLocation(customer: {
  address: string;
  union?: string;
  upazila?: string;
  city: string;
  division?: string;
  postalCode?: string;
}): string {
  const locationParts = [
    customer.address,
    customer.union,
    customer.upazila,
    customer.city,
    customer.division,
  ]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));

  const base = locationParts.join(", ");
  return customer.postalCode?.trim() ? `${base} - ${customer.postalCode.trim()}` : base;
}

/**
 * Formats an order into a clean, cross-platform WhatsApp text invoice.
 * Avoids 4-byte astral emojis so `api.whatsapp.com` & macOS/Windows desktop deep links
 * never mangle characters into replacement glyphs.
 */
export function formatOrderForWhatsApp(order: {
  id: string;
  customer: {
    fullName: string;
    phone: string;
    address: string;
    division?: string;
    city: string;
    upazila?: string;
    union?: string;
    zone: string;
    postalCode?: string;
    deliveryNote?: string;
  };
  items: Array<{
    name: string;
    size: string;
    color: string;
    quantity: number;
    price: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  total: number;
}): string {
  const itemsText = order.items
    .map(
      (item, idx) =>
        `${idx + 1}. *${item.name}*\n   - Size: ${item.size} | Color: ${item.color}\n   - Qty: ${item.quantity} x BDT ${item.price} = BDT ${item.price * item.quantity}`
    )
    .join("\n\n");

  const zoneLabel =
    order.customer.zone === "inside_dhaka"
      ? "Inside Dhaka City"
      : "Outside Dhaka";

  const deliveryText =
    order.deliveryFee === 0 ? "FREE" : `BDT ${order.deliveryFee}`;

  const noteText = order.customer.deliveryNote
    ? `\n*Customer Note:* ${order.customer.deliveryNote}`
    : "";

  const fullAddress = formatCustomerLocation(order.customer);

  return `*NEW ARVYNO ORDER - #${order.id}*
------------------------
*Customer Name:* ${order.customer.fullName}
*Phone Number:* ${order.customer.phone}
*Delivery Address:* ${fullAddress}
*Delivery Zone:* ${zoneLabel} (${deliveryText})${noteText}

*ORDER ITEMS (${order.items.length}):*
${itemsText}

------------------------
*Subtotal:* BDT ${order.subtotal}
*Delivery Fee:* ${deliveryText}
*Total Payable (COD):* BDT ${order.total}
*Payment Method:* Cash on Delivery
------------------------
*Ordered via:* https://www.arvynobd.com`;
}

/**
 * Normalizes a Bangladesh WhatsApp phone number to international digit format (e.g. "8801886957897").
 */
export function normalizeWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) {
    return `88${digits}`;
  }
  return digits;
}

/**
 * Generates direct WhatsApp chat URL with prefilled order text
 */
export function generateWhatsAppOrderUrl(
  order: {
    id: string;
    customer: {
      fullName: string;
      phone: string;
      address: string;
      division?: string;
      city: string;
      upazila?: string;
      union?: string;
      zone: string;
      postalCode?: string;
      deliveryNote?: string;
    };
    items: Array<{
      name: string;
      size: string;
      color: string;
      quantity: number;
      price: number;
    }>;
    subtotal: number;
    deliveryFee: number;
    total: number;
  },
  whatsappNumber: string = "8801886957897"
): string {
  const message = formatOrderForWhatsApp(order);
  const normalized = normalizeWhatsAppNumber(whatsappNumber);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

