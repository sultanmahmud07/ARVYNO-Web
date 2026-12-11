import { Order } from "@/types/order";

const globalForOrders = globalThis as unknown as {
  arvynoOrdersStore?: Map<string, Order>;
};

const ordersStore =
  globalForOrders.arvynoOrdersStore ?? new Map<string, Order>();

if (process.env.NODE_ENV !== "production") {
  globalForOrders.arvynoOrdersStore = ordersStore;
}

export function saveServerOrder(order: Order): void {
  ordersStore.set(order.id, order);
}

export function getServerOrder(orderId: string): Order | null {
  return ordersStore.get(orderId) ?? null;
}

export function listServerOrders(): Order[] {
  return Array.from(ordersStore.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}
