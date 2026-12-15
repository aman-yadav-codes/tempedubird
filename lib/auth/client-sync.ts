import { db } from "@/lib/db/db";

/** Get or create the system `client` role ID. */
export async function ensureClientRoleId(): Promise<number | null> {
  let roleRes = await db.query<{ id: number }>(
    `SELECT id FROM roles WHERE code = 'client' AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1`
  );
  if (roleRes.rows.length === 0) {
    await db.query(
      `INSERT INTO roles (name, code, scope_id, is_system)
       VALUES ('Client', 'client', 1, TRUE)
       ON CONFLICT (code) DO NOTHING`
    );
    roleRes = await db.query<{ id: number }>(
      `SELECT id FROM roles WHERE code = 'client' LIMIT 1`
    );
  }
  return roleRes.rows[0]?.id ? Number(roleRes.rows[0].id) : null;
}

/** Ensure user holds the `client` role and an active `institution_memberships` row. */
export async function ensureClientRoleAndMembership(
  userId: number,
  institutionId?: number | null
): Promise<number | null> {
  const clientRoleId = await ensureClientRoleId();
  if (!clientRoleId) return null;

  await db
    .query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [userId, clientRoleId]
    )
    .catch(() => {});

  if (institutionId && Number.isInteger(Number(institutionId)) && Number(institutionId) > 0) {
    // Only create/update client membership if the user doesn't already hold a staff/admin role in that institution
    await db
      .query(
        `INSERT INTO institution_memberships (institution_id, user_id, role_id, is_active, is_deleted, status, is_current)
         VALUES ($1, $2, $3, TRUE, FALSE, 'ACTIVE', TRUE)
         ON CONFLICT (institution_id, user_id)
         DO UPDATE SET
           role_id = CASE
             WHEN institution_memberships.is_deleted = TRUE OR institution_memberships.is_active = FALSE
               THEN EXCLUDED.role_id
             WHEN EXISTS (
               SELECT 1 FROM roles r
               WHERE r.id = institution_memberships.role_id
                 AND lower(r.code) IN ('customer', 'guest', 'client')
             )
               THEN EXCLUDED.role_id
             ELSE institution_memberships.role_id
           END,
           is_active = TRUE,
           is_deleted = FALSE,
           status = 'ACTIVE',
           is_current = TRUE,
           deleted_at = NULL,
           updated_at = NOW()`,
        [Number(institutionId), userId, clientRoleId]
      )
      .catch(() => {});
  }

  return clientRoleId;
}

function normalizePhoneDigits(phone?: string | null): string {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 6 ? digits : "";
}

/** Sync any active `clients` record matching the logging-in user's id/email/phone. */
export async function syncActiveClientForUser(
  userId: number,
  email?: string | null,
  phone?: string | null
): Promise<void> {
  const cleanEmail = email ? String(email).trim().toLowerCase() : "";
  const phoneDigits = normalizePhoneDigits(phone);

  const clientRes = await db.query<{
    id: number;
    user_id: number | null;
    institution_id: number | null;
    email: string | null;
  }>(
    `SELECT id, user_id, institution_id, email
     FROM clients
     WHERE (
       user_id = $1
       OR ($2 <> '' AND email IS NOT NULL AND lower(trim(email)) = $2)
       OR ($3 <> '' AND phone IS NOT NULL AND REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g') = $3)
     )
     AND (status IS NULL OR lower(status) = 'active')`,
    [userId, cleanEmail, phoneDigits]
  );

  for (const client of clientRes.rows) {
    const emailMatchesUser =
      Boolean(cleanEmail) &&
      Boolean(client.email) &&
      String(client.email).trim().toLowerCase() === cleanEmail;

    if (!client.user_id || (emailMatchesUser && Number(client.user_id) !== userId)) {
      await db
        .query(`UPDATE clients SET user_id = $1, updated_at = NOW() WHERE id = $2`, [userId, client.id])
        .catch(() => {});
    }

    await ensureClientRoleAndMembership(userId, client.institution_id);
  }
}

/** When a client record is created/updated in CRM, link matching user account & ensure `client` role/membership. */
export async function syncClientRecordUser(client: {
  id: number;
  user_id?: number | null;
  institution_id?: number | null;
  email?: string | null;
  phone?: string | null;
}): Promise<number | null> {
  const cleanEmail = client.email ? String(client.email).trim().toLowerCase() : "";
  const phoneDigits = normalizePhoneDigits(client.phone);

  let resolvedUserId: number | null = null;

  // Prefer active user matching the client's exact email to avoid split typo accounts
  if (cleanEmail) {
    const byEmail = await db.query<{ id: number }>(
      `SELECT id FROM users
       WHERE lower(trim(email)) = $1 AND COALESCE(is_deleted, FALSE) = FALSE
       ORDER BY id ASC LIMIT 1`,
      [cleanEmail]
    );
    if (byEmail.rows[0]?.id) {
      resolvedUserId = Number(byEmail.rows[0].id);
    }
  }

  if (!resolvedUserId && client.user_id) {
    const byId = await db.query<{ id: number }>(
      `SELECT id FROM users WHERE id = $1 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1`,
      [client.user_id]
    );
    if (byId.rows[0]?.id) {
      resolvedUserId = Number(byId.rows[0].id);
    }
  }

  if (!resolvedUserId && phoneDigits) {
    const byPhone = await db.query<{ id: number }>(
      `SELECT id FROM users
       WHERE REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g') = $1
         AND COALESCE(is_deleted, FALSE) = FALSE
       ORDER BY id ASC LIMIT 1`,
      [phoneDigits]
    );
    if (byPhone.rows[0]?.id) {
      resolvedUserId = Number(byPhone.rows[0].id);
    }
  }

  if (!resolvedUserId) return null;

  if (Number(client.user_id) !== resolvedUserId) {
    await db
      .query(`UPDATE clients SET user_id = $1, updated_at = NOW() WHERE id = $2`, [resolvedUserId, client.id])
      .catch(() => {});
  }

  await ensureClientRoleAndMembership(resolvedUserId, client.institution_id);
  return resolvedUserId;
}
