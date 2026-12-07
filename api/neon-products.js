import { neon } from "@neondatabase/serverless";
import { createHmac, timingSafeEqual } from "node:crypto";

const json = (res, status, body) => {
  res.status(status).setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  return res.end(JSON.stringify(body));
};

function verifyAdmin(req){
  const secret=process.env.AYK_ADMIN_SESSION_SECRET;
  if(!secret)return false;
  const token=String(req.headers.authorization||"").replace(/^Bearer\\s+/i,"");
  const parts=token.split(".");
  if(parts.length!==3)return false;
  const expected=Buffer.from(createHmac("sha256",secret).update(parts[0]+"."+parts[1]).digest("base64url"));
  const supplied=Buffer.from(parts[2]);
  if(expected.length!==supplied.length||!timingSafeEqual(expected,supplied))return false;
  try{
    const payload=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
    return payload.aud==="ayk-admin"&&payload.role==="admin"&&payload.sub==="admin-pusat"&&payload.exp>Math.floor(Date.now()/1000);
  }catch{return false;}
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return json(res, 405, { ok: false, error: "Method not allowed" });
  }

  if (!process.env.DATABASE_URL) {
    return json(res, 500, { ok: false, error: "DATABASE_URL belum dikonfigurasi." });
  }

  const isAdmin=verifyAdmin(req);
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
      products: rows.map(row=>{const {modal,...publicRow}=row;return isAdmin?{...publicRow,modal}:{...publicRow};}),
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
