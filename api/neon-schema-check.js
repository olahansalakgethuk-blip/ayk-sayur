import { neon } from "@neondatabase/serverless";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  if (!process.env.DATABASE_URL) {
    return res.status(500).json({ ok: false, error: "Database is not configured" });
  }
  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`
      select table_name, column_name, data_type, is_nullable
      from information_schema.columns
      where table_schema = 'public'
        and table_name = any(array[
          'produk','produk_cabang','penjual_keliling','stok_penjual_keliling',
          'pesanan','transaksi_penjual_keliling','lokasi_penjual_keliling',
          'riwayat_lokasi_penjual_keliling','cabang','kurir','biaya_operasional',
          'admin_cabang','admin_cabang_auth','pengaturan_admin'
        ])
      order by table_name, ordinal_position
    `;
    return res.status(200).json({ ok: true, source: "neon", columns: rows });
  } catch (error) {
    console.error("Neon schema inspection failed", error);
    return res.status(500).json({ ok: false, error: "Schema inspection failed" });
  }
}
