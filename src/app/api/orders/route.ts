import { NextRequest, NextResponse } from "next/server";
import { PRODUCTS } from "@/data/products";
import { DELIVERY_CONFIG } from "@/lib/constants";
import { generateOrderId } from "@/lib/utils";
import { CartItem } from "@/types/cart";
import { CustomerInfo, DeliveryZone, Order } from "@/types/order";
import { saveServerOrder, getServerOrder } from "@/lib/orders-store";
import { sendOrderEmails } from "@/lib/notifications/mailer";
import { sendWhatsAppOrderAlert } from "@/lib/notifications/whatsapp";

export const runtime = "nodejs";

interface CreateOrderPayload {
  customer?: Partial<CustomerInfo>;
  items?: Partial<CartItem>[];
}

const BD_PHONE_REGEX = /^(\+?880|0)1[3-9]\d{8}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as CreateOrderPayload;
    const rawCustomer = body?.customer;
    const rawItems = body?.items;

    if (!rawCustomer || typeof rawCustomer !== "object") {
      return NextResponse.json(
        { success: false, message: "Customer details are required." },
        { status: 400 }
      );
    }

    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return NextResponse.json(
        { success: false, message: "Cannot create an order with an empty cart." },
        { status: 400 }
      );
    }

    const fullName = rawCustomer.fullName?.trim() || "";
    const phone = rawCustomer.phone?.trim() || "";
    const email = rawCustomer.email?.trim() || "";
    const address = rawCustomer.address?.trim() || "";
    const city = rawCustomer.city?.trim() || "";

    if (!fullName) {
      return NextResponse.json(
        { success: false, message: "Full name is required." },
        { status: 400 }
      );
    }

    const cleanPhone = phone.replace(/[\s-]/g, "");
    if (!BD_PHONE_REGEX.test(cleanPhone)) {
      return NextResponse.json(
        {
          success: false,
          message: "Please provide a valid Bangladesh mobile phone number.",
        },
        { status: 400 }
      );
    }

    if (!email || !EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        {
          success: false,
          message: "Please provide a valid email address.",
        },
        { status: 400 }
      );
    }

    if (!address || !city) {
      return NextResponse.json(
        {
          success: false,
          message: "Delivery district and street address are required.",
        },
        { status: 400 }
      );
    }

    // Verify cart items and prices against authoritative product catalog
    const productMap = new Map(PRODUCTS.map((p) => [p.id, p]));
    const verifiedItems: CartItem[] = [];

    for (const rawItem of rawItems) {
      if (!rawItem.productId) {
        return NextResponse.json(
          { success: false, message: "Invalid item in cart." },
          { status: 400 }
        );
      }

      const catalogProduct = productMap.get(rawItem.productId);
      const quantity = Math.max(1, Math.floor(Number(rawItem.quantity) || 1));
      const unitPrice = catalogProduct
        ? catalogProduct.price
        : Number(rawItem.price);

      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        return NextResponse.json(
          { success: false, message: "Invalid product pricing detected." },
          { status: 400 }
        );
      }

      verifiedItems.push({
        id:
          rawItem.id ||
          `${rawItem.productId}-${rawItem.size || "M"}-${rawItem.color || "Default"}`,
        productId: rawItem.productId,
        slug: catalogProduct?.slug || rawItem.slug || "",
        name: catalogProduct?.name || rawItem.name || "ARVYNO Garment",
        price: unitPrice,
        image:
          catalogProduct?.images?.[0] ||
          rawItem.image ||
          "/images/logo/arvyno-logo.png",
        size: rawItem.size || "M",
        color: rawItem.color || "Default",
        quantity,
        maxStock: catalogProduct?.stock ?? Number(rawItem.maxStock ?? 50),
      });
    }

    const subtotal = verifiedItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    const zone: DeliveryZone =
      rawCustomer.zone === "outside_dhaka" ? "outside_dhaka" : "inside_dhaka";

    const deliveryFee =
      subtotal >= DELIVERY_CONFIG.freeDeliveryThreshold
        ? 0
        : zone === "inside_dhaka"
          ? DELIVERY_CONFIG.insideDhaka
          : DELIVERY_CONFIG.outsideDhaka;

    const discount = 0;
    const total = subtotal + deliveryFee - discount;

    const customer: CustomerInfo = {
      fullName,
      phone,
      email: rawCustomer.email?.trim() || undefined,
      address,
      division: rawCustomer.division?.trim() || undefined,
      city,
      upazila: rawCustomer.upazila?.trim() || undefined,
      union: rawCustomer.union?.trim() || undefined,
      zone,
      postalCode: rawCustomer.postalCode?.trim() || undefined,
      deliveryNote: rawCustomer.deliveryNote?.trim() || undefined,
    };

    const order: Order = {
      id: generateOrderId(),
      customer,
      items: verifiedItems,
      subtotal,
      deliveryFee,
      discount,
      total,
      paymentMethod: "cod",
      status: "confirmed",
      createdAt: new Date().toISOString(),
    };

    // Dispatch Email (Nodemailer -> arvyno365@gmail.com) and WhatsApp (01886-957897)
    const [emailOutcome, whatsappOutcome] = await Promise.allSettled([
      sendOrderEmails(order),
      sendWhatsAppOrderAlert(order),
    ]);

    const emailResult =
      emailOutcome.status === "fulfilled"
        ? emailOutcome.value
        : {
            adminSent: false,
            customerSent: false,
            error:
              emailOutcome.reason instanceof Error
                ? emailOutcome.reason.message
                : "Email notification error",
          };

    const whatsappResult =
      whatsappOutcome.status === "fulfilled"
        ? whatsappOutcome.value
        : {
            sent: false,
            error:
              whatsappOutcome.reason instanceof Error
                ? whatsappOutcome.reason.message
                : "WhatsApp notification error",
          };

    order.notifications = {
      email: emailResult,
      whatsapp: whatsappResult,
    };

    if (emailResult.error) {
      console.warn(`[Order ${order.id}] Email notice:`, emailResult.error);
    }
    if (whatsappResult.error) {
      console.warn(`[Order ${order.id}] WhatsApp notice:`, whatsappResult.error);
    }

    saveServerOrder(order);

    return NextResponse.json(
      {
        success: true,
        order,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating order:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Unable to process your order right now. Please try again.",
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  const orderId = request.nextUrl.searchParams.get("id")?.trim();

  if (!orderId) {
    return NextResponse.json(
      { success: false, message: "Order ID query parameter is required." },
      { status: 400 }
    );
  }

  const order = getServerOrder(orderId);
  if (!order) {
    return NextResponse.json(
      { success: false, message: "Order not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, order });
}
