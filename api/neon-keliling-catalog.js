import { neon } from "@neondatabase/serverless";

const json=(res,status,body)=>{
  res.status(status).setHeader("Content-Type","application/json");
  res.setHeader("Cache-Control","no-store");
  return res.end(JSON.stringify(body));
};

export default async function handler(req,res){
  if(req.method!=="GET"){
    res.setHeader("Allow","GET");
    return json(res,405,{ok:false,error:"Method not allowed"});
  }
  if(!process.env.DATABASE_URL)
    return json(res,500,{ok:false,error:"DATABASE_URL belum dikonfigurasi."});
  const raw=req.query?.sellerId;
  const sellerId=raw===undefined||raw===""?null:Number(raw);
  if(sellerId!==null&&(!Number.isSafeInteger(sellerId)||sellerId<=0))
    return json(res,400,{ok:false,error:"ID penjual tidak valid."});
  try{
    const sql=neon(process.env.DATABASE_URL);
    if(sellerId===null){
      const sellers=await sql`
        select id,nama,wilayah,cabang_id
        from penjual_keliling
        where aktif=true
        order by nama
      `;
      return json(res,200,{ok:true,source:"neon",sellers});
    }
    const sellers=await sql`
      select id,nama,wilayah,cabang_id
      from penjual_keliling
      where id=${sellerId} and aktif=true
      limit 1
    `;
    if(!sellers.length)return json(res,404,{ok:false,error:"Penjual tidak ditemukan atau tidak aktif."});
    const products=await sql`
      select p.id,p.nama,p.kategori,p.emoji,p.foto,p.satuan,
        s.stok as stock,coalesce(s.harga_jual,p.harga) as harga,
        coalesce(s.harga_modal,p.modal) as modal,
        p.paket5k_aktif,p.paket5k_satuan
      from stok_penjual_keliling s
      join produk p on p.id=s.produk_id and p.aktif=true
      where s.penjual_id=${sellerId} and s.stok>0
      order by p.nama
    `;
    const locations=await sql`
      select latitude,longitude,aktif,updated_at
      from lokasi_penjual_keliling
      where penjual_id=${sellerId}
      limit 1
    `;
    return json(res,200,{ok:true,source:"neon",seller:sellers[0],products,location:locations[0]||null});
  }catch(error){
    console.error("Neon seller catalog failed:",error);
    return json(res,500,{ok:false,error:"Gagal membaca data penjual keliling dari Neon."});
  }
}
