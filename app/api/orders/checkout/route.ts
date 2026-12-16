import { NextResponse } from "next/server";
import { db } from "@/lib/db/db";
import { getAuthUser } from "@/lib/auth/auth";
import { ensureSalesOrdersTable } from "@/lib/queries/orders";
import { createServiceBooking } from "@/lib/queries/bookings";
import { checkBookingSlotCapacity } from "@/lib/db/booking-slot-settings";
import { isPlatformAdminRestrictedUser, isUserStoreOwner } from "@/lib/auth/store-ownership";
import { ensureOrCreateSalesWorkChat } from "@/lib/db/sales-work-chat";

const ORDER_VERTICALS = new Set(["product", "dish"]);
const BOOKING_VERTICALS = new Set([
  "service",
  "consultation",
  "meeting",
  "vehicle",
  "property",
  "event",
  "room",
  "course",
]);

function resolveDefaultSourceUrl(params: {
  sourceUrl?: string | null;
  verticalType: string;
  recordId?: number | null;
  businessId?: number | null;
  professionalId?: number | null;
  institutionId?: number | null;
}) {
  if (params.sourceUrl && params.sourceUrl.trim()) return params.sourceUrl.trim();
  if (params.recordId) {
    switch (params.verticalType) {
      case "dish":
        return `/dishes/${params.recordId}`;
      case "product":
        return `/products/${params.recordId}`;
      case "vehicle":
        return `/vehicles/${params.recordId}`;
      case "property":
        return `/properties/${params.recordId}`;
      case "event":
        return `/events/${params.recordId}`;
      case "room":
        return `/rooms/${params.recordId}`;
      case "course":
        return `/courses/${params.recordId}`;
      default:
        return `/services/${params.recordId}`;
    }
  }
  if (params.businessId) return `/business/${params.businessId}`;
  if (params.professionalId) return `/professional/${params.professionalId}`;
  if (params.institutionId) return `/institutes/${params.institutionId}`;
  return "/explore";
}

export async function POST(req: Request) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser?.id) {
      return NextResponse.json(
        { error: "Login required. Please sign in or register before ordering or booking." },
        { status: 401 }
      );
    }
    if (isPlatformAdminRestrictedUser(authUser)) {
      return NextResponse.json(
        { error: "Platform Admin Restriction: Platform Admin accounts cannot place orders or make bookings." },
        { status: 403 }
      );
    }

    const body = await req.json();

    const {
      itemName,
      items,
      itemType = "product",
      verticalType,
      recordId,
      serviceId,
      quantity = 1,
      unitPrice = 0,
      totalAmount = 0,
      fulfillmentType = "pickup",
      bookingMode,
      scheduledDate,
      checkOutDate,
      scheduledTime,
      guestsOrAttendees,
      shippingAddress,
      paymentMethod = "Online (UPI / Card)",
      customerName,
      customerEmail,
      customerPhone,
      notes,
      institutionId,
      businessId,
      professionalId,
      sellerUserId,
      sourceUrl,
      metadata,
    } = body;

    const rawType = String(verticalType || itemType || "product").trim().toLowerCase();
    const resolvedVerticalType =
      rawType === "dishes" ? "dish"
      : rawType === "products" ? "product"
      : rawType === "services" ? "service"
      : rawType === "vehicles" ? "vehicle"
      : rawType === "properties" ? "property"
      : rawType === "events" ? "event"
      : rawType === "rooms" ? "room"
      : rawType === "courses" ? "course"
      : rawType;

    const isOrder = ORDER_VERTICALS.has(resolvedVerticalType);
    const isBooking = BOOKING_VERTICALS.has(resolvedVerticalType);

    if (!isOrder && !isBooking) {
      return NextResponse.json(
        { error: "Unsupported vertical type for checkout or booking." },
        { status: 400 }
      );
    }

    const hasMultiItems = Array.isArray(items) && items.length > 0;
    const resolvedItemName = hasMultiItems
      ? (items.length === 1 ? items[0].name : `${items[0].name} (+${items.length - 1} more items)`)
      : (itemName || "");

    const resolvedName = (customerName || authUser.full_name || "").trim();
    const resolvedPhone = (customerPhone || authUser.phone || "").trim();
    const resolvedEmail = (customerEmail || authUser.email || "").trim().toLowerCase();

    if (!resolvedItemName || !resolvedName || (!resolvedPhone && !resolvedEmail)) {
      return NextResponse.json(
        { error: "Item name, full name, and contact info (phone or email) are required." },
        { status: 400 }
      );
    }

    if (!scheduledDate) {
      return NextResponse.json(
        { error: isBooking ? "Preferred date is required." : "Preferred delivery/pickup date is required." },
        { status: 400 }
      );
    }

    const currentUserId = Number(authUser.id);
    const userInstId = (authUser as any)?.institution_id ? Number((authUser as any).institution_id) : null;
    const isOwnerInstMatch = Boolean(
      userInstId &&
      isUserStoreOwner(authUser, { institution_id: userInstId, institution_profile_id: userInstId })
    );
    const ownerInstIdParam = isOwnerInstMatch && userInstId ? userInstId : -1;

    const resolvedBusinessId = businessId
      ? Number(businessId)
      : Array.isArray(items) && (items[0]?.business_id || items[0]?.businessId)
      ? Number(items[0]?.business_id || items[0]?.businessId)
      : null;

    const resolvedProfId = professionalId ? Number(professionalId) : null;
    const resolvedInstId = institutionId
      ? Number(institutionId)
      : Array.isArray(items) && items[0]?.institution_id
      ? Number(items[0].institution_id)
      : null;

    // Self-ordering / self-booking prevention (only block genuine owners of that store/listing, never other roles)
    if (sellerUserId && Number(sellerUserId) === currentUserId) {
      return NextResponse.json(
        { error: "Store Owner Restriction: You cannot order or book from your own listing." },
        { status: 403 }
      );
    }

    if (resolvedInstId) {
      const ownInstCheck = await db.query(
        `SELECT id, name FROM institution_profiles WHERE id = $1 AND user_id = $2 LIMIT 1`,
        [resolvedInstId, currentUserId]
      ).catch(() => ({ rows: [] as any[] }));
      if (
        ownInstCheck.rows.length > 0 ||
        isUserStoreOwner(authUser, { institution_id: resolvedInstId, institution_profile_id: resolvedInstId })
      ) {
        return NextResponse.json(
          { error: "Store Owner Restriction: You cannot order or book from your own institution store." },
          { status: 403 }
        );
      }
    }

    const targetBusinessIds: number[] = [];
    if (resolvedBusinessId) targetBusinessIds.push(resolvedBusinessId);
    if (Array.isArray(items)) {
      items.forEach((it: any) => {
        const bId = it.businessId || it.business_id;
        if (bId && !targetBusinessIds.includes(Number(bId))) {
          targetBusinessIds.push(Number(bId));
        }
      });
    }

    if (targetBusinessIds.length > 0) {
      const ownBizCheck = await db.query(
        `SELECT id, name FROM business_profiles
         WHERE id = ANY($1::int[])
           AND (user_id = $2 OR ($3 > 0 AND institution_profile_id = $3))
         LIMIT 1`,
        [targetBusinessIds, currentUserId, ownerInstIdParam]
      );
      if (ownBizCheck.rows.length > 0) {
        return NextResponse.json(
          { error: `Store Owner Restriction: You cannot order or book from your own business (${ownBizCheck.rows[0].name}).` },
          { status: 403 }
        );
      }
    }

    if (resolvedProfId) {
      const ownProfCheck = await db.query(
        `SELECT id, name FROM professional_profiles
         WHERE id = $1 AND (user_id = $2 OR ($3 > 0 AND institution_profile_id = $3))
         LIMIT 1`,
        [resolvedProfId, currentUserId, ownerInstIdParam]
      );
      if (ownProfCheck.rows.length > 0) {
        return NextResponse.json(
          { error: `Store Owner Restriction: You cannot book your own professional profile (${ownProfCheck.rows[0].name}).` },
          { status: 403 }
        );
      }
    }

    let resolvedSellerUserId = sellerUserId ? Number(sellerUserId) : null;
    if (!resolvedSellerUserId && resolvedBusinessId) {
      const bOwner = await db.query(
        "SELECT user_id FROM business_profiles WHERE id = $1 LIMIT 1",
        [resolvedBusinessId]
      );
      if (bOwner.rows.length > 0) {
        resolvedSellerUserId = bOwner.rows[0].user_id || null;
      }
    }
    if (!resolvedSellerUserId && resolvedProfId) {
      const pOwner = await db.query(
        "SELECT user_id FROM professional_profiles WHERE id = $1 LIMIT 1",
        [resolvedProfId]
      );
      if (pOwner.rows.length > 0) {
        resolvedSellerUserId = pOwner.rows[0].user_id || null;
      }
    }
    if (!resolvedSellerUserId && resolvedInstId) {
      const iOwner = await db.query(
        "SELECT user_id FROM institution_profiles WHERE id = $1 LIMIT 1",
        [resolvedInstId]
      ).catch(() => ({ rows: [] as any[] }));
      if (iOwner.rows.length > 0) {
        resolvedSellerUserId = iOwner.rows[0].user_id || null;
      }
    }

    const numericRecordId = recordId ? Number(recordId) : (serviceId ? Number(serviceId) : null);
    const resolvedSourceUrl = resolveDefaultSourceUrl({
      sourceUrl,
      verticalType: resolvedVerticalType,
      recordId: numericRecordId,
      businessId: resolvedBusinessId,
      professionalId: resolvedProfId,
      institutionId: resolvedInstId,
    });

    const isPaid =
      String(paymentMethod || "").toLowerCase().includes("online") ||
      String(paymentMethod || "").toLowerCase().includes("upi") ||
      String(paymentMethod || "").toLowerCase().includes("card");

    const itemsSubtotal = hasMultiItems
      ? items.reduce(
          (sum: number, it: any) => sum + Number(it.unitPrice || it.price || 0) * Math.max(1, Number(it.quantity) || 1),
          0
        )
      : Number(unitPrice) * Math.max(1, Number(quantity));

    const computedTotal = Number(totalAmount) > 0 ? Number(totalAmount) : itemsSubtotal;

    // ---------------------------------------------------------
    // BRANCH 1: BOOKINGS -> save cleanly to `service_bookings`
    // ---------------------------------------------------------
    if (isBooking) {
      if ((resolvedBusinessId || resolvedInstId) && scheduledDate && scheduledTime) {
        const cap = await checkBookingSlotCapacity(db, {
          businessId: resolvedBusinessId,
          institutionId: resolvedInstId,
          bookingDate: scheduledDate,
          bookingTime: scheduledTime,
        });
        if (!cap.allowed) {
          return NextResponse.json(
            {
              error: `This time slot (${scheduledTime}) is full (${cap.currentCount}/${cap.maxBookingsPerSlot} bookings reached). Please pick another slot.`,
            },
            { status: 409 }
          );
        }
      }

      const resolvedBookingMode = bookingMode || fulfillmentType || "In-Person";
      const bookingNotes = [
        resolvedBookingMode ? `Mode: ${resolvedBookingMode}` : null,
        checkOutDate ? `Check-out: ${checkOutDate}` : null,
        guestsOrAttendees ? `Count: ${guestsOrAttendees}` : null,
        shippingAddress ? `Location: ${shippingAddress}` : null,
        notes ? String(notes).trim() : null,
      ]
        .filter(Boolean)
        .join(" | ");

      const createdBooking = await createServiceBooking({
        customerUserId: currentUserId,
        customerName: resolvedName,
        customerEmail: resolvedEmail,
        customerPhone: resolvedPhone,
        businessId: resolvedBusinessId,
        professionalId: resolvedProfId,
        institutionId: resolvedInstId,
        sellerUserId: resolvedSellerUserId,
        serviceId: resolvedVerticalType === "service" ? (numericRecordId || null) : null,
        recordId: numericRecordId,
        verticalType: resolvedVerticalType,
        serviceName: resolvedItemName,
        bookingDate: scheduledDate,
        checkOutDate: checkOutDate || null,
        bookingTime: scheduledTime || null,
        bookingMode: resolvedBookingMode,
        guestsOrAttendees: guestsOrAttendees ? Number(guestsOrAttendees) : null,
        notes: bookingNotes || null,
        status: "pending",
        totalPrice: computedTotal,
        paymentStatus: computedTotal <= 0 ? "Free / On Request" : isPaid ? "Paid" : "Pending",
        paymentMethod: computedTotal <= 0 ? "No Payment Required" : paymentMethod,
        sourceUrl: resolvedSourceUrl,
        metadata: metadata || {},
      });

      return NextResponse.json({
        success: true,
        kind: "booking",
        message: "Booking confirmed! You can track it in your Bookings section.",
        booking: createdBooking,
        order: {
          ...createdBooking,
          order_number: createdBooking.booking_number,
        },
      });
    }

    // ---------------------------------------------------------
    // BRANCH 2: ORDERS (product / dish) -> `sales_orders` + `sales_order_items`
    // ---------------------------------------------------------
    await ensureSalesOrdersTable();

    if (fulfillmentType === "appointment") {
      return NextResponse.json(
        { error: "Orders must use pickup or delivery fulfillment." },
        { status: 400 }
      );
    }

    const randPart = Math.floor(Math.random() * 9000 + 1000);
    const orderNumber = `ORD-${new Date().getFullYear()}-${randPart}`;

    const formattedAddress =
      fulfillmentType === "pickup"
        ? `Store Pickup scheduled for ${scheduledDate} at ${scheduledTime || "Store hours"}${shippingAddress ? ` (${shippingAddress})` : ""}`
        : `${shippingAddress || "Customer delivery address"} [Preferred Delivery: ${scheduledDate} at ${scheduledTime || "Anytime"}]`;

    const fullNotes = [
      `Type: ${resolvedVerticalType === "dish" ? "Dish Order" : "Product Order"} (${fulfillmentType === "pickup" ? "Store Pickup" : "Doorstep Delivery"})`,
      `Date & Time: ${scheduledDate} ${scheduledTime ? `@ ${scheduledTime}` : ""}`,
      notes ? `Customer Note: ${String(notes).trim()}` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    const itemCode = resolvedVerticalType === "dish" ? "DISH-ORD" : "PRD-ORD";
    const orderItems = hasMultiItems
      ? items.map((it: { name?: string; quantity?: number; unitPrice?: number; price?: number }) => {
          const itQty = Math.max(1, Number(it.quantity) || 1);
          const itPrice = Number(it.unitPrice || it.price || 0);
          return {
            product_name: it.name || "Item",
            product_code: itemCode,
            quantity: itQty,
            unit_price: itPrice,
            total_price: itPrice * itQty,
          };
        })
      : [
          {
            product_name: resolvedItemName,
            product_code: itemCode,
            quantity: Math.max(1, Number(quantity)),
            unit_price: Number(unitPrice) || computedTotal,
            total_price: computedTotal,
          },
        ];

    const orderRes = await db.query(
      `INSERT INTO platform_activities (
         record_type, reference_code, institution_id, customer_name, customer_email, customer_phone,
         subtotal_amount, discount_amount, tax_amount, amount,
         payment_status, payment_method, fulfillment_status, status,
         shipping_address, message, user_id,
         business_id, professional_id, seller_user_id, target_type, title, source_url, items, metadata,
         scheduled_date, scheduled_time
       ) VALUES (
         'order', $1, $2, $3, $4, $5,
         $6, $7, $8, $9,
         $10, $11, $12, $12,
         $13, $14, $15,
         $16, $17, $18, $19, $20, $21, $22::jsonb, $23::jsonb,
         $24, $25
       )
       RETURNING *, reference_code AS order_number, amount AS total_amount`,
      [
        orderNumber,
        resolvedInstId || null,
        resolvedName,
        resolvedEmail,
        resolvedPhone,
        itemsSubtotal,
        0,
        0,
        computedTotal,
        isPaid ? "Paid" : "Pending",
        paymentMethod,
        "Received",
        formattedAddress,
        fullNotes,
        currentUserId,
        resolvedBusinessId || null,
        resolvedProfId || null,
        resolvedSellerUserId || null,
        resolvedVerticalType,
        resolvedItemName,
        resolvedSourceUrl,
        JSON.stringify(orderItems),
        JSON.stringify({
          vertical_type: resolvedVerticalType,
          record_id: numericRecordId || null,
          scheduled_date: scheduledDate || null,
          scheduled_time: scheduledTime || null,
        }),
        scheduledDate || null,
        scheduledTime || null,
      ]
    );

    const createdOrder = orderRes.rows[0];
    if (createdOrder?.id) {
      try {
        await ensureOrCreateSalesWorkChat({
          sourceType: "order",
          sourceId: String(createdOrder.id),
          actorUser: authUser?.id
            ? {
                id: authUser.id,
                full_name: authUser.full_name,
                email: authUser.email,
                phone: authUser.phone,
                role_codes: authUser.role_codes,
              }
            : null,
        });
      } catch (chatErr) {
        console.error("[orders/checkout POST] auto work-chat error:", chatErr);
      }
    }

    return NextResponse.json({
      success: true,
      kind: "order",
      message: "Order placed successfully!",
      order: {
        ...createdOrder,
        order_number: orderNumber,
        items: hasMultiItems
          ? items.map((it: any) => ({
              product_name: it.name,
              quantity: Math.max(1, Number(it.quantity) || 1),
              unit_price: Number(it.unitPrice || it.price || 0),
              total_price: Number(it.unitPrice || it.price || 0) * Math.max(1, Number(it.quantity) || 1),
            }))
          : [
              {
                product_name: resolvedItemName,
                quantity: Math.max(1, Number(quantity)),
                unit_price: Number(unitPrice) || computedTotal,
                total_price: computedTotal,
              },
            ],
      },
    });
  } catch (err: any) {
    console.error("[Checkout Order API] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to process request" },
      { status: 500 }
    );
  }
}
