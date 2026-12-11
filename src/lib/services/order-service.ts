import { Order, CustomerInfo } from "@/types/order";
import { CartItem } from "@/types/cart";

// Client-storage bridge for guest orders alongside /api/orders backend
const ORDERS_STORAGE_KEY = "arvyno_guest_orders";

function cacheOrderLocally(order: Order) {
  if (typeof window === "undefined") return;
  try {
    const existing: Order[] = JSON.parse(
      localStorage.getItem(ORDERS_STORAGE_KEY) || "[]"
    );
    const filtered = existing.filter((o) => o.id !== order.id);
    filtered.unshift(order);
    localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(filtered));
  } catch {
    // ignore storage quota errors
  }
}

export async function createOrder(
  customer: CustomerInfo,
  items: CartItem[]
): Promise<Order> {
  if (!items || items.length === 0) {
    throw new Error("Cannot create an order with an empty cart.");
  }

  const response = await fetch("/api/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ customer, items }),
  });

  const payload = (await response.json().catch(() => null)) as {
    success?: boolean;
    message?: string;
    order?: Order;
  } | null;

  if (!response.ok || !payload?.success || !payload.order) {
    throw new Error(
      payload?.message || "Failed to place your order. Please try again."
    );
  }

  cacheOrderLocally(payload.order);
  return payload.order;
}

export async function getOrderById(orderId: string): Promise<Order | null> {
  if (typeof window !== "undefined") {
    try {
      const orders: Order[] = JSON.parse(
        localStorage.getItem(ORDERS_STORAGE_KEY) || "[]"
      );
      const localMatch = orders.find((o) => o.id === orderId);
      if (localMatch) return localMatch;
    } catch {
      // fall through to API lookup
    }
  }

  try {
    const response = await fetch(
      `/api/orders?id=${encodeURIComponent(orderId)}`,
      { cache: "no-store" }
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      success?: boolean;
      order?: Order;
    };
    return payload.success && payload.order ? payload.order : null;
  } catch {
    return null;
  }
}

export { formatOrderForWhatsApp, generateWhatsAppOrderUrl } from "@/lib/utils";
