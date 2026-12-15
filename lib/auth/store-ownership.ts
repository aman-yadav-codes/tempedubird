const PLATFORM_ADMIN_ROLE_CODES = new Set([
  "platform_admin",
  "super_admin",
  "platformadmin",
  "superadmin",
]);

export const PLATFORM_ADMIN_ACTION_RESTRICTION_MSG =
  "Platform Admin accounts cannot place bookings, orders, or enquiries.";

export function isPlatformAdminRestrictedUser(user: any | null | undefined): boolean {
  if (!user) return false;
  if (user.is_super_admin) return true;
  const codes: string[] = [];
  if (Array.isArray(user.role_codes)) {
    for (const r of user.role_codes) {
      const val = String(r || "").toLowerCase().trim();
      if (val) codes.push(val);
    }
  }
  const singleCode = String(user.role_code || user.role || "").toLowerCase().trim();
  if (singleCode) codes.push(singleCode);
  if (codes.some((c) => PLATFORM_ADMIN_ROLE_CODES.has(c))) {
    return true;
  }
  if (Array.isArray(user.permissions) && user.permissions.includes("*")) {
    return true;
  }
  return false;
}

const OWNER_MEMBERSHIP_ROLE_CODES = new Set([
  "institution_admin",
  "business_owner",
  "professional_provider",
  "professional_organization",
  "school_owner",
  "college_owner",
  "university_owner",
  "library_owner",
  "pg_owner",
]);

const OWNER_MEMBERSHIP_ROLE_NAMES = new Set([
  "institution admin",
  "business owner",
  "business admin",
  "business & professional admin",
  "professional provider",
  "school owner",
  "college owner",
  "university owner",
  "library owner",
  "pg owner",
]);

function isOwnerRoleUser(user: any): boolean {
  if (!user) return false;
  if (user.has_business_profile || user.has_professional_profile) return true;
  if (Array.isArray(user.role_codes)) {
    return user.role_codes.some((r: string) =>
      OWNER_MEMBERSHIP_ROLE_CODES.has(String(r || "").toLowerCase().trim())
    );
  }
  return false;
}

/**
 * Helper to determine if a logged-in user is the owner or manager of a given business or professional profile.
 */
export function isUserStoreOwner(
  user: any | null | undefined,
  profile: {
    user_id?: number | string | null;
    institution_profile_id?: number | string | null;
    institution_id?: number | string | null;
    id?: number | string | null;
    owner_id?: number | string | null;
  } | null | undefined
): boolean {
  if (!user || !profile) return false;

  const currentUserId = user.id ? Number(user.id) : null;
  const userInstId = user.institution_id ? Number(user.institution_id) : null;

  // 1. Direct profile user_id check
  if (currentUserId && profile.user_id && Number(profile.user_id) === currentUserId) {
    return true;
  }

  // 2. Direct owner_id check
  if (currentUserId && profile.owner_id && Number(profile.owner_id) === currentUserId) {
    return true;
  }

  // 3. Institution ID check (only when the user actually holds an owner/admin role for that institution)
  const profileInstId = profile.institution_profile_id
    ? Number(profile.institution_profile_id)
    : profile.institution_id
      ? Number(profile.institution_id)
      : null;

  if (profileInstId) {
    if (userInstId && userInstId === profileInstId && isOwnerRoleUser(user)) {
      return true;
    }
    if (
      Array.isArray(user.memberships) &&
      user.memberships.some((m: any) => {
        if (Number(m.institution_id) !== profileInstId) return false;
        const code = String(m.role_code || "").toLowerCase().trim();
        const name = String(m.role_name || "").toLowerCase().trim();
        return OWNER_MEMBERSHIP_ROLE_CODES.has(code) || OWNER_MEMBERSHIP_ROLE_NAMES.has(name);
      })
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Check if the user is the buyer of a given order.
 */
export function isOrderBuyer(
  user: any | null | undefined,
  order: {
    created_by?: number | string | null;
    customer_email?: string | null;
    customer_phone?: string | null;
  } | null | undefined
): boolean {
  if (!user || !order) return false;
  const currentUserId = user.id ? Number(user.id) : null;
  if (currentUserId && order.created_by && Number(order.created_by) === currentUserId) {
    return true;
  }
  if (user.email && order.customer_email && user.email.toLowerCase() === order.customer_email.toLowerCase()) {
    return true;
  }
  if (user.phone && order.customer_phone && user.phone === order.customer_phone) {
    return true;
  }
  return false;
}

/**
 * Check if the user is the seller / provider / merchant of a given order.
 */
export function isOrderSeller(
  user: any | null | undefined,
  order: {
    seller_user_id?: number | string | null;
    business_id?: number | string | null;
    professional_id?: number | string | null;
    institution_id?: number | string | null;
  } | null | undefined
): boolean {
  if (!user || !order) return false;
  const currentUserId = user.id ? Number(user.id) : null;
  if (currentUserId && order.seller_user_id && Number(order.seller_user_id) === currentUserId) {
    return true;
  }
  // Check if user is platform admin
  if (
    user.role === "platform_admin" ||
    (Array.isArray(user.role_codes) && user.role_codes.includes("platform_admin"))
  ) {
    return true;
  }
  // Check via store ownership
  return isUserStoreOwner(user, {
    id: order.business_id,
    institution_id: order.institution_id,
    institution_profile_id: order.institution_id,
    user_id: order.seller_user_id,
    owner_id: order.seller_user_id,
  });
}

/**
 * Buyer can cancel order ONLY within 5 minutes of order placement.
 */
export const BUYER_CANCEL_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

export function getOrderCancelRemainingSeconds(order: { created_at?: string | Date | null } | null | undefined): number {
  if (!order?.created_at) return 0;
  const createdTime = new Date(order.created_at).getTime();
  if (isNaN(createdTime)) return 0;
  const diffMs = Date.now() - createdTime;
  const remainingMs = BUYER_CANCEL_WINDOW_MS - diffMs;
  return Math.max(0, Math.floor(remainingMs / 1000));
}

export function canBuyerCancelOrder(
  user: any | null | undefined,
  order: {
    created_by?: number | string | null;
    customer_email?: string | null;
    customer_phone?: string | null;
    created_at?: string | Date | null;
    fulfillment_status?: string | null;
  } | null | undefined
): boolean {
  if (!user || !order) return false;
  if (!isOrderBuyer(user, order)) return false;

  const status = (order.fulfillment_status || "").toLowerCase().trim();
  // Order cancel option appears ONLY before order accept (i.e. status is "received" or "pending")
  return status === "received" || status === "pending" || status === "";
}
