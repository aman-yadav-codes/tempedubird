import fs from "node:fs";
import path from "node:path";

const BUILT_DIR =
  "C:\\Users\\hp\\.gemini\\antigravity\\brain\\dc2b5fa0-f12d-49bd-95a7-488841005657\\scratch\\geo_built";

async function loadEnvIfNeeded() {
  if (!process.env.DATABASE_URL && fs.existsSync("d:\\CRM\\.env.local")) {
    process.loadEnvFile("d:\\CRM\\.env.local");
  }
}

function readJson<T>(filename: string): T {
  const full = path.join(BUILT_DIR, filename);
  return JSON.parse(fs.readFileSync(full, "utf-8")) as T;
}

async function main() {
  await loadEnvIfNeeded();
  const { db } = await import("../lib/db/db");
  const { ensureLocationHierarchySchema, toLocationSlug } = await import("../lib/db/ensure-location-hierarchy");
  await ensureLocationHierarchySchema();

  console.log("1. Loading existing locations to preserve all IDs and SEO flags...");
  const existingRes = await db.query<{
    id: number;
    name: string;
    slug: string;
    type: string;
    parent_id: number | null;
    country_code: string | null;
    country: string | null;
  }>(`SELECT id, name, slug, type, parent_id, country_code, country FROM locations WHERE is_deleted = FALSE ORDER BY id ASC`);

  const nodeByParentSlug = new Map<string, number>();
  const nodeByParentName = new Map<string, number>();

  const registerNode = (parentId: number | null, slug: string, name: string, id: number) => {
    nodeByParentSlug.set(`${parentId ?? 0}::${slug.toLowerCase()}`, id);
    nodeByParentName.set(`${parentId ?? 0}::${name.trim().toLowerCase()}`, id);
  };

  for (const r of existingRes.rows) {
    registerNode(r.parent_id, r.slug || toLocationSlug(r.name), r.name, Number(r.id));
  }

  let indiaId = nodeByParentSlug.get("0::india") ?? null;
  if (!indiaId) {
    const ins = await db.query<{ id: number }>(
      `INSERT INTO locations (name, slug, type, parent_id, country_code, country, is_active, is_seo_active, source_name)
       VALUES ('India', 'india', 'country', NULL, 'IN', 'India', TRUE, TRUE, 'Official Dataset') RETURNING id`
    );
    indiaId = ins.rows[0].id;
    registerNode(null, "india", "India", indiaId);
  }

  let usaId = nodeByParentSlug.get("0::usa") ?? null;
  if (!usaId) {
    const ins = await db.query<{ id: number }>(
      `INSERT INTO locations (name, slug, type, parent_id, country_code, country, is_active, is_seo_active, source_name)
       VALUES ('USA', 'usa', 'country', NULL, 'US', 'USA', TRUE, TRUE, 'Official Dataset') RETURNING id`
    );
    usaId = ins.rows[0].id;
    registerNode(null, "usa", "USA", usaId);
  }

  console.log(`Root IDs -> India: ${indiaId}, USA: ${usaId} (preserved ${existingRes.rows.length} existing rows)`);

  // 2. Import States (51 USA + 36 India)
  const states = readJson<any[]>("states.json");
  const stateIdByKey = new Map<string, number>(); // cc::a1 -> id
  let stateInserted = 0;

  for (const s of states) {
    const parentId = s.country_code === "US" ? usaId : indiaId;
    const existingId =
      nodeByParentSlug.get(`${parentId}::${s.slug}`) ??
      nodeByParentName.get(`${parentId}::${s.name.toLowerCase()}`);

    if (existingId) {
      await db.query(
        `UPDATE locations SET country_code = $2, country = $3, geoname_id = COALESCE(geoname_id, $4),
           source_name = COALESCE(source_name, $5), source_code = COALESCE(source_code, $6)
         WHERE id = $1`,
        [existingId, s.country_code, s.country, s.geoname_id, s.source_name, s.source_code]
      );
      stateIdByKey.set(`${s.country_code}::${s.admin1_code}`, existingId);
    } else {
      const ins = await db.query<{ id: number }>(
        `INSERT INTO locations (
           name, slug, type, parent_id, country_code, country, state, geoname_id,
           source_name, source_code, is_active, is_seo_active,
           seo_title, seo_description, canonical_url
         ) VALUES ($1,$2,'state',$3,$4,$5,$6,$7,$8,$9,TRUE,TRUE,$10,$11,$12)
         ON CONFLICT (parent_id, slug) DO UPDATE SET country_code = EXCLUDED.country_code
         RETURNING id`,
        [
          s.name,
          s.slug,
          parentId,
          s.country_code,
          s.country,
          s.name,
          s.geoname_id,
          s.source_name,
          s.source_code,
          `Businesses & Services in ${s.name}, ${s.country} | 143Panda`,
          `Explore top verified local businesses, services, and listings across ${s.name}, ${s.country}.`,
          `/${s.country_code === "US" ? "usa" : "india"}/${s.slug}/`,
        ]
      );
      const id = ins.rows[0].id;
      registerNode(parentId, s.slug, s.name, id);
      stateIdByKey.set(`${s.country_code}::${s.admin1_code}`, id);
      stateInserted++;
    }
  }
  console.log(`States resolved: ${stateIdByKey.size} (newly inserted: ${stateInserted})`);

  // Helper batch inserter
  async function batchInsertLocations(rows: any[]) {
    const CHUNK = 2000;
    let total = 0;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const batch = rows.slice(i, i + CHUNK);
      const res = await db.query<{ id: number; parent_id: number; slug: string; name: string }>(
        `INSERT INTO locations (
           name, slug, type, parent_id, country_code, country, state, county, city, neighborhood, area,
           latitude, longitude, population, geoname_id, source_name, source_code,
           is_active, is_seo_active, seo_title, seo_description, canonical_url, location_scope
         )
         SELECT
           t.name, t.slug, t.type, t.parent_id, t.country_code, t.country, t.state, t.county, t.city,
           t.neighborhood, t.neighborhood, t.latitude, t.longitude, t.population, t.geoname_id,
           t.source_name, t.source_code, TRUE, TRUE, t.seo_title, t.seo_description, t.canonical_url, 'global'
         FROM UNNEST(
           $1::text[], $2::text[], $3::varchar[], $4::int[], $5::varchar[], $6::varchar[], $7::varchar[],
           $8::varchar[], $9::varchar[], $10::varchar[], $11::numeric[], $12::numeric[], $13::bigint[],
           $14::int[], $15::varchar[], $16::varchar[], $17::varchar[], $18::text[], $19::text[]
         ) AS t(
           name, slug, type, parent_id, country_code, country, state, county, city,
           neighborhood, latitude, longitude, population, geoname_id, source_name, source_code,
           seo_title, seo_description, canonical_url
         )
         ON CONFLICT (parent_id, slug) DO NOTHING
         RETURNING id, parent_id, slug, name`,
        [
          batch.map((r) => r.name),
          batch.map((r) => r.slug),
          batch.map((r) => r.type),
          batch.map((r) => r.parent_id),
          batch.map((r) => r.country_code),
          batch.map((r) => r.country),
          batch.map((r) => r.state),
          batch.map((r) => r.county),
          batch.map((r) => r.city),
          batch.map((r) => r.neighborhood),
          batch.map((r) => r.latitude),
          batch.map((r) => r.longitude),
          batch.map((r) => r.population ?? 0),
          batch.map((r) => r.geoname_id),
          batch.map((r) => r.source_name),
          batch.map((r) => r.source_code),
          batch.map((r) => r.seo_title),
          batch.map((r) => r.seo_description),
          batch.map((r) => r.canonical_url),
        ]
      );
      for (const inserted of res.rows) {
        registerNode(inserted.parent_id, inserted.slug, inserted.name, Number(inserted.id));
      }
      total += res.rowCount || 0;
    }
    return total;
  }

  // 3. Import Counties (US Counties + India Districts)
  const counties = readJson<any[]>("counties.json");
  const countyPayload: any[] = [];
  const countyIdByKey = new Map<string, number>(); // cc::a1::a2 -> id
  const countyIdByNorm = new Map<string, number>(); // cc::a1::normName -> id

  const normCo = (s: string) =>
    toLocationSlug(
      s
        .toLowerCase()
        .replace(/\b(county|parish|borough|census area|municipality|district)\b/g, "")
        .trim()
    );

  // Map India existing State-level cities (Varanasi=7, etc.) cleanly so districts with identical names reuse or link nicely
  for (const co of counties) {
    const stateId = stateIdByKey.get(`${co.country_code}::${co.admin1_code}`);
    if (!stateId) continue;

    // For India, check if an existing city already sits directly under state with same name/slug (e.g. Varanasi id=7)
    const existingStateChildId =
      nodeByParentSlug.get(`${stateId}::${co.slug}`) ??
      nodeByParentName.get(`${stateId}::${co.name.toLowerCase()}`);

    if (existingStateChildId) {
      countyIdByKey.set(`${co.country_code}::${co.admin1_code}::${co.admin2_code}`, existingStateChildId);
      countyIdByNorm.set(`${co.country_code}::${co.admin1_code}::${normCo(co.name)}`, existingStateChildId);
      continue;
    }

    const stSlug = toLocationSlug(co.state);
    const coPrefix = co.country_code === "US" ? "usa" : "india";
    countyPayload.push({
      name: co.name,
      slug: co.slug,
      type: "county",
      parent_id: stateId,
      country_code: co.country_code,
      country: co.country,
      state: co.state,
      county: co.name,
      city: null,
      neighborhood: null,
      latitude: null,
      longitude: null,
      population: 0,
      geoname_id: co.geoname_id ?? null,
      source_name: co.source_name,
      source_code: co.source_code,
      seo_title: `Best Listings in ${co.name}, ${co.state} | 143Panda`,
      seo_description: `Explore businesses, services, professionals, and directories in ${co.name}, ${co.state}, ${co.country}.`,
      canonical_url: `/${coPrefix}/${stSlug}/${co.slug}/`,
      _a1: co.admin1_code,
      _a2: co.admin2_code,
    });
  }

  const countiesInserted = await batchInsertLocations(countyPayload);
  // Refresh all state children ids into county maps
  const allCountiesRes = await db.query<{ id: number; parent_id: number; name: string; slug: string; source_code: string | null; country_code: string | null }>(
    `SELECT id, parent_id, name, slug, source_code, country_code FROM locations WHERE is_deleted = FALSE AND type IN ('county', 'city') AND parent_id = ANY($1::int[])`,
    [Array.from(stateIdByKey.values())]
  );
  for (const row of allCountiesRes.rows) {
    registerNode(row.parent_id, row.slug, row.name, Number(row.id));
    if (row.source_code && row.source_code.includes(".")) {
      const segs = row.source_code.split(".");
      if (segs.length === 3) {
        countyIdByKey.set(`${segs[0]}::${segs[1]}::${segs[2]}`, Number(row.id));
      }
    }
  }
  for (const co of counties) {
    const key = `${co.country_code}::${co.admin1_code}::${co.admin2_code}`;
    if (!countyIdByKey.has(key)) {
      const stateId = stateIdByKey.get(`${co.country_code}::${co.admin1_code}`);
      if (stateId) {
        const foundId =
          nodeByParentSlug.get(`${stateId}::${co.slug}`) ??
          nodeByParentName.get(`${stateId}::${co.name.toLowerCase()}`);
        if (foundId) {
          countyIdByKey.set(key, foundId);
          countyIdByNorm.set(`${co.country_code}::${co.admin1_code}::${normCo(co.name)}`, foundId);
        }
      }
    } else {
      countyIdByNorm.set(`${co.country_code}::${co.admin1_code}::${normCo(co.name)}`, countyIdByKey.get(key)!);
    }
  }
  console.log(`Counties/Districts inserted: ${countiesInserted}, mapped keys: ${countyIdByKey.size}`);

  // 4. Import Cities & Towns
  const cities = readJson<any[]>("cities_towns.json");
  const cityIdByLookup = new Map<string, number>(); // cc::a1::a2::slug -> id
  const cityIdByStateSlug = new Map<string, number>(); // cc::a1::slug -> id
  const cityPayload: any[] = [];
  const seenCityParentSlug = new Set<string>();

  for (const c of cities) {
    const stateId = stateIdByKey.get(`${c.country_code}::${c.admin1_code}`);
    if (!stateId) continue;
    const countyId = countyIdByKey.get(`${c.country_code}::${c.admin1_code}::${c.admin2_code}`);
    const parentId = countyId ?? stateId;

    // Check existing node under parent OR directly under state (preserving Varanasi=7, Mumbai=8, etc.)
    const existingId =
      nodeByParentSlug.get(`${parentId}::${c.slug}`) ??
      nodeByParentSlug.get(`${stateId}::${c.slug}`);
    if (existingId) {
      cityIdByLookup.set(`${c.country_code}::${c.admin1_code}::${c.admin2_code}::${c.slug}`, existingId);
      cityIdByStateSlug.set(`${c.country_code}::${c.admin1_code}::${c.slug}`, existingId);
      continue;
    }

    const dedup = `${parentId}::${c.slug}`;
    if (seenCityParentSlug.has(dedup)) continue;
    seenCityParentSlug.add(dedup);

    const coPrefix = c.country_code === "US" ? "usa" : "india";
    const stSlug = toLocationSlug(c.state);
    cityPayload.push({
      name: c.name,
      slug: c.slug,
      type: c.type,
      parent_id: parentId,
      country_code: c.country_code,
      country: c.country,
      state: c.state,
      county: c.county,
      city: c.name,
      neighborhood: null,
      latitude: c.latitude,
      longitude: c.longitude,
      population: c.population ?? 0,
      geoname_id: c.geoname_id,
      source_name: c.source_name,
      source_code: c.source_code,
      seo_title: `Businesses, Services & Listings in ${c.name}, ${c.state} | 143Panda`,
      seo_description: `Find top businesses, products, services, professionals, and courses in ${c.name}, ${c.state}, ${c.country}.`,
      canonical_url: `/${coPrefix}/${stSlug}/${c.slug}/`,
    });
  }

  const citiesInserted = await batchInsertLocations(cityPayload);
  // Load city lookup map from DB cleanly
  const allCitiesRes = await db.query<{ id: number; parent_id: number; slug: string; name: string; country_code: string | null }>(
    `SELECT id, parent_id, slug, name, country_code FROM locations WHERE is_deleted = FALSE AND type IN ('city', 'town')`
  );
  for (const row of allCitiesRes.rows) {
    registerNode(row.parent_id, row.slug, row.name, Number(row.id));
  }
  for (const c of cities) {
    const stateId = stateIdByKey.get(`${c.country_code}::${c.admin1_code}`);
    if (!stateId) continue;
    const countyId = countyIdByKey.get(`${c.country_code}::${c.admin1_code}::${c.admin2_code}`);
    const id =
      (countyId ? nodeByParentSlug.get(`${countyId}::${c.slug}`) : undefined) ??
      nodeByParentSlug.get(`${stateId}::${c.slug}`);
    if (id) {
      cityIdByLookup.set(`${c.country_code}::${c.admin1_code}::${c.admin2_code}::${c.slug}`, id);
      cityIdByStateSlug.set(`${c.country_code}::${c.admin1_code}::${c.slug}`, id);
    }
  }
  console.log(`Cities/Towns inserted: ${citiesInserted}, lookup keys: ${cityIdByLookup.size}`);

  // 5. Import Neighborhoods (PPLX: Hollywood under Los Angeles, Brooklyn under New York, Indian PPLX under Indian cities)
  const neighborhoods = readJson<any[]>("neighborhoods.json");
  const nbPayload: any[] = [];
  const seenNbParentSlug = new Set<string>();

  for (const n of neighborhoods) {
    const stateId = stateIdByKey.get(`${n.country_code}::${n.admin1_code}`);
    if (!stateId) continue;
    const parentCityId =
      (n.parent_city_slug
        ? cityIdByLookup.get(`${n.country_code}::${n.admin1_code}::${n.parent_city_a2}::${n.parent_city_slug}`) ??
          cityIdByStateSlug.get(`${n.country_code}::${n.admin1_code}::${n.parent_city_slug}`)
        : undefined) ??
      countyIdByKey.get(`${n.country_code}::${n.admin1_code}::${n.admin2_code}`) ??
      stateId;

    if (nodeByParentSlug.has(`${parentCityId}::${n.slug}`)) continue;
    const dedup = `${parentCityId}::${n.slug}`;
    if (seenNbParentSlug.has(dedup)) continue;
    seenNbParentSlug.add(dedup);

    const coPrefix = n.country_code === "US" ? "usa" : "india";
    const stSlug = toLocationSlug(n.state);
    const ciSlug = n.parent_city_slug || "";
    nbPayload.push({
      name: n.name,
      slug: n.slug,
      type: "neighborhood",
      parent_id: parentCityId,
      country_code: n.country_code,
      country: n.country,
      state: n.state,
      county: n.county,
      city: n.city,
      neighborhood: n.name,
      latitude: n.latitude,
      longitude: n.longitude,
      population: n.population ?? 0,
      geoname_id: n.geoname_id,
      source_name: n.source_name,
      source_code: n.source_code,
      seo_title: `Listings in ${n.name}, ${n.city || n.state} | 143Panda`,
      seo_description: `Discover verified businesses, services, and professionals in ${n.name}${n.city ? `, ${n.city}` : ""}, ${n.state}.`,
      canonical_url: ciSlug ? `/${coPrefix}/${stSlug}/${ciSlug}/${n.slug}/` : `/${coPrefix}/${stSlug}/${n.slug}/`,
    });
  }

  const nbInserted = await batchInsertLocations(nbPayload);
  console.log(`Neighborhoods inserted: ${nbInserted}`);

  // Refresh neighborhood lookup per state+slug for postal code linking
  const allPlacesRes = await db.query<{ id: number; parent_id: number; slug: string; country_code: string | null }>(
    `SELECT id, parent_id, slug, country_code FROM locations WHERE is_deleted = FALSE`
  );
  const placeByCountrySlug = new Map<string, number[]>();
  for (const row of allPlacesRes.rows) {
    const key = `${row.country_code || ""}::${row.slug}`;
    const arr = placeByCountrySlug.get(key) || [];
    arr.push(Number(row.id));
    placeByCountrySlug.set(key, arr);
  }

  // 6. Import ZIP / PIN Codes into postal_codes & location_postal_mappings
  const postals = readJson<any[]>("postal_codes.json");
  console.log(`Importing ${postals.length} USPS ZIP + India PIN codes into postal_codes...`);
  const postalIdByKey = new Map<string, number>();

  const PC_CHUNK = 1000;
  for (let i = 0; i < postals.length; i += PC_CHUNK) {
    const batch = postals.slice(i, i + PC_CHUNK);
    const res = await db.query<{ id: number; country_code: string; code: string }>(
      `INSERT INTO postal_codes (
         code, code_type, country_code, country_name, state_name, state_code,
         county_or_district, primary_city, place_name, latitude, longitude,
         source_name, source_code, is_active, is_seo_active,
         seo_title, seo_description, canonical_url, updated_at
       )
       SELECT
         t.code, t.code_type, t.country_code, t.country_name, t.state_name, t.state_code,
         t.county_or_district, t.primary_city, t.place_name, t.latitude, t.longitude,
         t.source_name, t.source_code, TRUE, TRUE,
         t.seo_title, t.seo_description, t.canonical_url, NOW()
       FROM UNNEST(
         $1::varchar[], $2::varchar[], $3::varchar[], $4::varchar[], $5::varchar[], $6::varchar[],
         $7::varchar[], $8::varchar[], $9::varchar[], $10::numeric[], $11::numeric[],
         $12::varchar[], $13::varchar[], $14::varchar[], $15::text[], $16::text[]
       ) AS t(
         code, code_type, country_code, country_name, state_name, state_code,
         county_or_district, primary_city, place_name, latitude, longitude,
         source_name, source_code, seo_title, seo_description, canonical_url
       )
       ON CONFLICT (country_code, code) DO UPDATE SET
         state_name = COALESCE(EXCLUDED.state_name, postal_codes.state_name),
         county_or_district = COALESCE(EXCLUDED.county_or_district, postal_codes.county_or_district),
         primary_city = COALESCE(EXCLUDED.primary_city, postal_codes.primary_city),
         updated_at = NOW()
       RETURNING id, country_code, code`,
      [
        batch.map((p) => p.code),
        batch.map((p) => p.code_type),
        batch.map((p) => p.country_code),
        batch.map((p) => p.country_name),
        batch.map((p) => p.state_name),
        batch.map((p) => p.state_code),
        batch.map((p) => p.county_or_district),
        batch.map((p) => p.primary_city),
        batch.map((p) => p.place_name),
        batch.map((p) => p.latitude),
        batch.map((p) => p.longitude),
        batch.map((p) => p.source_name),
        batch.map((p) => p.source_code),
        batch.map((p) => `${p.code} (${p.primary_city || p.state_name || p.country_name}) | 143Panda`),
        batch.map((p) => `Local businesses, services, and listings for ${p.code_type.toUpperCase()} code ${p.code} in ${p.primary_city || p.state_name || p.country_name}.`),
        batch.map((p) => `/${p.country_code === "US" ? "usa" : "india"}/postal-code/${p.code}/`),
      ]
    );
    for (const row of res.rows) {
      postalIdByKey.set(`${row.country_code}::${row.code}`, Number(row.id));
    }
  }

  // 7. Insert many-to-many links into location_postal_mappings
  console.log("Building location_postal_mappings (supporting multiple cities & counties per postal code)...");
  const mappingPairs = new Map<string, [number, number, string]>();

  for (const p of postals) {
    const postalId = postalIdByKey.get(`${p.country_code}::${p.code}`);
    if (!postalId) continue;

    for (const link of p.links || []) {
      const cc = p.country_code;
      const stCode = link.state_code;
      // 1) Link to county / district
      const coId = countyIdByNorm.get(`${cc}::${stCode}::${link.county_norm}`);
      if (coId) {
        mappingPairs.set(`${coId}::${postalId}`, [coId, postalId, "covers"]);
      }
      // 2) Link to city / town
      if (link.place_slug) {
        const cityId = cityIdByStateSlug.get(`${cc}::${stCode}::${link.place_slug}`);
        if (cityId) {
          mappingPairs.set(`${cityId}::${postalId}`, [cityId, postalId, "covers"]);
        } else {
          const fallbackMatches = placeByCountrySlug.get(`${cc}::${link.place_slug}`);
          if (fallbackMatches && fallbackMatches.length === 1) {
            const locId = fallbackMatches[0];
            mappingPairs.set(`${locId}::${postalId}`, [locId, postalId, "covers"]);
          }
        }
      }
    }
  }

  const allMappings = Array.from(mappingPairs.values());
  let mappedInserted = 0;
  const MAP_CHUNK = 2000;
  for (let i = 0; i < allMappings.length; i += MAP_CHUNK) {
    const batch = allMappings.slice(i, i + MAP_CHUNK);
    const res = await db.query(
      `INSERT INTO location_postal_mappings (location_id, postal_code_id, is_primary, relationship_type)
       SELECT t.location_id, t.postal_code_id, TRUE, t.rel
       FROM UNNEST($1::int[], $2::int[], $3::varchar[]) AS t(location_id, postal_code_id, rel)
       ON CONFLICT (location_id, postal_code_id) DO NOTHING`,
      [batch.map((m) => m[0]), batch.map((m) => m[1]), batch.map((m) => m[2])]
    );
    mappedInserted += res.rowCount || 0;
  }

  const finalCounts = await db.query(
    `SELECT country_code, type, COUNT(*)::int AS cnt FROM locations WHERE is_deleted = FALSE GROUP BY country_code, type ORDER BY country_code, type`
  );
  const pcCounts = await db.query(
    `SELECT country_code, code_type, COUNT(*)::int AS cnt FROM postal_codes GROUP BY country_code, code_type ORDER BY country_code`
  );
  const mapCount = await db.query(`SELECT COUNT(*)::int AS cnt FROM location_postal_mappings`);

  console.log("=== FINAL GEO DATABASE SUMMARY ===");
  console.table(finalCounts.rows);
  console.table(pcCounts.rows);
  console.log("Total location_postal_mappings:", mapCount.rows[0].cnt, "(newly inserted:", mappedInserted, ")");

  await db.end();
}

main().catch((err) => {
  console.error("IMPORT FAILED:", err);
  process.exit(1);
});
