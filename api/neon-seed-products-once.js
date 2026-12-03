import { neon } from "@neondatabase/serverless";

// Temporary, fixed seed for the first 100 AYK SAYUR products visible in the user's prior export.
// This endpoint is intentionally insert-only and refuses to run if produk already contains rows.
const products = [[1,"Bayam petik",2800,2000,16,"ikat"],[2,"Bayam Cabut",3750,3000,13,"ikat"],[3,"kobis",6000,3000,20,"kg",true],[4,"sawi box",6000,3000,15,"kg",true],[5,"sawi jesim",7000,5000,20,"kg"],[6,"sawi pait",5000,3000,20,"kg"],[7,"sawi untuir",5000,2500,20,"kg"],[8,"kobis ungu",8000,4000,18,"kg"],[9,"kangkung",3000,1500,20,"ikat"],[10,"mbayung",3000,2000,20,"ikat"],[11,"sledri",4000,2000,20,"ikat"],[12,"daun bawang /luncanng",5000,3000,20,"ikat"],[13,"wortel",16000,1300,10,"kg"],[14,"cabe setan",60000,50000,20,"kg"],[15,"cabe keritning merah",20000,100000,5,"kg"],[16,"cabe keriting hijau",30000,20000,20,"kg"],[17,"cabe teropong hijau",25000,15000,20,"kg"],[18,"cabe teropong merah",35000,25000,10,"kg"],[19,"cabe japlak",50000,40000,5,"kg"],[20,"kacang panjang",12000,10000,10,"ikat"],[21,"kacang prol",18000,15000,20,"kg"],[22,"gambas",15000,10000,10,"kg"],[23,"terong ungu",10000,7000,20,"kg"],[24,"terong hijau",10000,7000,20,"kg"],[25,"terong lalap",10000,7000,20,"kg"],[26,"lenca",10000,7000,15,"kg",true],[27,"kapri",15000,10000,10,"kg",true],[28,"buncis putih",12000,8000,15,"kg"],[29,"buncis hijau",12000,8000,14,"kg"],[30,"cipir",15000,10000,10,"kg",true],[31,"tahu putih",3000,2000,50,"pcs"],[32,"tahu coklat",3000,2000,50,"pcs"],[33,"tahu kuning",3000,2000,50,"pcs"],[34,"tahu pong",3000,2000,50,"pcs"],[36,"bakso kecil",25000,20000,20,"kg"],[37,"bakso besar",25000,20000,20,"kg"],[38,"pakis",5000,3000,30,"ikat",true],[39,"genjer",5000,3000,30,"ikat"],[40,"kembang genjer",5000,3000,30,"ikat"],[41,"gori",10000,7000,15,"kg",true],[42,"tales",10000,7000,20,"kg",true],[43,"tales kupas",12000,8000,20,"kg"],[44,"ubi madu",12000,8000,20,"kg"],[45,"ubi sumbawa",12000,8000,20,"kg"],[46,"ubi ungu",12000,8000,20,"kg"],[47,"ubi",10000,7000,20,"kg",true],[48,"ketela pohon",10000,7000,20,"kg"],[49,"ayam potong",35000,30000,15,"kg"],[50,"ayam merah",40000,35000,15,"kg"],[51,"ayam kampung betina",35000,30000,10,"ekor"],[52,"ayam kampung jantan",40000,35000,10,"ekor"],[53,"entok potong",30000,25000,15,"kg"],[54,"jagung manis",10000,7000,20,"kg"],[55,"idamame",25000,20000,10,"kg"],[56,"timun lalap",10000,7000,20,"kg"],[59,"timun baby",12000,8000,15,"kg"],[60,"kimpul",10000,7000,20,"kg",true],[61,"tomat hijau",10000,7000,20,"kg"],[62,"tomat cervo",10000,7000,20,"kg"],[63,"tomat buah",10000,7000,20,"kg"],[64,"tomat ceri",15000,10000,15,"kg"],[65,"pare",10000,7000,20,"kg",true],[66,"kacang panjang",15000,10000,15,"kg"],[67,"kacang tanah",15000,10000,15,"kg"],[68,"touge panjang",10000,7000,20,"kg"],[69,"tuge pendek",10000,7000,20,"kg"],[70,"kikil",30000,25000,10,"kg",true],[71,"rese",25000,20000,15,"kg",true],[72,"teri",30000,25000,15,"kg",true],[73,"gereh lonco",30000,25000,15,"kg"],[74,"gereh sallem",30000,25000,15,"kg"],[75,"gereh kecil",25000,20000,15,"kg"],[76,"gereh tongkol",30000,25000,15,"kg"],[77,"ikan cakalan",30000,25000,15,"kg"],[78,"ikan kembung",30000,25000,15,"kg"],[79,"ikan salem",30000,25000,15,"kg"],[80,"ikan tongkol",30000,25000,15,"kg"],[81,"ikan patin",30000,25000,15,"kg"],[82,"ikan lele",25000,20000,15,"kg"],[83,"ikan nila merah",30000,25000,15,"kg"],[84,"ikan nila hitam",30000,25000,15,"kg"],[85,"ikan lele goreng",10000,7000,20,"pcs"],[86,"ikan nila goreng",10000,7000,20,"pcs"],[87,"gembus",3000,2000,40,"pcs",true],[88,"tempe besar",5000,3500,30,"pcs"],[89,"tempe keci",4000,3000,30,"pcs"],[90,"tempe daun",5000,3500,30,"pcs"],[91,"mie basah",10000,7000,20,"kg"],[92,"jamur tiram",12000,8000,15,"kg"],[93,"jamur enoki",15000,10000,15,"pack"],[94,"jamur kuping",12000,8000,15,"kg"],[95,"daging sapi",60000,50000,10,"kg"],[96,"jahe",20000,15000,15,"kg",true],[97,"kunyit",15000,10000,15,"kg"],[98,"lengkuas",15000,10000,15,"kg"],[99,"sereh",5000,3000,30,"ikat",true],[100,"daun jeruk",5000,3000,30,"ikat"],[101,"lada",10000,7000,20,"pack"],[102,"jeruk purut",15000,10000,15,"kg"],[103,"kemangi",5000,3000,30,"ikat"]];

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  if (!process.env.DATABASE_URL) {
    return res.status(503).json({ ok: false, error: "DATABASE_URL belum dikonfigurasi." });
  }
  try {
    const sql = neon(process.env.DATABASE_URL);
    const existing = await sql`select count(*)::int as count from produk`;
    if (Number(existing[0]?.count || 0) > 0) {
      return res.status(409).json({ ok: false, error: "Tabel produk tidak kosong; seed dibatalkan tanpa mengubah data.", count: Number(existing[0].count) });
    }
    for (const p of products) {
      await sql`
        insert into produk
          (id, nama, kategori, harga, modal, stock, satuan, emoji, foto, aktif, paket5k_aktif, paket5k_satuan)
        values
          (${p[0]}, ${p[1]}, '', ${p[2]}, ${p[3]}, ${p[4]}, ${p[5]}, '🥦', '', true, ${p[6] === true}, ''
        )
      `;
    }
    return res.status(200).json({ ok: true, source: "neon", imported: products.length, firstId: products[0][0], lastId: products.at(-1)[0], note: "Hanya kolom yang terlihat pada ekspor dimasukkan; kategori/foto kosong dan paket 5K hanya aktif untuk produk yang terlihat bertanda true. Tidak ada baris yang dihapus." });
  } catch (error) {
    console.error("AYK temporary seed failed:", error);
    return res.status(500).json({ ok: false, error: "Seed gagal. Tidak ada penghapusan data." });
  }
}
