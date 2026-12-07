import { neon } from "@neondatabase/serverless";
import { createHmac, timingSafeEqual } from "node:crypto";
const json=(res,status,body)=>{res.status(status).setHeader("Content-Type","application/json");res.setHeader("Cache-Control","no-store");return res.end(JSON.stringify(body));};
function verify(req){
  const secret=process.env.AYK_SELLER_SESSION_SECRET;if(!secret)return null;
  const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,""),parts=token.split(".");
  if(parts.length!==3)return null;
  const expected=Buffer.from(createHmac("sha256",secret).update(parts[0]+"."+parts[1]).digest("base64url")),actual=Buffer.from(parts[2]);
  if(expected.length!==actual.length||!timingSafeEqual(expected,actual))return null;
  try{const p=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));if(p.aud!=="ayk-keliling"||!p.sub||!Number.isSafeInteger(Number(p.sub))||!Number.isFinite(p.exp)||p.exp<=Math.floor(Date.now()/1000))return null;return p;}catch{return null;}
}
export default async function handler(req,res){
  if(!["GET","POST"].includes(req.method)){res.setHeader("Allow","GET, POST");return json(res,405,{ok:false,error:"Method not allowed"});}
  if(!process.env.DATABASE_URL)return json(res,503,{ok:false,error:"Database Neon belum dikonfigurasi."});
  const seller=verify(req);if(!seller)return json(res,401,{ok:false,error:"Sesi penjual tidak valid atau kedaluwarsa. Silakan login kembali."});
  const sellerId=Number(seller.sub),body=req.body||{},sql=neon(process.env.DATABASE_URL);
  try{
    const active=await sql`select id,cabang_id from penjual_keliling where id=${sellerId} and aktif=true limit 1`;
    if(!active.length)return json(res,403,{ok:false,error:"Akun penjual sudah tidak aktif."});
    const sellerInfo=active[0];
    if(req.method==="GET"){
      const kind=String(req.query?.kind||"all");
      if(kind==="stock"){const rows=await sql`select penjual_id,produk_id,stok,harga_jual,harga_modal from stok_penjual_keliling where penjual_id=${sellerId} order by produk_id`;return json(res,200,{ok:true,data:rows});}
      if(kind==="orders"){const rows=await sql`select id,nama_pelanggan,whatsapp,alamat,latitude,longitude,subtotal,ongkir,zona,total,profit,metode_pembayaran,status,items,created_at from pesanan where penjual_keliling_id=${sellerId} order by created_at desc limit 200`;return json(res,200,{ok:true,data:rows});}
      if(kind==="transactions"){const rows=await sql`select id,penjual_id,produk_id,jumlah,harga,total,keuntungan,pembayaran,cabang_id,cabang_nama,created_at from transaksi_penjual_keliling where penjual_id=${sellerId} order by created_at desc limit 200`;return json(res,200,{ok:true,data:rows});}
      if(kind==="reports"){const rows=await sql`select id,tanggal,status,items,total_omzet,total_modal,keuntungan_kotor,keuntungan_bersih,catatan_penjual,created_at from laporan_harian_keliling where penjual_id=${sellerId} order by tanggal desc limit 90`;return json(res,200,{ok:true,data:rows});}
      const [stock,orders,transactions,reports]=await Promise.all([
        sql`select penjual_id,produk_id,stok,harga_jual,harga_modal from stok_penjual_keliling where penjual_id=${sellerId} order by produk_id`,
        sql`select id,nama_pelanggan,whatsapp,alamat,latitude,longitude,subtotal,ongkir,zona,total,profit,metode_pembayaran,status,items,created_at from pesanan where penjual_keliling_id=${sellerId} order by created_at desc limit 200`,
        sql`select id,produk_id,jumlah,harga,total,keuntungan,pembayaran,cabang_id,cabang_nama,created_at from transaksi_penjual_keliling where penjual_id=${sellerId} order by created_at desc limit 200`,
        sql`select id,tanggal,status,items,total_omzet,total_modal,keuntungan_kotor,keuntungan_bersih,catatan_penjual,created_at from laporan_harian_keliling where penjual_id=${sellerId} order by tanggal desc limit 90`
      ]);
      return json(res,200,{ok:true,stock,orders,transactions,reports});
    }
    const {action,items,latitude,longitude}=body;
    if(action==="save-stock"){
      if(!Array.isArray(items)||items.length>300)return json(res,400,{ok:false,error:"Data stok tidak valid."});
      const rows=items.map(x=>({id:Number(x.produk_id),stok:Number(x.stok),harga:Number(x.harga_jual)}));
      if(rows.some(x=>!Number.isSafeInteger(x.id)||x.id<=0||!Number.isFinite(x.stok)||x.stok<0||!Number.isFinite(x.harga)||x.harga<0||(x.stok>0&&x.harga<=0))||new Set(rows.map(x=>x.id)).size!==rows.length)
        return json(res,400,{ok:false,error:"Ada nilai stok atau harga yang tidak valid."});
      for(const x of rows)await sql`insert into stok_penjual_keliling(penjual_id,produk_id,stok,harga_jual) values(${sellerId},${x.id},${x.stok},${x.harga}) on conflict(penjual_id,produk_id) do update set stok=excluded.stok,harga_jual=excluded.harga_jual`;
      return json(res,200,{ok:true});
    }
    if(action==="location"){
      const lat=Number(latitude),lng=Number(longitude);
      if(!Number.isFinite(lat)||lat < -90||lat>90||!Number.isFinite(lng)||lng < -180||lng>180)return json(res,400,{ok:false,error:"Koordinat GPS tidak valid."});
      await sql`insert into lokasi_penjual_keliling(penjual_id,latitude,longitude,aktif,updated_at) values(${sellerId},${lat},${lng},true,now()) on conflict(penjual_id) do update set latitude=excluded.latitude,longitude=excluded.longitude,aktif=true,updated_at=now()`;
      if(body.history===true)await sql`insert into riwayat_lokasi_penjual_keliling(penjual_id,latitude,longitude) values(${sellerId},${lat},${lng})`;
      return json(res,200,{ok:true});
    }
    if(action==="offline"){
      await sql`update lokasi_penjual_keliling set aktif=false,updated_at=now() where penjual_id=${sellerId}`;
      return json(res,200,{ok:true});
    }
    if(action==="seller-sale"){
      const productId=Number(body.productId),qty=Number(body.qty),raw=String(body.payment||"");
      const payment=({CASH:"Tunai",TRANSFER:"Transfer",QRIS:"QRIS",Tunai:"Tunai",Transfer:"Transfer",COD:"COD"})[raw];
      if(!Number.isSafeInteger(productId)||productId<=0||!Number.isFinite(qty)||qty<=0||qty>10000||!payment)return json(res,400,{ok:false,error:"Data transaksi tidak valid."});
      const result=await sql`select ayk_seller_sale(${sellerId},${productId},${qty},${payment}) as result`;
      return json(res,200,result[0]?.result||{ok:true});
    }
    if(action==="cancel-order"){
      const orderId=String(body.orderId||"");if(!orderId||orderId.length>100)return json(res,400,{ok:false,error:"Nomor pesanan tidak valid."});
      const result=await sql`select ayk_cancel_keliling_order(${sellerId},${orderId}) as result`;
      return json(res,200,result[0]?.result||{ok:true});
    }
    if(action==="order-status"){
      const orderId=String(body.orderId||""),status=String(body.status||"");
      if(!orderId||orderId.length>100||!["Sedang diproses","Siap diantar","Sedang diantar","Selesai"].includes(status))return json(res,400,{ok:false,error:"Status pesanan tidak valid."});
      const result=await sql`select ayk_set_keliling_order_status(${sellerId},${orderId},${status}) as result`;
      return json(res,200,result[0]?.result||{ok:true});
    }
    if(action==="save-opening-stock"||action==="submit-daily-report"){
      const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
      if(!Array.isArray(items)||items.length<1||items.length>300)return json(res,400,{ok:false,error:"Daftar produk stok tidak valid."});
      const clean=items.map(x=>({produk_id:Number(x.produk_id),nama:String(x.nama||"Produk").slice(0,120),stok_awal:Number(x.stok_awal),terjual:Number(x.terjual||0),kembali:Number(x.kembali||0),busuk:Number(x.busuk||0),hilang:Number(x.hilang||0),harga_jual:Number(x.harga_jual),harga_modal:Number(x.harga_modal||0)}));
      if(clean.some(x=>!Number.isSafeInteger(x.produk_id)||x.produk_id<=0||[x.stok_awal,x.terjual,x.kembali,x.busuk,x.hilang,x.harga_jual,x.harga_modal].some(n=>!Number.isFinite(n)||n<0)||x.harga_jual<=0)||new Set(clean.map(x=>x.produk_id)).size!==clean.length)return json(res,400,{ok:false,error:"Ada jumlah stok atau harga yang tidak valid."});
      const found=await sql`select id,status,items from laporan_harian_keliling where penjual_id=${sellerId} and tanggal=${today}::date limit 1`;
      const existing=found[0];
      if(action==="save-opening-stock"){
        if(existing&&existing.status!=="draft"&&existing.status!=="ditolak")return json(res,409,{ok:false,error:"Laporan hari ini sudah dikirim dan tidak dapat diubah."});
        const draft=clean.map(x=>({...x,terjual:0,kembali:0,busuk:0,hilang:0}));
        if(existing)await sql`update laporan_harian_keliling set status='draft',items=${JSON.stringify(draft)}::jsonb,total_omzet=0,total_modal=0,keuntungan_kotor=0 where id=${existing.id}`;
        else await sql`insert into laporan_harian_keliling(penjual_id,cabang_id,tanggal,status,items,total_omzet,total_modal,keuntungan_kotor) values(${sellerId},${sellerInfo.cabang_id||"pusat"},${today}::date,'draft',${JSON.stringify(draft)}::jsonb,0,0,0)`;
        return json(res,200,{ok:true,tanggal:today});
      }
      if(!existing||existing.status!=="draft")return json(res,409,{ok:false,error:"Catat stok awal terlebih dahulu atau laporan sudah dikirim."});
      const awal=Array.isArray(existing.items)?existing.items:JSON.parse(existing.items||"[]"),byId=new Map(clean.map(x=>[String(x.produk_id),x]));
      if(awal.length!==clean.length||awal.some(a=>!byId.has(String(a.produk_id))))return json(res,400,{ok:false,error:"Daftar produk harus sama dengan stok awal."});
      for(const a of awal){const x=byId.get(String(a.produk_id));if(Math.abs(x.stok_awal-Number(a.stok_awal))>1e-6)return json(res,400,{ok:false,error:"Stok awal tidak boleh berubah saat tutup jualan."});if(Math.abs(x.terjual+x.kembali+x.busuk+x.hilang-x.stok_awal)>1e-6)return json(res,400,{ok:false,error:"Jumlah terjual + kembali + busuk + hilang harus sama dengan stok awal untuk "+x.nama+"."});}
      const omzet=clean.reduce((n,x)=>n+x.terjual*x.harga_jual,0),modal=clean.reduce((n,x)=>n+x.terjual*x.harga_modal,0);
      await sql`update laporan_harian_keliling set status='menunggu_cabang',items=${JSON.stringify(clean)}::jsonb,total_omzet=${omzet},total_modal=${modal},keuntungan_kotor=${omzet-modal},keuntungan_bersih=null,catatan_penjual=${String(body.catatan||"").slice(0,1000)} where id=${existing.id} and status='draft'`;
      return json(res,200,{ok:true,id:existing.id,total_omzet:omzet,keuntungan_kotor:omzet-modal});
    }
    return json(res,400,{ok:false,error:"Perintah tidak dikenal."});
  }catch(e){console.error("Neon seller action failed:",e);return json(res,500,{ok:false,error:String(e?.message||"Gagal menyimpan data penjual.").slice(0,220)});}
}
