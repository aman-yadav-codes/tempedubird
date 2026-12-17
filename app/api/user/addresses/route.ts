import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { db } from "@/lib/db/db";

export const dynamic = "force-dynamic";

let savedAddressesSchemaReady: Promise<void> | null = null;

async function ensureSavedAddressesTable() {
  if (!savedAddressesSchemaReady) {
    savedAddressesSchemaReady = db
      .query(`
        CREATE TABLE IF NOT EXISTS user_saved_addresses (
          id BIGSERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          label VARCHAR(80) NOT NULL DEFAULT 'Home',
          address_line TEXT NOT NULL,
          city VARCHAR(120),
          postal_code VARCHAR(30),
          is_default BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_user_saved_addresses_user
          ON user_saved_addresses(user_id, created_at DESC);
      `)
      .then(() => undefined)
      .catch((err) => {
        savedAddressesSchemaReady = null;
        throw err;
      });
  }
  return savedAddressesSchemaReady;
}

export async function GET(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureSavedAddressesTable();

    const savedRes = await db.query(
      `SELECT id, label, address_line, city, postal_code, is_default, created_at
       FROM user_saved_addresses
       WHERE user_id = $1
       ORDER BY is_default DESC, id DESC`,
      [user.id]
    );

    const rows = savedRes.rows;

    // Also include profile address if user has none saved yet
    if (rows.length === 0) {
      const profRes = await db.query(
        `SELECT address FROM user_profiles WHERE user_id = $1 LIMIT 1`,
        [user.id]
      );
      const profAddr = String(profRes.rows[0]?.address || "").trim();
      if (profAddr) {
        const inserted = await db.query(
          `INSERT INTO user_saved_addresses (user_id, label, address_line, is_default)
           VALUES ($1, 'Profile', $2, TRUE)
           RETURNING id, label, address_line, city, postal_code, is_default, created_at`,
          [user.id, profAddr]
        );
        if (inserted.rows[0]) {
          rows.push(inserted.rows[0]);
        }
      }
    }

    return NextResponse.json({ success: true, addresses: rows });
  } catch (err: any) {
    console.error("GET /api/user/addresses error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to load saved addresses" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureSavedAddressesTable();

    const body = await req.json();
    const addressLine = String(body.address || body.address_line || "").trim();
    const label = String(body.label || "Home").trim().slice(0, 80) || "Home";
    const city = body.city ? String(body.city).trim().slice(0, 120) : null;
    const postalCode = body.postalCode || body.postal_code
      ? String(body.postalCode || body.postal_code).trim().slice(0, 30)
      : null;

    if (!addressLine || addressLine.length < 4) {
      return NextResponse.json(
        { error: "Please enter a valid address to save." },
        { status: 400 }
      );
    }

    const existing = await db.query(
      `SELECT id, label, address_line, city, postal_code, is_default, created_at
       FROM user_saved_addresses
       WHERE user_id = $1 AND LOWER(TRIM(address_line)) = LOWER($2)
       LIMIT 1`,
      [user.id, addressLine]
    );

    if (existing.rows.length > 0) {
      const updated = await db.query(
        `UPDATE user_saved_addresses
         SET label = $1, city = COALESCE($2, city), postal_code = COALESCE($3, postal_code)
         WHERE id = $4 AND user_id = $5
         RETURNING id, label, address_line, city, postal_code, is_default, created_at`,
        [label, city, postalCode, existing.rows[0].id, user.id]
      );
      return NextResponse.json({ success: true, address: updated.rows[0] });
    }

    const countRes = await db.query(
      `SELECT COUNT(*)::int AS cnt FROM user_saved_addresses WHERE user_id = $1`,
      [user.id]
    );
    const isDefault = Number(countRes.rows[0]?.cnt || 0) === 0;

    const insertRes = await db.query(
      `INSERT INTO user_saved_addresses (user_id, label, address_line, city, postal_code, is_default)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, label, address_line, city, postal_code, is_default, created_at`,
      [user.id, label, addressLine, city, postalCode, isDefault]
    );

    return NextResponse.json({ success: true, address: insertRes.rows[0] });
  } catch (err: any) {
    console.error("POST /api/user/addresses error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to save address" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureSavedAddressesTable();
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!id || Number.isNaN(id)) {
      return NextResponse.json({ error: "Address ID is required" }, { status: 400 });
    }

    await db.query(
      `DELETE FROM user_saved_addresses WHERE id = $1 AND user_id = $2`,
      [id, user.id]
    );
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/user/addresses error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to delete address" },
      { status: 500 }
    );
  }
}
