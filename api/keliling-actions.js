import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "node:crypto";

const json=(res,status,body)=>{res.status(status).setHeader("Content-Type","application/json");res.setHeader("Cache-Control","no-store");return res.end(JSON.stringify(body));};
const sign=value=>createHmac("sha256",process.env.SUPABASE_SERVICE_ROLE_KEY).update(value).digest("base64url");

function verify(req){
  const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
  const parts=token.split(".");
  if(parts.length!==3)return null;
  const expected=Buffer.from(sign(parts[0]+"."+parts[1]));
  const actual=Buffer.from(parts[2]);
  if(expected.length!==actual.length || !timingSafeEqual(expected,actual))return null;
  try{
    const p=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
    if(p.aud!=="ayk-keliling" || !p.sub || !Number.isFinite(p.exp) || p.exp<=Math.floor(Date.now()/1000))return null;
    return p;
  }catch{return null;}
}

export default async function handler(req,res){
  if(req.method!=="POST"){res.setHeader("Allow","POST");return json(res,405,{error:"Method not allowed"});}
  if(!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)return json(res,500,{error:"Konfigurasi server belum lengkap."});
  const seller=verify(req);
  if(!seller)return json(res,401,{error:"Sesi penjual tidak valid atau kedaluwarsa. Silakan login kembali."});
  const {action,items,latitude,longitude}=req.body||{};
  const db=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  try{
    const {data:activeSeller,error:activeError}=await db.from("penjual_keliling").select("id,aktif").eq("id",Number(seller.sub)).maybeSingle();
    if(activeError)throw activeError;
    if(!activeSeller||activeSeller.aktif!==true)return json(res,403,{error:"Akun penjual sudah tidak aktif."});
    if(action==="save-stock"){
      if(!Array.isArray(items)||items.length>300)return json(res,400,{error:"Data stok tidak valid."});
      const rows=items.map(x=>({penjual_id:Number(seller.sub),produk_id:Number(x.produk_id),stok:Number(x.stok),harga_jual:Number(x.harga_jual)}));
      if(rows.some(x=>!Number.isSafeInteger(x.produk_id)||x.produk_id<=0||!Number.isFinite(x.stok)||x.stok<0||!Number.isFinite(x.harga_jual)||x.harga_jual<0||(x.stok>0&&x.harga_jual<=0)))
        return json(res,400,{error:"Ada nilai stok atau harga yang tidak valid."});
      const {error}=await db.from("stok_penjual_keliling").upsert(rows,{onConflict:"penjual_id,produk_id"});
      if(error)throw error;
      return json(res,200,{ok:true});
    }
    if(action==="location"){
      const lat=Number(latitude),lng=Number(longitude);
      if(!Number.isFinite(lat)||lat < -90||lat>90||!Number.isFinite(lng)||lng < -180||lng>180)
        return json(res,400,{error:"Koordinat GPS tidak valid."});
      const {error:upsertError}=await db.from("lokasi_penjual_keliling").upsert({
        penjual_id:Number(seller.sub),latitude:lat,longitude:lng,aktif:true,updated_at:new Date().toISOString()
      },{onConflict:"penjual_id"});
      if(upsertError)throw upsertError;
      if(req.body.history===true){
        const {error:historyError}=await db.from("riwayat_lokasi_penjual_keliling").insert({penjual_id:Number(seller.sub),latitude:lat,longitude:lng});
        if(historyError)throw historyError;
      }
      return json(res,200,{ok:true});
    }
    if(action==="offline"){
      const {error}=await db.from("lokasi_penjual_keliling").update({aktif:false,updated_at:new Date().toISOString()}).eq("penjual_id",Number(seller.sub));
      if(error)throw error;
      return json(res,200,{ok:true});
    }
    return json(res,400,{error:"Perintah tidak dikenal."});
  }catch(e){console.error("seller action",e);return json(res,500,{error:"Gagal menyimpan data penjual."});}
}
