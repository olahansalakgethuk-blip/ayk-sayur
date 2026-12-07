import { neon } from "@neondatabase/serverless";
import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";

const json=(res,status,body)=>{res.status(status).setHeader("Content-Type","application/json");res.setHeader("Cache-Control","no-store");return res.end(JSON.stringify(body));};
const b64=v=>Buffer.from(v).toString("base64url");
const hashPassword=password=>{
  const salt=Buffer.from(Array.from({length:16},()=>Math.floor(Math.random()*256)));
  const derived=scryptSync(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});
  return "scrypt$16384$8$1$"+salt.toString("hex")+"$"+derived.toString("hex");
};
const checkPassword=(password,stored)=>{
  const p=String(stored||"").split("$");
  if(p.length!==6||p[0]!=="scrypt"||p[1]!=="16384"||p[2]!=="8"||p[3]!=="1")return false;
  const salt=Buffer.from(p[4],"hex"),expected=Buffer.from(p[5],"hex");
  if(salt.length!==16||expected.length!==64)return false;
  const actual=scryptSync(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});
  return timingSafeEqual(actual,expected);
};
export default async function handler(req,res){
  if(req.method!=="POST"){res.setHeader("Allow","POST");return json(res,405,{ok:false,error:"Method not allowed"});}
  const {DATABASE_URL,AYK_SELLER_SESSION_SECRET}=process.env;
  if(!DATABASE_URL||!AYK_SELLER_SESSION_SECRET)return json(res,503,{ok:false,error:"Layanan login penjual belum dikonfigurasi di Preview."});
  const {username,password}=req.body||{};
  if(typeof username!=="string"||!username.trim()||username.trim().length>100||typeof password!=="string"||password.length<6||password.length>256)
    return json(res,400,{ok:false,error:"Username wajib diisi dan password minimal 6 karakter."});
  try{
    const sql=neon(DATABASE_URL),key=username.trim().toLocaleLowerCase("id-ID");
    const rows=await sql`select id,nama,username,password_hash,aktif from penjual_keliling where lower(trim(username))=${key} limit 1`;
    const seller=rows[0];
    if(!seller||seller.aktif!==true||!checkPassword(password,seller.password_hash))
      return json(res,401,{ok:false,error:"Username atau password salah, atau akun tidak aktif."});
    const now=Math.floor(Date.now()/1000);
    const head=b64(JSON.stringify({alg:"HS256",typ:"JWT"}));
    const body=b64(JSON.stringify({sub:String(seller.id),name:String(seller.nama||"Penjual Keliling").slice(0,80),iat:now,exp:now+43200,aud:"ayk-keliling"}));
    const unsigned=head+"."+body;
    const signature=createHmac("sha256",AYK_SELLER_SESSION_SECRET).update(unsigned).digest("base64url");
    return json(res,200,{ok:true,token:unsigned+"."+signature,seller:{id:seller.id,nama:seller.nama||"Penjual Keliling"}});
  }catch(e){console.error("Neon seller login failed:",e);return json(res,500,{ok:false,error:"Server gagal memproses login penjual."});}
}
