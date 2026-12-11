import { config } from "dotenv";
config({ path: ".env.local" });

async function run() {
  const { db: pool } = await import("@/lib/db/db");
  const { ensureEducationMasterSchema } = await import(
    "@/lib/db/ensure-education-master-schema"
  );

  console.log("Running Education & Coaching Master Data schema migration...");
  await ensureEducationMasterSchema(pool);

  const summary = await pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM education_systems) AS education_systems,
      (SELECT COUNT(*)::int FROM boards WHERE COALESCE(is_deleted, false) = false) AS boards,
      (SELECT COUNT(*)::int FROM universities WHERE COALESCE(is_deleted, false) = false) AS universities,
      (SELECT COUNT(*)::int FROM curriculums) AS curriculums,
      (SELECT COUNT(*)::int FROM academic_stages) AS academic_stages,
      (SELECT COUNT(*)::int FROM semesters) AS semesters,
      (SELECT COUNT(*)::int FROM subjects WHERE COALESCE(is_deleted, false) = false) AS subjects,
      (SELECT COUNT(*)::int FROM master_courses WHERE COALESCE(is_deleted, false) = false) AS courses,
      (SELECT COUNT(*)::int FROM competitive_examinations) AS competitive_examinations,
      (SELECT COUNT(*)::int FROM specialisations) AS specialisations,
      (SELECT COUNT(*)::int FROM master_books) AS master_books,
      (SELECT COUNT(*)::int FROM book_academic_mappings) AS book_academic_mappings
  `);

  console.log("Migration summary:", JSON.stringify(summary.rows[0], null, 2));
  await pool.end();
}

run().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
