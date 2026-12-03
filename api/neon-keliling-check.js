import { neon } from "@neondatabase/serverless";

const json = (res, status, body) => {
  res.status(status).setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  return res.end(JSON.stringify(body));
};

// Read-only preflight for the seller-keliling migration.
// It never returns usernames, password hashes, customer details, or GPS coordinates.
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
    const [counts, functions, branch, columns] = await Promise.all([
      sql`
        select
          (select count(*)::int from produk) as products,
          (select count(*)::int from penjual_keliling) as sellers,
          (select count(*)::int from stok_penjual_keliling) as seller_stock,
          (select count(*)::int from pesanan where penjual_keliling_id is not null) as seller_orders,
          (select count(*)::int from transaksi_penjual_keliling) as seller_transactions
      `,
      sql`
        select p.proname as name
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname = any(array[
            'ayk_checkout_keliling',
            'ayk_seller_sale',
            'ayk_cancel_keliling_order',
            'ayk_set_keliling_order_status'
          ])
        order by p.proname
      `,
      sql`select id from cabang order by id`,
      sql`
        select table_name, column_name
        from information_schema.columns
        where table_schema = 'public'
          and (table_name, column_name) in (
            ('penjual_keliling','password_hash'),
            ('stok_penjual_keliling','harga_modal'),
            ('pesanan','penjual_keliling_id'),
            ('pesanan','items'),
            ('laporan_harian_keliling','catatan_penjual')
          )
      `
    ]);
    const found = new Set(columns.map(x => x.table_name + "." + x.column_name));
    const required = [
      "penjual_keliling.password_hash",
      "stok_penjual_keliling.harga_modal",
      "pesanan.penjual_keliling_id",
      "pesanan.items",
      "laporan_harian_keliling.catatan_penjual"
    ];
    const installed = new Set(functions.map(x => x.name));
    const expectedFunctions = [
      "ayk_checkout_keliling",
      "ayk_seller_sale",
      "ayk_cancel_keliling_order",
      "ayk_set_keliling_order_status"
    ];
    return json(res, 200, {
      ok: true,
      mode: "read-only-preflight",
      note: "Pemeriksaan tidak mengubah data.",
      counts: counts[0],
      branchIds: branch.map(x => x.id),
      requiredColumns: required.map(name => ({ name, present: found.has(name) })),
      transactionFunctions: expectedFunctions.map(name => ({ name, installed: installed.has(name) }))
    });
  } catch (error) {
    console.error("Neon keliling preflight failed:", error);
    return json(res, 500, { ok: false, error: "Pemeriksaan awal Neon gagal." });
  }
}
