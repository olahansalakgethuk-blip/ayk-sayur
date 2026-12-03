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
