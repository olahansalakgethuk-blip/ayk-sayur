import { neon } from "@neondatabase/serverless";

const json = (res, status, body) => {
  res.status(status).setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  return res.end(JSON.stringify(body));
};

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return json(res, 405, { ok: false, error: "Method not allowed" });
  }

  if (!process.env.DATABASE_URL) {
    return json(res, 500, { ok: false, error: "DATABASE_URL belum dikonfigurasi." });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`
      select
        id, nama, kategori, harga, modal, stock, satuan, emoji, foto,
        aktif, paket5k_aktif, paket5k_satuan, created_at
      from produk
      where aktif = true
      order by id
    `;

    const [sellers,stock,locations]=await Promise.all([
      sql`select id,nama,wilayah,aktif from penjual_keliling where aktif=true order by nama`,
      sql`select penjual_id,produk_id,stok,harga_jual from stok_penjual_keliling where stok>0 order by penjual_id,produk_id`,
      sql`select penjual_id,latitude,longitude,aktif,updated_at from lokasi_penjual_keliling where aktif=true`
    ]);

    return json(res, 200, {
      ok: true,
      source: "neon",
      count: rows.length,
      products: rows,
      sellers,
      stock,
      locations
    });
  } catch (error) {
    console.error("Neon products read failed:", error);
    return json(res, 500, {
      ok: false,
      error: "Gagal membaca produk dari database Neon."
    });
  }
}
