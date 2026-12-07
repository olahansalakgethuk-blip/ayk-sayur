import { neon } from "@neondatabase/serverless";
import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
const json=(res,status,body)=>{res.status(status).setHeader("Content-Type","application/json");res.setHeader("Cache-Control","no-store");return res.end(JSON.stringify(body));};
function verifyAdmin(req){
 const secret=process.env.AYK_ADMIN_SESSION_SECRET;if(!secret)return false;
 const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,""),p=token.split(".");
 if(p.length!==3)return false;
 const a=Buffer.from(createHmac("sha256",secret).update(p[0]+"."+p[1]).digest("base64url")),b=Buffer.from(p[2]);
 if(a.length!==b.length||!timingSafeEqual(a,b))return false;
 try{const x=JSON.parse(Buffer.from(p[1],"base64url").toString("utf8"));return x.aud==="ayk-admin"&&x.role==="admin"&&x.sub==="admin-pusat"&&x.exp>Math.floor(Date.now()/1000);}catch{return false;}
}
export default async function handler(req,res){
 if(!["GET","POST"].includes(req.method)){res.setHeader("Allow","GET, POST");return json(res,405,{ok:false,error:"Method not allowed"});}
 if(!verifyAdmin(req))return json(res,401,{ok:false,error:"Sesi Admin Pusat tidak valid. Silakan login kembali."});
 if(!process.env.DATABASE_URL)return json(res,503,{ok:false,error:"Database Neon belum dikonfigurasi."});
 const sql=neon(process.env.DATABASE_URL);
 if(req.method==="GET"){
  try{
   const [sellers,locations]=await Promise.all([
    sql`select id,nama,whatsapp,username,wilayah,cabang_id,aktif,created_at from penjual_keliling order by id`,
    sql`select penjual_id,latitude,longitude,aktif,updated_at from lokasi_penjual_keliling where aktif=true`
   ]);
   return json(res,200,{ok:true,sellers,locations});
  }catch(e){console.error("List Neon sellers failed:",e);return json(res,500,{ok:false,error:"Gagal membaca daftar penjual Neon."});}
 }
 const b=req.body||{},action=String(b.action||"create");
 if(action==="update"){
  const id=Number(b.id),wilayah=String(b.wilayah||"").trim();
  if(!Number.isSafeInteger(id)||id<=0||wilayah.length>120)return json(res,400,{ok:false,error:"Data wilayah tidak valid."});
  try{const rows=await sql`update penjual_keliling set wilayah=${wilayah} where id=${id} returning id,nama,wilayah,cabang_id,aktif`;return rows.length?json(res,200,{ok:true,seller:rows[0]}):json(res,404,{ok:false,error:"Penjual tidak ditemukan."});}
  catch(e){console.error("Update seller region failed:",e);return json(res,500,{ok:false,error:"Gagal mengubah wilayah penjual."});}
 }
 if(action==="toggle"){
  const id=Number(b.id),aktif=b.aktif===true;
  if(!Number.isSafeInteger(id)||id<=0)return json(res,400,{ok:false,error:"ID penjual tidak valid."});
  try{const rows=await sql`update penjual_keliling set aktif=${aktif} where id=${id} returning id,nama,wilayah,cabang_id,aktif`;return rows.length?json(res,200,{ok:true,seller:rows[0]}):json(res,404,{ok:false,error:"Penjual tidak ditemukan."});}
  catch(e){console.error("Toggle seller failed:",e);return json(res,500,{ok:false,error:"Gagal mengubah status penjual."});}
 }
 if(action!=="create")return json(res,400,{ok:false,error:"Perintah admin tidak dikenal."});
 const nama=String(b.nama||"").trim(),username=String(b.username||"").trim(),password=String(b.password||""),whatsapp=String(b.whatsapp||"").trim(),wilayah=String(b.wilayah||"").trim(),cabangId=String(b.cabang_id||"pusat");
 if(!nama||nama.length>120||!username||username.length>100||!/^[a-zA-Z0-9_.-]+$/.test(username)||password.length<6||password.length>256||whatsapp.length>30||wilayah.length>120)return json(res,400,{ok:false,error:"Nama, username, password minimal 6 karakter, atau data lainnya tidak valid."});
 try{
  const branch=await sql`select id from cabang where id=${cabangId} and aktif=true limit 1`;
  if(!branch.length)return json(res,400,{ok:false,error:"Cabang tidak ditemukan atau tidak aktif."});
  const salt=Buffer.from(Array.from({length:16},()=>Math.floor(Math.random()*256))),derived=scryptSync(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});
  const passwordHash="scrypt$16384$8$1$"+salt.toString("hex")+"$"+derived.toString("hex");
  const rows=await sql`insert into penjual_keliling(nama,whatsapp,username,password_hash,wilayah,cabang_id,aktif) values(${nama},${whatsapp},${username},${passwordHash},${wilayah},${cabangId},true) returning id,nama,username,wilayah,cabang_id,aktif`;
  return json(res,201,{ok:true,seller:rows[0]});
 }catch(e){if(String(e?.code)==="23505")return json(res,409,{ok:false,error:"Username sudah digunakan."});console.error("Create Neon seller failed:",e);return json(res,500,{ok:false,error:"Gagal membuat akun penjual di Neon."});}
}
