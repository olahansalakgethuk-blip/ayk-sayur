import { neon } from "@neondatabase/serverless";
import { createHmac,timingSafeEqual } from "node:crypto";
const json=(res,status,body)=>{res.status(status).setHeader("Content-Type","application/json");res.setHeader("Cache-Control","no-store");return res.end(JSON.stringify(body));};
function sellerFrom(req){const secret=process.env.AYK_SELLER_SESSION_SECRET;if(!secret)return null;const t=String(req.headers.authorization||"").replace(/^Bearer\\s+/i,"").split(".");if(t.length!==3)return null;const a=Buffer.from(createHmac("sha256",secret).update(t[0]+"."+t[1]).digest("base64url")),b=Buffer.from(t[2]);if(a.length!==b.length||!timingSafeEqual(a,b))return null;try{const p=JSON.parse(Buffer.from(t[1],"base64url").toString("utf8"));return p.aud==="ayk-keliling"&&p.exp>Math.floor(Date.now()/1000)?p:null;}catch{return null;}}
export default async function handler(req,res){
 if(req.method!=="GET"){res.setHeader("Allow","GET");return json(res,405,{ok:false,error:"Method not allowed"});}
 if(!process.env.DATABASE_URL)return json(res,503,{ok:false,error:"Database Neon belum dikonfigurasi."});
 const seller=sellerFrom(req);if(!seller)return json(res,401,{ok:false,error:"Sesi penjual tidak valid."});
 const id=Number(seller.sub);if(!Number.isSafeInteger(id)||id<=0)return json(res,401,{ok:false,error:"ID penjual tidak valid."});
 const kind=String(req.query?.kind||"all");
 try{
  const sql=neon(process.env.DATABASE_URL),active=await sql`select id from penjual_keliling where id=${id} and aktif=true limit 1`;
  if(!active.length)return json(res,403,{ok:false,error:"Akun penjual tidak aktif."});
  if(kind==="stock"){const rows=await sql`select penjual_id,produk_id,stok,harga_jual,harga_modal from stok_penjual_keliling where penjual_id=${id} order by produk_id`;return json(res,200,{ok:true,data:rows});}
  if(kind==="orders"){const rows=await sql`select id,nama_pelanggan,whatsapp,alamat,latitude,longitude,subtotal,ongkir,zona,total,profit,metode_pembayaran,status,items,created_at from pesanan where penjual_keliling_id=${id} order by created_at desc limit 200`;return json(res,200,{ok:true,data:rows});}
  if(kind==="transactions"){const rows=await sql`select id,penjual_id,produk_id,jumlah,harga,total,keuntungan,pembayaran,cabang_id,cabang_nama,created_at from transaksi_penjual_keliling where penjual_id=${id} order by created_at desc limit 200`;return json(res,200,{ok:true,data:rows});}
  if(kind==="reports"){const rows=await sql`select id,tanggal,status,items,total_omzet,total_modal,keuntungan_kotor,keuntungan_bersih,catatan_penjual,created_at from laporan_harian_keliling where penjual_id=${id} order by tanggal desc limit 90`;return json(res,200,{ok:true,data:rows});}
  const [stock,orders,transactions,reports]=await Promise.all([
   sql`select penjual_id,produk_id,stok,harga_jual,harga_modal from stok_penjual_keliling where penjual_id=${id} order by produk_id`,
   sql`select id,nama_pelanggan,whatsapp,alamat,latitude,longitude,subtotal,ongkir,zona,total,profit,metode_pembayaran,status,items,created_at from pesanan where penjual_keliling_id=${id} order by created_at desc limit 200`,
   sql`select id,produk_id,jumlah,harga,total,keuntungan,pembayaran,cabang_id,cabang_nama,created_at from transaksi_penjual_keliling where penjual_id=${id} order by created_at desc limit 200`,
   sql`select id,tanggal,status,items,total_omzet,total_modal,keuntungan_kotor,keuntungan_bersih,catatan_penjual,created_at from laporan_harian_keliling where penjual_id=${id} order by tanggal desc limit 90`
  ]);
  return json(res,200,{ok:true,stock,orders,transactions,reports});
 }catch(e){console.error("Neon seller data failed:",e);return json(res,500,{ok:false,error:"Gagal membaca data penjual dari Neon."});}
}
