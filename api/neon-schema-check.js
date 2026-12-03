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
    const tables = await sql`
      select table_name
      from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
      order by table_name
    `;
    const columns = await sql`
      select table_name, column_name, data_type, is_nullable,
             column_default, is_identity, identity_generation
      from information_schema.columns
      where table_schema = 'public'
      order by table_name, ordinal_position
    `;
    const constraints = await sql`
      select tc.table_name, tc.constraint_name, tc.constraint_type,
             kcu.column_name, ccu.table_name as foreign_table_name,
             ccu.column_name as foreign_column_name,
             check_constraints.check_clause
      from information_schema.table_constraints tc
      left join information_schema.key_column_usage kcu
        on tc.constraint_catalog = kcu.constraint_catalog
       and tc.constraint_schema = kcu.constraint_schema
       and tc.constraint_name = kcu.constraint_name
       and tc.table_name = kcu.table_name
      left join information_schema.constraint_column_usage ccu
        on tc.constraint_catalog = ccu.constraint_catalog
       and tc.constraint_schema = ccu.constraint_schema
       and tc.constraint_name = ccu.constraint_name
      left join information_schema.check_constraints
        on tc.constraint_catalog = check_constraints.constraint_catalog
       and tc.constraint_schema = check_constraints.constraint_schema
       and tc.constraint_name = check_constraints.constraint_name
      where tc.table_schema = 'public'
      order by tc.table_name, tc.constraint_name, kcu.ordinal_position
    `;
    return res.status(200).json({ ok: true, source: "neon", tables, columns, constraints });
  } catch (error) {
    console.error("Neon schema inspection failed", error);
    return res.status(500).json({ ok: false, error: "Schema inspection failed" });
  }
}
