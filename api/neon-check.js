import { neon } from "@neondatabase/serverless";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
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
 const {DATABASE_URL,AYK_ADMIN_PASSWORD_HASH,AYK_ADMIN_SESSION_SECRET}=process.env;
 if(!DATABASE_URL)return json(res,503,{ok:false,error:"DATABASE_URL belum dikonfigurasi di Preview."});
 if(req.method==="GET"){
  try{
   const sql=neon(DATABASE_URL);
   if(req.headers.authorization){
    if(!verifyAdmin(req))return json(res,401,{ok:false,error:"Sesi Admin Pusat tidak valid. Silakan login kembali."});
    const [sellers,locations]=await Promise.all([
     sql`select id,nama,whatsapp,username,wilayah,cabang_id,aktif,created_at from penjual_keliling order by id`,
     sql`select penjual_id,latitude,longitude,aktif,updated_at from lokasi_penjual_keliling where aktif=true`
    ]);
    return json(res,200,{ok:true,sellers,locations});
   }
   const rows=await sql`select current_database() as database,now() as server_time`;
   return json(res,200,{ok:true,database:rows[0]?.database||null,message:"Koneksi Neon berhasil."});
  }catch(e){console.error("Neon check/admin list failed:",e);return json(res,500,{ok:false,error:"Pemeriksaan Neon atau daftar penjual gagal."});}
 }
 if(req.method!=="POST"){res.setHeader("Allow","GET, POST");return json(res,405,{ok:false,error:"Method not allowed"});}
 const b=req.body||{};
 if(b.action){
  if(!verifyAdmin(req))return json(res,401,{ok:false,error:"Sesi Admin Pusat tidak valid. Silakan login kembali."});
  const sql=neon(DATABASE_URL),action=String(b.action);
  if(action==="update"){
   const id=Number(b.id),wilayah=String(b.wilayah||"").trim();
   if(!Number.isSafeInteger(id)||id<=0||wilayah.length>120)return json(res,400,{ok:false,error:"Data wilayah tidak valid."});
   try{const rows=await sql`update penjual_keliling set wilayah=${wilayah} where id=${id} returning id,nama,wilayah,cabang_id,aktif`;return rows.length?json(res,200,{ok:true,seller:rows[0]}):json(res,404,{ok:false,error:"Penjual tidak ditemukan."});}
   catch(e){console.error("Update Neon seller region failed:",e);return json(res,500,{ok:false,error:"Gagal mengubah wilayah penjual."});}
  }
  if(action==="toggle"){
   const id=Number(b.id),aktif=b.aktif===true;
   if(!Number.isSafeInteger(id)||id<=0)return json(res,400,{ok:false,error:"ID penjual tidak valid."});
   try{const rows=await sql`update penjual_keliling set aktif=${aktif} where id=${id} returning id,nama,wilayah,cabang_id,aktif`;return rows.length?json(res,200,{ok:true,seller:rows[0]}):json(res,404,{ok:false,error:"Penjual tidak ditemukan."});}
   catch(e){console.error("Toggle Neon seller failed:",e);return json(res,500,{ok:false,error:"Gagal mengubah status penjual."});}
  }
  if(action==="create"){
   const nama=String(b.nama||"").trim(),username=String(b.username||"").trim(),password=String(b.password||""),whatsapp=String(b.whatsapp||"").trim(),wilayah=String(b.wilayah||"").trim(),cabangId=String(b.cabang_id||"pusat");
   const usernameValid=/^[a-zA-Z0-9_.-]+$/.test(username)||/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$/.test(username);\n   if(!nama||nama.length>120||!username||username.length>100||!usernameValid)return json(res,400,{ok:false,error:"Username harus berupa nama pengguna tanpa spasi atau alamat email yang valid."});\n   if(password.length<6||password.length>256)return json(res,400,{ok:false,error:"Password penjual minimal 6 karakter."});\n   if(whatsapp.length>30||wilayah.length>120)return json(res,400,{ok:false,error:"Nomor WhatsApp atau wilayah terlalu panjang."});
   try{
    const branch=await sql`select id from cabang where id=${cabangId} and aktif=true limit 1`;
    if(!branch.length)return json(res,400,{ok:false,error:"Cabang tidak ditemukan atau tidak aktif."});
    const salt=randomBytes(16),derived=scryptSync(password,salt,64,{N:16384,r:8,p:1,maxmem:64*1024*1024});
    const passwordHash="scrypt$16384$8$1$"+salt.toString("hex")+"$"+derived.toString("hex");
    const rows=await sql`insert into penjual_keliling(nama,whatsapp,username,password_hash,wilayah,cabang_id,aktif) values(${nama},${whatsapp},${username},${passwordHash},${wilayah},${cabangId},true) returning id,nama,username,wilayah,cabang_id,aktif`;
    return json(res,201,{ok:true,seller:rows[0]});
   }catch(e){if(String(e?.code)==="23505")return json(res,409,{ok:false,error:"Username sudah digunakan."});console.error("Create Neon seller failed:",e);return json(res,500,{ok:false,error:"Gagal membuat akun penjual di Neon."});}
  }
  return json(res,400,{ok:false,error:"Perintah Admin Pusat tidak dikenal."});
 }
 if(!AYK_ADMIN_PASSWORD_HASH||!AYK_ADMIN_SESSION_SECRET)return json(res,503,{ok:false,error:"Layanan login Admin Pusat belum dikonfigurasi di Preview."});
 const password=b.password;
 if(typeof password!=="string"||!password||password.length>256)return json(res,400,{ok:false,error:"Password wajib diisi."});
 try{
  const parts=AYK_ADMIN_PASSWORD_HASH.split("$");
  if(parts.length!==6||parts[0]!=="scrypt")throw new Error("Invalid password hash configuration");
  const N=Number(parts[1]),r=Number(parts[2]),p=Number(parts[3]),salt=Buffer.from(parts[4],"hex"),expected=Buffer.from(parts[5],"hex");
  if(N!==16384||r!==8||p!==1||salt.length!==16||expected.length!==64)throw new Error("Invalid password hash parameters");
  const actual=scryptSync(password,salt,64,{N,r,p,maxmem:64*1024*1024});
  if(!timingSafeEqual(actual,expected))return json(res,401,{ok:false,error:"Password Admin Pusat salah."});
  const b64=v=>Buffer.from(v).toString("base64url"),now=Math.floor(Date.now()/1000);
  const head=b64(JSON.stringify({alg:"HS256",typ:"JWT"})),body=b64(JSON.stringify({sub:"admin-pusat",role:"admin",iat:now,exp:now+28800,aud:"ayk-admin"})),unsigned=head+"."+body;
  const signature=createHmac("sha256",AYK_ADMIN_SESSION_SECRET).update(unsigned).digest("base64url");
  return json(res,200,{ok:true,token:unsigned+"."+signature,expiresIn:28800});
 }catch(e){console.error("Neon Admin Pusat login failed:",e);return json(res,503,{ok:false,error:"Verifikasi login Admin Pusat gagal di server."});}
}
