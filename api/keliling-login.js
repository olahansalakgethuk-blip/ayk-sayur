import { createClient } from "@supabase/supabase-js";

const json = (res, status, body) => {
  res.status(status).setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  return res.end(JSON.stringify(body));
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return json(res, 405, { error: "Method not allowed" });
  }

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return json(res, 500, { error: "Konfigurasi server login belum lengkap." });
  }

  const { username, password } = req.body || {};
  if (typeof username !== "string" || !username.trim() || username.length > 100 ||
      typeof password !== "string" || !password || password.length > 256) {
    return json(res, 400, { error: "Username dan password wajib diisi." });
  }

  try {
    const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    // Password diperiksa di server. Kolom password tidak pernah dikirim ke browser.
    const { data, error } = await db.from("penjual_keliling")
      .select("id,nama,username,password,aktif")
      .limit(500);

    if (error) {
      console.error("AYK seller login lookup error:", error);
      return json(res, 500, { error: "Tidak dapat memeriksa akun penjual saat ini." });
    }

    const normalized = username.trim().toLocaleLowerCase("id-ID");
    const seller = (data || []).find(row =>
      String(row.username || "").trim().toLocaleLowerCase("id-ID") === normalized
    );

    if (!seller || seller.aktif !== true || String(seller.password || "") !== password) {
      return json(res, 401, { error: "Username atau password salah, atau akun tidak aktif." });
    }

    return json(res, 200, {
      ok: true,
      seller: { id: seller.id, nama: seller.nama || "Penjual Keliling" }
    });
  } catch (error) {
    console.error("AYK seller login error:", error);
    return json(res, 500, { error: "Server gagal memproses login penjual." });
  }
}
