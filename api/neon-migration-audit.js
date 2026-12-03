import { createClient } from "@supabase/supabase-js";
import { neon } from "@neondatabase/serverless";

const TARGET_COUNTS = {
  cabang: sql => sql`select count(*)::bigint as count from cabang`,
  produk: sql => sql`select count(*)::bigint as count from produk`,
  produk_cabang: sql => sql`select count(*)::bigint as count from produk_cabang`,
  admin_cabang: sql => sql`select count(*)::bigint as count from admin_cabang`,
  admin_cabang_auth: sql => sql`select count(*)::bigint as count from admin_cabang_auth`,
  kurir: sql => sql`select count(*)::bigint as count from kurir`,
  penjual_keliling: sql => sql`select count(*)::bigint as count from penjual_keliling`,
  stok_penjual_keliling: sql => sql`select count(*)::bigint as count from stok_penjual_keliling`,
  pesanan: sql => sql`select count(*)::bigint as count from pesanan`,
  lokasi_penjual_keliling: sql => sql`select count(*)::bigint as count from lokasi_penjual_keliling`,
  riwayat_lokasi_penjual_keliling: sql => sql`select count(*)::bigint as count from riwayat_lokasi_penjual_keliling`,
  transaksi_penjual_keliling: sql => sql`select count(*)::bigint as count from transaksi_penjual_keliling`,
  biaya_operasional: sql => sql`select count(*)::bigint as count from biaya_operasional`,
  pengaturan_admin: sql => sql`select count(*)::bigint as count from pengaturan_admin`,
  laporan_harian_keliling: sql => sql`select count(*)::bigint as count from laporan_harian_keliling`
};
const TABLES = Object.keys(TARGET_COUNTS);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !DATABASE_URL) {
    return res.status(500).json({ ok: false, error: "Database source/target is not configured" });
  }
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const sql = neon(DATABASE_URL);
    const results = await Promise.all(TABLES.map(async (table) => {
      const [source, target] = await Promise.all([
        supabase.from(table).select("*", { count: "exact", head: true }),
        TARGET_COUNTS[table](sql).catch(error => ({ __error: String(error?.message || "Target table unavailable") }))
      ]);
      return {
        table,
        supabase: source.error ? null : source.count,
        neon: Array.isArray(target) ? Number(target[0]?.count || 0) : null,
        sourceStatus: source.status,
        sourceStatusText: source.statusText || undefined,
        sourceError: source.error
          ? String(source.error.message || source.error.details || source.error.hint || source.error.code || "Supabase did not return a count; the project may be restricted or unavailable.").slice(0, 200)
          : undefined,
        targetError: target?.__error ? String(target.__error).slice(0, 160) : undefined
      };
    }));
    return res.status(200).json({
      ok: true,
      mode: "read-only-count-audit",
      note: "No rows were copied, changed, or deleted.",
      tables: results
    });
  } catch (error) {
    console.error("AYK migration audit failed", error);
    return res.status(500).json({ ok: false, error: "Migration audit failed" });
  }
}
