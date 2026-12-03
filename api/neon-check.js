import { neon } from "@neondatabase/serverless";
import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";

const json = (res, status, body) => {
  res.status(status).setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  return res.end(JSON.stringify(body));
};

export default async function handler(req, res) {
  if (req.method === "POST") {
    const { AYK_ADMIN_PASSWORD_HASH, AYK_ADMIN_SESSION_SECRET } = process.env;
    if (!process.env.DATABASE_URL || !AYK_ADMIN_PASSWORD_HASH || !AYK_ADMIN_SESSION_SECRET)
      return json(res, 503, { ok: false, error: "Layanan login Admin Pusat belum dikonfigurasi di Preview." });
    const password = req.body?.password;
    if (typeof password !== "string" || !password || password.length > 256)
      return json(res, 400, { ok: false, error: "Password wajib diisi." });
    try {
      const parts = AYK_ADMIN_PASSWORD_HASH.split("$");
      if (parts.length !== 6 || parts[0] !== "scrypt") throw new Error("Invalid password hash configuration");
      const N = Number(parts[1]), r = Number(parts[2]), p = Number(parts[3]);
      const salt = Buffer.from(parts[4], "hex"), expected = Buffer.from(parts[5], "hex");
      if (N !== 16384 || r !== 8 || p !== 1 || salt.length !== 16 || expected.length !== 64) throw new Error("Invalid password hash parameters");
      const actual = scryptSync(password, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 });
      if (!timingSafeEqual(actual, expected)) return json(res, 401, { ok: false, error: "Password Admin Pusat salah." });
      const b64 = value => Buffer.from(value).toString("base64url");
      const now = Math.floor(Date.now() / 1000);
      const head = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
      const body = b64(JSON.stringify({ sub: "admin-pusat", role: "admin", iat: now, exp: now + 28800, aud: "ayk-admin" }));
      const unsigned = head + "." + body;
      const signature = createHmac("sha256", AYK_ADMIN_SESSION_SECRET).update(unsigned).digest("base64url");
      return json(res, 200, { ok: true, token: unsigned + "." + signature, expiresIn: 28800 });
    } catch (error) {
      console.error("Neon Admin Pusat login failed:", error);
      return json(res, 503, { ok: false, error: "Verifikasi login Admin Pusat gagal di server." });
    }
  }
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, POST");
    return json(res, 405, { ok: false, error: "Method not allowed" });
  }

  if (!process.env.DATABASE_URL) {
    return json(res, 500, {
      ok: false,
      error: "DATABASE_URL belum dipasang pada environment Preview."
    });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    const rows = await sql`select current_database() as database, now() as server_time`;
    return json(res, 200, {
      ok: true,
      database: rows[0]?.database || null,
      message: "Koneksi Neon berhasil."
    });
  } catch (error) {
    console.error("Neon connection check failed:", error);
    return json(res, 500, {
      ok: false,
      error: "Koneksi ke database Neon gagal. Periksa DATABASE_URL pada Vercel Preview."
    });
  }
}
