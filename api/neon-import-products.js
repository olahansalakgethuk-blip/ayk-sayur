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
