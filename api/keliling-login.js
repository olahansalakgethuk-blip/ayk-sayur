import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";

const json = (res, status, body) => {
  res.status(status).setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  return res.end(JSON.stringify(body));
};
const b64 = value => Buffer.from(value).toString("base64url");
const sign = value => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY).update(value).digest("base64url");

export default async function handler(req, res) {
  if (req.method !== "POST") { res.setHeader("Allow","POST"); return json(res,405,{error:"Method not allowed"}); }
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return json(res,500,{error:"Konfigurasi server login belum lengkap."});
  const { username, password } = req.body || {};
  if (typeof username !== "string" || !username.trim() || username.length>100 || typeof password!=="string" || !password || password.length>256)
    return json(res,400,{error:"Username dan password wajib diisi."});
  try {
    const db=createClient(SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await db.from("penjual_keliling").select("id,nama,username,password,aktif").limit(500);
    if(error){console.error("seller login lookup",error);return json(res,500,{error:"Tidak dapat memeriksa akun penjual."});}
    const key=username.trim().toLocaleLowerCase("id-ID");
    const seller=(data||[]).find(x=>String(x.username||"").trim().toLocaleLowerCase("id-ID")===key);
    if(!seller || seller.aktif!==true || String(seller.password||"")!==password)
      return json(res,401,{error:"Username atau password salah, atau akun tidak aktif."});
    const now=Math.floor(Date.now()/1000);
    const head=b64(JSON.stringify({alg:"HS256",typ:"JWT"}));
    const body=b64(JSON.stringify({sub:String(seller.id),name:String(seller.nama||"Penjual Keliling").slice(0,80),iat:now,exp:now+43200,aud:"ayk-keliling"}));
    const unsigned=head+"."+body;
    const token=unsigned+"."+sign(unsigned);
    return json(res,200,{ok:true,token,seller:{id:seller.id,nama:seller.nama||"Penjual Keliling"}});
  } catch(e){console.error("seller login",e);return json(res,500,{error:"Server gagal memproses login penjual."});}
}
