import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/auth";
import { hasPermission, isPlatformAdminUser, isInstitutionAdminUser } from "@/lib/auth/permissions";
import { db } from "@/lib/db/db";
import { ensureFeatureSchema } from "@/lib/db/ensure-feature-schema";
import {
  resolveScopedCompanyBusinessContext,
  userOwnsOrBelongsToCompanyBusiness,
} from "@/lib/auth/company-business-scope";

async function ensureBranchColumns() {
  await db.query(`
    ALTER TABLE platform_branches ADD COLUMN IF NOT EXISTS state VARCHAR(100);
    ALTER TABLE platform_branches ADD COLUMN IF NOT EXISTS pincode VARCHAR(20);
    ALTER TABLE platform_branches ADD COLUMN IF NOT EXISTS country_code VARCHAR(10) DEFAULT 'IN';
    ALTER TABLE platform_branches ADD COLUMN IF NOT EXISTS locality VARCHAR(255);
    ALTER TABLE platform_branches ADD COLUMN IF NOT EXISTS latitude VARCHAR(50);
    ALTER TABLE platform_branches ADD COLUMN IF NOT EXISTS longitude VARCHAR(50);
    ALTER TABLE platform_branches ADD COLUMN IF NOT EXISTS branch_type VARCHAR(50) DEFAULT 'Branch Office';
    ALTER TABLE platform_branches ADD COLUMN IF NOT EXISTS is_headquarters BOOLEAN DEFAULT FALSE;
    ALTER TABLE platform_branches ADD COLUMN IF NOT EXISTS business_id INTEGER;
    ALTER TABLE platform_branches ADD COLUMN IF NOT EXISTS institution_id INTEGER;
    CREATE INDEX IF NOT EXISTS idx_platform_branches_business_id ON platform_branches(business_id);
  `);
}

async function canModifyCompanyBranches(
  user: any,
  instId: number | null,
  bpId: number | null,
  bizId: number | null
): Promise<boolean> {
  if (!user) return false;
  if (
    isPlatformAdminUser(user) ||
    isInstitutionAdminUser(user) ||
    hasPermission(user, "company") ||
    hasPermission(user, "admin")
  ) {
    return true;
  }
  const candidate = instId ?? bpId ?? bizId;
  if (user.id && candidate) {
    return userOwnsOrBelongsToCompanyBusiness(Number(user.id), candidate);
  }
  return false;
}

async function syncHeadquartersToCompanyInfo(
  instId: number | null,
  bpId: number | null,
  bizId: number | null
) {
  try {
    const scopeId = instId ?? bpId ?? bizId;
    const hqRes = scopeId
      ? await db.query(
          `SELECT branch_name, city, state, locality, pincode, address, phone, email
           FROM platform_branches
           WHERE status = 'active'
             AND (
               ($1::integer IS NOT NULL AND (institution_id = $1 OR business_id = $1))
               OR ($2::integer IS NOT NULL AND business_id = $2)
               OR ($3::integer IS NOT NULL AND (business_id = $3 OR institution_id = $3))
             )
           ORDER BY is_headquarters DESC, id ASC
           LIMIT 1`,
          [instId, bpId, bizId]
        )
      : await db.query(
          `SELECT branch_name, city, state, locality, pincode, address, phone, email
           FROM platform_branches
           WHERE business_id IS NULL AND institution_id IS NULL AND status = 'active'
           ORDER BY is_headquarters DESC, id ASC
           LIMIT 1`
        );

    const hq = hqRes.rows[0];
    if (!hq) return;

    if (scopeId) {
      await db.query(
        `UPDATE platform_company_info
         SET headquarters_address = COALESCE(NULLIF(TRIM($1), ''), headquarters_address),
             city = COALESCE(NULLIF(TRIM($2), ''), city),
             state = COALESCE(NULLIF(TRIM($3), ''), state),
             pincode = COALESCE(NULLIF(TRIM($4), ''), pincode),
             phone = COALESCE(NULLIF(TRIM($5), ''), phone),
             support_email = COALESCE(NULLIF(TRIM($6), ''), support_email),
             updated_at = timezone('Asia/Kolkata', NOW())
         WHERE ($7::integer IS NOT NULL AND (institution_id = $7 OR business_id = $7))
            OR ($8::integer IS NOT NULL AND business_id = $8)
            OR ($9::integer IS NOT NULL AND (business_id = $9 OR institution_id = $9))`,
        [hq.address, hq.city, hq.state, hq.pincode, hq.phone, hq.email, instId, bpId, bizId]
      );
      await db.query(
        `UPDATE business_profiles
         SET address = COALESCE(NULLIF(TRIM($1), ''), address),
             locality = COALESCE(NULLIF(TRIM($2), ''), locality),
             city = COALESCE(NULLIF(TRIM($3), ''), city),
             state = COALESCE(NULLIF(TRIM($4), ''), state),
             postal_code = COALESCE(NULLIF(TRIM($5), ''), postal_code),
             phone = COALESCE(NULLIF(TRIM($6), ''), phone),
             email = COALESCE(NULLIF(TRIM($7), ''), email),
             updated_at = NOW()
         WHERE ($8::integer IS NOT NULL AND institution_profile_id = $8)
            OR ($9::integer IS NOT NULL AND id = $9)`,
        [hq.address, hq.locality, hq.city, hq.state, hq.pincode, hq.phone, hq.email, instId, bpId]
      );
    } else {
      await db.query(
        `UPDATE platform_company_info
         SET headquarters_address = COALESCE(NULLIF(TRIM($1), ''), headquarters_address),
             city = COALESCE(NULLIF(TRIM($2), ''), city),
             state = COALESCE(NULLIF(TRIM($3), ''), state),
             pincode = COALESCE(NULLIF(TRIM($4), ''), pincode),
             phone = COALESCE(NULLIF(TRIM($5), ''), phone),
             support_email = COALESCE(NULLIF(TRIM($6), ''), support_email),
             updated_at = timezone('Asia/Kolkata', NOW())
         WHERE business_id IS NULL`,
        [hq.address, hq.city, hq.state, hq.pincode, hq.phone, hq.email]
      );
    }
  } catch (err) {
    console.warn("[Branches] Failed to sync HQ contact to company info:", err);
  }
}

async function syncBusinessBranches(
  instId: number | null,
  bpId: number | null,
  bizId: number | null
) {
  try {
    const branchesRes = await db.query(
      `SELECT id, branch_name as name, city, state, locality, pincode as postal_code, COALESCE(NULLIF(TRIM(country_code), ''), 'IN') as country_code, address, latitude, longitude, map_url, phone, email, manager_name, branch_type, is_headquarters as is_main
       FROM platform_branches
       WHERE status = 'active'
         AND (
           ($1::integer IS NOT NULL AND (institution_id = $1 OR business_id = $1))
           OR ($2::integer IS NOT NULL AND business_id = $2)
           OR ($3::integer IS NOT NULL AND (business_id = $3 OR institution_id = $3))
         )
       ORDER BY is_headquarters DESC, id ASC`,
      [instId, bpId, bizId]
    );
    await db.query(
      `UPDATE business_profiles
       SET branches = $1, updated_at = NOW()
       WHERE ($2::integer IS NOT NULL AND institution_profile_id = $2)
          OR ($3::integer IS NOT NULL AND id = $3)`,
      [JSON.stringify(branchesRes.rows), instId, bpId]
    );

    const targetInstId = instId ?? (bpId
      ? (await db.query(`SELECT institution_profile_id FROM business_profiles WHERE id = $1 LIMIT 1`, [bpId])).rows[0]?.institution_profile_id
      : null);
    if (targetInstId) {
      for (const b of branchesRes.rows) {
        const phonesJson = b.phone ? JSON.stringify([{ id: "1", title: "Phone", phone: b.phone, type: "phone" }]) : JSON.stringify([]);
        const emailsJson = b.email ? JSON.stringify([{ id: "1", title: "Email", email: b.email }]) : JSON.stringify([]);
        const exists = await db.query(
          `SELECT id FROM institution_branches WHERE institution_id = $1 AND (LOWER(TRIM(branch_name)) = LOWER(TRIM($2)) OR (is_primary = TRUE AND $3 = TRUE)) LIMIT 1`,
          [targetInstId, b.name, Boolean(b.is_main)]
        );
        if (exists.rows.length > 0) {
          await db.query(
            `UPDATE institution_branches
             SET branch_name = $1, address = $2, city = $3, state = $4, pincode = $5, phones = $6::jsonb, emails = $7::jsonb, is_primary = $8, is_active = TRUE, updated_at = NOW()
             WHERE id = $9`,
            [b.name, b.address, b.city, b.state, b.postal_code, phonesJson, emailsJson, Boolean(b.is_main), exists.rows[0].id]
          );
        } else {
          await db.query(
            `INSERT INTO institution_branches (institution_id, branch_name, address, city, state, pincode, phones, emails, is_primary, is_active, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, TRUE, NOW(), NOW())`,
            [targetInstId, b.name, b.address, b.city, b.state, b.postal_code, phonesJson, emailsJson, Boolean(b.is_main)]
          );
        }
      }
    }
  } catch (err) {
    console.warn("Failed to sync business branches:", err);
  }
}

export async function GET(req: Request) {
  try {
    await ensureFeatureSchema();
    await ensureBranchColumns();

    const user = await getAuthenticatedUser(req).catch(() => null);
    const {
      businessId: activeBizId,
      institutionId: scopedInstId,
      businessProfileId: scopedBpId,
      isWorkspaceRequest,
    } = await resolveScopedCompanyBusinessContext(req, user);

    let res;
    if (activeBizId || scopedInstId || scopedBpId) {
      res = await db.query(
        `SELECT * FROM platform_branches
         WHERE ($1::integer IS NOT NULL AND (institution_id = $1 OR business_id = $1))
            OR ($2::integer IS NOT NULL AND business_id = $2)
            OR ($3::integer IS NOT NULL AND (business_id = $3 OR institution_id = $3))
         ORDER BY is_headquarters DESC, id ASC`,
        [scopedInstId, scopedBpId, activeBizId]
      );
      if (res.rows.length === 0 && (scopedInstId || activeBizId)) {
        const lookupInstId = scopedInstId || activeBizId;
        const ibRes = await db.query(
          `SELECT * FROM institution_branches WHERE institution_id = $1 ORDER BY is_primary DESC, id ASC`,
          [lookupInstId]
        );
        if (ibRes.rows.length > 0) {
          for (const ib of ibRes.rows) {
            const pPhone = ib.phones?.[0]?.phone || "";
            const pEmail = ib.emails?.[0]?.email || "";
            await db.query(
              `INSERT INTO platform_branches (
                branch_name, city, state, pincode, address, phone, email, is_headquarters, status, business_id, institution_id, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9, $10, NOW())`,
              [
                ib.branch_name || "Main Branch",
                ib.city || "",
                ib.state || "",
                ib.pincode || "",
                ib.address || "",
                pPhone,
                pEmail,
                Boolean(ib.is_primary),
                scopedBpId || lookupInstId,
                lookupInstId,
              ]
            );
          }
          res = await db.query(
            `SELECT * FROM platform_branches
             WHERE ($1::integer IS NOT NULL AND (institution_id = $1 OR business_id = $1))
                OR ($2::integer IS NOT NULL AND business_id = $2)
                OR ($3::integer IS NOT NULL AND (business_id = $3 OR institution_id = $3))
             ORDER BY is_headquarters DESC, id ASC`,
            [scopedInstId, scopedBpId, activeBizId]
          );
        }
      }
    } else {
      if (isWorkspaceRequest) {
        return NextResponse.json({ branches: [] });
      }
      res = await db.query(
        `SELECT * FROM platform_branches WHERE business_id IS NULL ORDER BY is_headquarters DESC, id ASC`
      );
    }

    return NextResponse.json({ branches: res.rows });
  } catch (error: any) {
    console.error("[Branches GET] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch branches" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await ensureFeatureSchema();
    await ensureBranchColumns();
    const user = await getAuthenticatedUser(req);
    const body = await req.json();
    const {
      businessId: activeBizId,
      institutionId: scopedInstId,
      businessProfileId: scopedBpId,
    } = await resolveScopedCompanyBusinessContext(req, user, body);

    if (!(await canModifyCompanyBranches(user, scopedInstId, scopedBpId, activeBizId))) {
      return NextResponse.json({ error: "Unauthorized. Admin access required." }, { status: 403 });
    }

    const {
      branch_name,
      city,
      state,
      pincode,
      country_code = "IN",
      locality,
      latitude,
      longitude,
      address,
      phone,
      email,
      map_url,
      manager_name,
      branch_type = "Branch Office",
      is_headquarters = false,
      status = "active",
    } = body;

    if (!branch_name || !city || !address) {
      return NextResponse.json({ error: "Branch name, city, and address are required" }, { status: 400 });
    }

    const instId = scopedInstId ?? activeBizId;
    const targetBizId = scopedBpId ?? instId;

    if (is_headquarters) {
      if (targetBizId || instId) {
        await db.query(
          `UPDATE platform_branches SET is_headquarters = FALSE
           WHERE is_headquarters = TRUE
             AND (
               ($1::integer IS NOT NULL AND (institution_id = $1 OR business_id = $1))
               OR ($2::integer IS NOT NULL AND business_id = $2)
             )`,
          [instId, scopedBpId]
        );
      } else {
        await db.query(`UPDATE platform_branches SET is_headquarters = FALSE WHERE is_headquarters = TRUE AND business_id IS NULL`);
      }
    }

    const res = await db.query(
      `INSERT INTO platform_branches (
        branch_name, city, state, pincode, country_code, locality, latitude, longitude, address, phone, email, map_url, manager_name, branch_type, is_headquarters, status, business_id, institution_id, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, NOW())
      RETURNING *`,
      [
        branch_name,
        city,
        state || null,
        pincode || null,
        (country_code || "IN").toUpperCase(),
        locality || null,
        latitude ? String(latitude) : null,
        longitude ? String(longitude) : null,
        address,
        phone || null,
        email || null,
        map_url || null,
        manager_name || null,
        branch_type || "Branch Office",
        Boolean(is_headquarters),
        status,
        targetBizId,
        instId,
      ]
    );

    if (instId || targetBizId) {
      await syncBusinessBranches(instId, scopedBpId, targetBizId);
    }
    await syncHeadquartersToCompanyInfo(instId, scopedBpId, targetBizId);

    return NextResponse.json({ branch: res.rows[0], message: "Branch added successfully" });
  } catch (error: any) {
    console.error("[Branches POST] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to create branch" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    await ensureFeatureSchema();
    await ensureBranchColumns();
    const user = await getAuthenticatedUser(req);
    const body = await req.json();
    const {
      businessId: activeBizId,
      institutionId: scopedInstId,
      businessProfileId: scopedBpId,
    } = await resolveScopedCompanyBusinessContext(req, user, body);

    if (!(await canModifyCompanyBranches(user, scopedInstId, scopedBpId, activeBizId))) {
      return NextResponse.json({ error: "Unauthorized. Admin access required." }, { status: 403 });
    }

    const {
      id,
      branch_name,
      city,
      state,
      pincode,
      country_code,
      locality,
      latitude,
      longitude,
      address,
      phone,
      email,
      map_url,
      manager_name,
      branch_type,
      is_headquarters,
      status,
    } = body;

    if (!id) {
      return NextResponse.json({ error: "Branch ID is required" }, { status: 400 });
    }

    const isPlatformAdmin = isPlatformAdminUser(user);
    if (!isPlatformAdmin) {
      const ownedBranch = await db.query(
        `SELECT id FROM platform_branches
         WHERE id = $1
           AND (
             ($2::integer IS NOT NULL AND (institution_id = $2 OR business_id = $2))
             OR ($3::integer IS NOT NULL AND business_id = $3)
             OR ($4::integer IS NOT NULL AND (business_id = $4 OR institution_id = $4))
           )
         LIMIT 1`,
        [id, scopedInstId, scopedBpId, activeBizId]
      );
      if (ownedBranch.rows.length === 0) {
        return NextResponse.json({ error: "Branch not found for active business" }, { status: 404 });
      }
    }

    if (is_headquarters) {
      if (activeBizId || scopedInstId || scopedBpId) {
        await db.query(
          `UPDATE platform_branches SET is_headquarters = FALSE
           WHERE id <> $1
             AND (
               ($2::integer IS NOT NULL AND (institution_id = $2 OR business_id = $2))
               OR ($3::integer IS NOT NULL AND business_id = $3)
               OR ($4::integer IS NOT NULL AND (business_id = $4 OR institution_id = $4))
             )`,
          [id, scopedInstId, scopedBpId, activeBizId]
        );
      } else {
        await db.query(`UPDATE platform_branches SET is_headquarters = FALSE WHERE id <> $1 AND business_id IS NULL`, [id]);
      }
    }

    const res = await db.query(
      `UPDATE platform_branches 
       SET branch_name = COALESCE($1, branch_name),
           city = COALESCE($2, city),
           state = COALESCE($3, state),
           pincode = COALESCE($4, pincode),
           country_code = COALESCE($5, country_code),
           locality = COALESCE($6, locality),
           latitude = COALESCE($7, latitude),
           longitude = COALESCE($8, longitude),
           address = COALESCE($9, address),
           phone = COALESCE($10, phone),
           email = COALESCE($11, email),
           map_url = COALESCE($12, map_url),
           manager_name = COALESCE($13, manager_name),
           branch_type = COALESCE($14, branch_type),
           is_headquarters = COALESCE($15, is_headquarters),
           status = COALESCE($16, status),
           updated_at = NOW()
       WHERE id = $17
       RETURNING *`,
      [
        branch_name,
        city,
        state,
        pincode,
        country_code ? String(country_code).toUpperCase() : null,
        locality || null,
        latitude ? String(latitude) : null,
        longitude ? String(longitude) : null,
        address,
        phone,
        email,
        map_url,
        manager_name,
        branch_type,
        is_headquarters !== undefined ? Boolean(is_headquarters) : null,
        status,
        id,
      ]
    );

    if (!res.rows.length) {
      return NextResponse.json({ error: "Branch not found" }, { status: 404 });
    }

    if (activeBizId || scopedInstId || scopedBpId) {
      await syncBusinessBranches(scopedInstId, scopedBpId, activeBizId);
    }
    await syncHeadquartersToCompanyInfo(scopedInstId, scopedBpId, activeBizId);

    return NextResponse.json({ branch: res.rows[0], message: "Branch updated successfully" });
  } catch (error: any) {
    console.error("[Branches PUT] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to update branch" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    await ensureFeatureSchema();
    const user = await getAuthenticatedUser(req);
    const {
      businessId: activeBizId,
      institutionId: scopedInstId,
      businessProfileId: scopedBpId,
    } = await resolveScopedCompanyBusinessContext(req, user);

    if (!(await canModifyCompanyBranches(user, scopedInstId, scopedBpId, activeBizId))) {
      return NextResponse.json({ error: "Unauthorized. Admin access required." }, { status: 403 });
    }

    const url = new URL(req.url);
    const id = url.searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Branch ID is required" }, { status: 400 });
    }

    if (isPlatformAdminUser(user)) {
      await db.query(`DELETE FROM platform_branches WHERE id = $1`, [id]);
    } else {
      const delRes = await db.query(
        `DELETE FROM platform_branches
         WHERE id = $1
           AND (
             ($2::integer IS NOT NULL AND (institution_id = $2 OR business_id = $2))
             OR ($3::integer IS NOT NULL AND business_id = $3)
             OR ($4::integer IS NOT NULL AND (business_id = $4 OR institution_id = $4))
           )
         RETURNING id`,
        [id, scopedInstId, scopedBpId, activeBizId]
      );
      if (delRes.rows.length === 0) {
        return NextResponse.json({ error: "Branch not found for active business" }, { status: 404 });
      }
    }

    if (activeBizId || scopedInstId || scopedBpId) {
      await syncBusinessBranches(scopedInstId, scopedBpId, activeBizId);
    }
    await syncHeadquartersToCompanyInfo(scopedInstId, scopedBpId, activeBizId);

    return NextResponse.json({ message: "Branch deleted successfully" });
  } catch (error: any) {
    console.error("[Branches DELETE] Error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete branch" }, { status: 500 });
  }
}
