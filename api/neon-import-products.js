import { neon } from "@neondatabase/serverless";
import { timingSafeEqual } from "node:crypto";

const json = (res, status, body) => {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
};

function authorized(req) {
  const secret = process.env.AYK_MIGRATION_SECRET;
  const header = String(req.headers.authorization || "");
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!secret || !supplied) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

function cleanText(value, max = 500) {
  return String(value ?? "").trim().slice(0, max);
}

export default async function handler(req, res) {
  // One-time fixed seed: only inserts the prepared first 100 products when table is empty.
  // GET seed is temporary and guarded against reruns; normal authenticated POST import remains available.
  if (req.method === "GET") {
    if (!process.env.DATABASE_URL) return json(res, 503, { ok: false, error: "DATABASE_URL belum dikonfigurasi." });
    try {
      const sql = neon(process.env.DATABASE_URL);
      const existing = await sql`select count(*)::int as count from produk`;
      if (Number(existing[0]?.count || 0) > 0) {
        return json(res, 409, { ok: false, error: "Tabel produk tidak kosong; seed dibatalkan tanpa mengubah data.", count: Number(existing[0].count) });
      }
      const seedProducts = [[1,"Bayam petik",2800,2000,16,"ikat"],[2,"Bayam Cabut",3750,3000,13,"ikat"],[3,"kobis",6000,3000,20,"kg",true],[4,"sawi box",6000,3000,15,"kg",true],[5,"sawi jesim",7000,5000,20,"kg"],[6,"sawi pait",5000,3000,20,"kg"],[7,"sawi untuir",5000,2500,20,"kg"],[8,"kobis ungu",8000,4000,18,"kg"],[9,"kangkung",3000,1500,20,"ikat"],[10,"mbayung",3000,2000,20,"ikat"],[11,"sledri",4000,2000,20,"ikat"],[12,"daun bawang /luncanng",5000,3000,20,"ikat"],[13,"wortel",16000,1300,10,"kg"],[14,"cabe setan",60000,50000,20,"kg"],[15,"cabe keritning merah",20000,100000,5,"kg"],[16,"cabe keriting hijau",30000,20000,20,"kg"],[17,"cabe teropong hijau",25000,15000,20,"kg"],[18,"cabe teropong merah",35000,25000,10,"kg"],[19,"cabe japlak",50000,40000,5,"kg"],[20,"kacang panjang",12000,10000,10,"ikat"],[21,"kacang prol",18000,15000,20,"kg"],[22,"gambas",15000,10000,10,"kg"],[23,"terong ungu",10000,7000,20,"kg"],[24,"terong hijau",10000,7000,20,"kg"],[25,"terong lalap",10000,7000,20,"kg"],[26,"lenca",10000,7000,15,"kg",true],[27,"kapri",15000,10000,10,"kg",true],[28,"buncis putih",12000,8000,15,"kg"],[29,"buncis hijau",12000,8000,14,"kg"],[30,"cipir",15000,10000,10,"kg",true],[31,"tahu putih",3000,2000,50,"pcs"],[32,"tahu coklat",3000,2000,50,"pcs"],[33,"tahu kuning",3000,2000,50,"pcs"],[34,"tahu pong",3000,2000,50,"pcs"],[36,"bakso kecil",25000,20000,20,"kg"],[37,"bakso besar",25000,20000,20,"kg"],[38,"pakis",5000,3000,30,"ikat",true],[39,"genjer",5000,3000,30,"ikat"],[40,"kembang genjer",5000,3000,30,"ikat"],[41,"gori",10000,7000,15,"kg",true],[42,"tales",10000,7000,20,"kg",true],[43,"tales kupas",12000,8000,20,"kg"],[44,"ubi madu",12000,8000,20,"kg"],[45,"ubi sumbawa",12000,8000,20,"kg"],[46,"ubi ungu",12000,8000,20,"kg"],[47,"ubi",10000,7000,20,"kg",true],[48,"ketela pohon",10000,7000,20,"kg"],[49,"ayam potong",35000,30000,15,"kg"],[50,"ayam merah",40000,35000,15,"kg"],[51,"ayam kampung betina",35000,30000,10,"ekor"],[52,"ayam kampung jantan",40000,35000,10,"ekor"],[53,"entok potong",30000,25000,15,"kg"],[54,"jagung manis",10000,7000,20,"kg"],[55,"idamame",25000,20000,10,"kg"],[56,"timun lalap",10000,7000,20,"kg"],[59,"timun baby",12000,8000,15,"kg"],[60,"kimpul",10000,7000,20,"kg",true],[61,"tomat hijau",10000,7000,20,"kg"],[62,"tomat cervo",10000,7000,20,"kg"],[63,"tomat buah",10000,7000,20,"kg"],[64,"tomat ceri",15000,10000,15,"kg"],[65,"pare",10000,7000,20,"kg",true],[66,"kacang panjang",15000,10000,15,"kg"],[67,"kacang tanah",15000,10000,15,"kg"],[68,"touge panjang",10000,7000,20,"kg"],[69,"tuge pendek",10000,7000,20,"kg"],[70,"kikil",30000,25000,10,"kg",true],[71,"rese",25000,20000,15,"kg",true],[72,"teri",30000,25000,15,"kg",true],[73,"gereh lonco",30000,25000,15,"kg"],[74,"gereh sallem",30000,25000,15,"kg"],[75,"gereh kecil",25000,20000,15,"kg"],[76,"gereh tongkol",30000,25000,15,"kg"],[77,"ikan cakalan",30000,25000,15,"kg"],[78,"ikan kembung",30000,25000,15,"kg"],[79,"ikan salem",30000,25000,15,"kg"],[80,"ikan tongkol",30000,25000,15,"kg"],[81,"ikan patin",30000,25000,15,"kg"],[82,"ikan lele",25000,20000,15,"kg"],[83,"ikan nila merah",30000,25000,15,"kg"],[84,"ikan nila hitam",30000,25000,15,"kg"],[85,"ikan lele goreng",10000,7000,20,"pcs"],[86,"ikan nila goreng",10000,7000,20,"pcs"],[87,"gembus",3000,2000,40,"pcs",true],[88,"tempe besar",5000,3500,30,"pcs"],[89,"tempe keci",4000,3000,30,"pcs"],[90,"tempe daun",5000,3500,30,"pcs"],[91,"mie basah",10000,7000,20,"kg"],[92,"jamur tiram",12000,8000,15,"kg"],[93,"jamur enoki",15000,10000,15,"pack"],[94,"jamur kuping",12000,8000,15,"kg"],[95,"daging sapi",60000,50000,10,"kg"],[96,"jahe",20000,15000,15,"kg",true],[97,"kunyit",15000,10000,15,"kg"],[98,"lengkuas",15000,10000,15,"kg"],[99,"sereh",5000,3000,30,"ikat",true],[100,"daun jeruk",5000,3000,30,"ikat"],[101,"lada",10000,7000,20,"pack"],[102,"jeruk purut",15000,10000,15,"kg"],[103,"kemangi",5000,3000,30,"ikat"]];
      for (const p of seedProducts) {
        await sql`
          insert into produk
            (id, nama, kategori, harga, modal, stock, satuan, emoji, foto, aktif, paket5k_aktif, paket5k_satuan)
          values
            (${p[0]}, ${p[1]}, '', ${p[2]}, ${p[3]}, ${p[4]}, ${p[5]}, '🥦', '', true, ${p[6] === true}, '')
        `;
      }
      return json(res, 200, { ok: true, source: "neon", imported: seedProducts.length, firstId: seedProducts[0][0], lastId: seedProducts.at(-1)[0], note: "Kategori dan foto kosong; paket 5K hanya aktif untuk produk yang terlihat bertanda true. Baris lain tidak dihapus." });
    } catch (error) {
      console.error("AYK one-time seed failed:", error);
      return json(res, 500, { ok: false, error: "Seed gagal. Tidak ada penghapusan data." });
    }
  }

  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return json(res, 405, { ok: false, error: "Method not allowed" });
  }
  if (!process.env.DATABASE_URL) {
    return json(res, 500, { ok: false, error: "DATABASE_URL belum dikonfigurasi." });
  }
  if (!process.env.AYK_MIGRATION_SECRET) {
    return json(res, 503, { ok: false, error: "AYK_MIGRATION_SECRET belum dikonfigurasi di Vercel Preview." });
  }
  if (!authorized(req)) {
    return json(res, 401, { ok: false, error: "Akses migrasi tidak diizinkan." });
  }

  const products = req.body?.products;
  if (!Array.isArray(products) || products.length < 1 || products.length > 300) {
    return json(res, 400, { ok: false, error: "Kirim products berupa array berisi 1 sampai 300 produk." });
  }

  const normalized = [];
  const seen = new Set();
  for (const p of products) {
    const id = Number(p?.id);
    const nama = cleanText(p?.nama ?? p?.name, 180);
    if (!Number.isSafeInteger(id) || id < 1 || !nama) {
      return json(res, 400, { ok: false, error: "Setiap produk wajib memiliki id angka positif dan nama." });
    }
    if (seen.has(id)) {
      return json(res, 400, { ok: false, error: "Ada ID produk yang duplikat: " + id });
    }
    seen.add(id);
    const number = (value, fallback = 0) => {
      const n = Number(value ?? fallback);
      return Number.isFinite(n) && n >= 0 ? n : null;
    };
    const harga = number(p.harga ?? p.price);
    const modal = number(p.modal ?? p.cost);
    const stock = number(p.stock ?? p.stok);
    if (harga === null || modal === null || stock === null) {
      return json(res, 400, { ok: false, error: "Harga, modal, dan stok harus angka nol atau lebih." });
    }
    normalized.push({
      id, nama,
      kategori: cleanText(p.kategori ?? p.category, 120),
      harga, modal, stock,
      satuan: cleanText(p.satuan ?? p.unit ?? "kg", 40) || "kg",
      emoji: cleanText(p.emoji ?? "🥦", 24) || "🥦",
      foto: cleanText(p.foto ?? p.foto_url ?? p.image ?? "", 2000),
      aktif: p.aktif !== false && p.active !== false,
      paket: p.paket5k_aktif !== false && p.package5k !== false,
      paketSatuan: cleanText(p.paket5k_satuan ?? p.packageUnit ?? "", 80)
    });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    let imported = 0;
    for (const p of normalized) {
      await sql`
        insert into produk
          (id, nama, kategori, harga, modal, stock, satuan, emoji, foto, aktif, paket5k_aktif, paket5k_satuan)
        values
          (${p.id}, ${p.nama}, ${p.kategori}, ${p.harga}, ${p.modal}, ${p.stock},
           ${p.satuan}, ${p.emoji}, ${p.foto}, ${p.aktif}, ${p.paket}, ${p.paketSatuan})
        on conflict (id) do update set
          nama = excluded.nama,
          kategori = excluded.kategori,
          harga = excluded.harga,
          modal = excluded.modal,
          stock = excluded.stock,
          satuan = excluded.satuan,
          emoji = excluded.emoji,
          foto = excluded.foto,
          aktif = excluded.aktif,
          paket5k_aktif = excluded.paket5k_aktif,
          paket5k_satuan = excluded.paket5k_satuan
      `;
      imported++;
    }
    return json(res, 200, {
      ok: true,
      source: "neon",
      imported,
      note: "Produk diimpor secara idempotent. Baris lain yang tidak dikirim tidak dihapus."
    });
  } catch (error) {
    console.error("AYK product migration import failed:", error);
    return json(res, 500, {
      ok: false,
      error: "Impor produk terhenti. Data yang sudah masuk tidak dihapus; kirim ulang daftar yang sama setelah masalah diperbaiki."
    });
  }
}
