import { neon } from "@neondatabase/serverless";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const configured = {
    database: Boolean(process.env.DATABASE_URL),
    migrationSecret: Boolean(process.env.AYK_MIGRATION_SECRET)
  };
  if (!configured.database) {
    return res.status(503).json({ ok: false, configured, error: "DATABASE_URL belum tersedia." });
  }
  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`select count(*)::int as count from produk`;
    return res.status(200).json({
      ok: true,
      source: "neon",
      configured,
      productCount: Number(rows[0]?.count || 0),
      importEndpoint: "/api/neon-import-products",
      note: "Pemeriksaan saja; tidak mengubah data."
    });
  } catch (error) {
    console.error("AYK Neon import readiness check failed:", error);
    return res.status(500).json({ ok: false, configured, error: "Pemeriksaan database gagal." });
  }
}
