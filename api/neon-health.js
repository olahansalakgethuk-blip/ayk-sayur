import { neon } from "@neondatabase/serverless";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    return res.status(503).json({
      ok: false,
      error: "DATABASE_URL belum diatur pada Environment Variables Vercel."
    });
  }

  try {
    const sql = neon(databaseUrl);
    await sql`SELECT 1`;
    return res.status(200).json({
      ok: true,
      database: "neon",
      message: "Koneksi Neon berhasil."
    });
  } catch (error) {
    console.error("Neon health check failed:", error?.message || "Unknown error");
    return res.status(503).json({
      ok: false,
      error: "Koneksi Neon gagal. Periksa DATABASE_URL pada Vercel."
    });
  }
}
