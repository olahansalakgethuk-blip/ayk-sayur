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

function normalizeOrderPhone(value){
 let n=String(value||"").replace(/\D/g,"");
 if(n.startsWith("62"))n="0"+n.slice(2);
 return n;
}
function mapNeonOrder(o,buyer=false){
 const items=(Array.isArray(o.items)?o.items:[]).map(i=>{
  const item={id:i.id,name:i.name||i.nama,qty:Number(i.qty||i.jumlah||0),type:i.type||"normal",
   price:Number(i.price||0),package:i.package===true||i.type==="package",packageUnit:i.packageUnit||""};
  if(!buyer){item.cost=Number(i.cost||0);item.stockBefore=i.stockBefore;item.stockAfter=i.stockAfter;}
  return item;
 });
 return {
  id:o.id,date:o.created_at?new Date(o.created_at).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"}):"",
  name:o.nama_pelanggan,phone:o.whatsapp,address:o.alamat,
  subtotal:Number(o.subtotal||0),shipping:Number(o.ongkir||0),shippingZone:o.zona,
  total:Number(o.total||0),profit:buyer?undefined:Number(o.profit||0),items,
  payment:o.metode_pembayaran,status:o.status,proof:buyer?undefined:(o.bukti_pembayaran||""),
  branchId:o.cabang_id||"pusat",branchName:o.cabang_nama||"AYK SAYUR Pusat",
  latitude:o.latitude==null?null:Number(o.latitude),longitude:o.longitude==null?null:Number(o.longitude),
  courierId:o.kurir_id||null,courierName:o.kurir_nama||"",courierStatus:o.status_kurir||"menunggu_kurir",
  sellerId:o.penjual_keliling_id||null,sellerName:o.penjual_keliling_nama||""
 };
}

export default async function handler(req,res){
 const {DATABASE_URL,AYK_ADMIN_PASSWORD_HASH,AYK_ADMIN_SESSION_SECRET}=process.env;
 if(!DATABASE_URL)return json(res,503,{ok:false,error:"DATABASE_URL belum dikonfigurasi di Preview."});
 if(req.method==="GET"){
  const kind=String(req.query?.kind||"");
  try{
   const sql=neon(DATABASE_URL);
   if(kind==="orders-admin"){
    if(!verifyAdmin(req))return json(res,401,{ok:false,error:"Sesi Admin Pusat tidak valid. Silakan login kembali."});
    const rows=await sql`select p.* from pesanan p where p.penjual_keliling_id is null order by p.created_at desc limit 200`;
    return json(res,200,{ok:true,orders:rows.map(o=>mapNeonOrder(o))});
   }
   if(kind==="orders-buyer"){
    const phone=normalizeOrderPhone(req.query?.phone);
    if(phone.length<6)return json(res,400,{ok:false,error:"Nomor WhatsApp tidak valid."});
    const rows=await sql`select p.*,pk.nama as penjual_keliling_nama
      from pesanan p left join penjual_keliling pk on pk.id=p.penjual_keliling_id
      where (case when left(regexp_replace(coalesce(p.whatsapp,''),'\\D','','g'),2)='62'
       then '0'||substr(regexp_replace(coalesce(p.whatsapp,''),'\\D','','g'),3)
       else regexp_replace(coalesce(p.whatsapp,''),'\\D','','g') end)=${phone}
      order by p.created_at desc limit 20`;
    return json(res,200,{ok:true,orders:rows.map(o=>mapNeonOrder(o,true))});
   }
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
  }catch(e){console.error("Neon check/admin/order read failed:",e);return json(res,500,{ok:false,error:"Pemeriksaan Neon atau pembacaan pesanan gagal."});}
 }

 if(req.method!=="POST"){res.setHeader("Allow","GET, POST");return json(res,405,{ok:false,error:"Method not allowed"});}
 const b=req.body||{},action=String(b.action||"");
 if(action==="order-checkout"){
  const name=String(b.name||"").trim(),phone=String(b.phone||"").trim(),address=String(b.address||"").trim();
  const branchId=String(b.branchId||"pusat").trim(),payment=String(b.payment||"").toUpperCase(),shipping=Number(b.shipping);
  const latitude=b.latitude==null||b.latitude===""?null:Number(b.latitude),longitude=b.longitude==null||b.longitude===""?null:Number(b.longitude);
  const items=Array.isArray(b.items)?b.items.map(x=>({id:Number(x.id),qty:Number(x.qty),type:String(x.type||"normal")})):[];
  const proof=String(b.proof||"");
  if(!name||name.length>120||phone.length<6||phone.length>30||!address||address.length>500||
   !branchId||branchId.length>120||!Number.isFinite(shipping)||shipping<0||shipping>1000000||
   !["COD","TRANSFER","QRIS"].includes(payment)||items.length<1||items.length>50||
   items.some(x=>!Number.isSafeInteger(x.id)||x.id<=0||!Number.isFinite(x.qty)||x.qty<=0||x.qty>10000||!["normal","package"].includes(x.type))||
   (latitude!==null&&(!Number.isFinite(latitude)||latitude < -90||latitude>90))||
   (longitude!==null&&(!Number.isFinite(longitude)||longitude < -180||longitude>180))||
   proof.length>2000||(payment!=="COD"&&!proof))
   return json(res,400,{ok:false,error:"Data checkout tidak valid atau bukti pembayaran belum diunggah."});
  try{
   const sql=neon(DATABASE_URL),orderId="AYK-"+Date.now()+"-"+randomBytes(3).toString("hex").toUpperCase();
   const result=await sql`select public.ayk_checkout_regular_order(
    ${orderId},${name},${phone},${address},${latitude},${longitude},
    ${branchId},${shipping},${String(b.zone||"z1").slice(0,40)},
    ${payment},${proof},${JSON.stringify(items)}::jsonb
   ) as result`;
   const data=result[0]?.result||{};
   const order={
    id:data.order_id||orderId,date:new Date().toLocaleString("id-ID",{timeZone:"Asia/Jakarta"}),
    name,phone,address,subtotal:Number(data.subtotal||0),shipping:Number(data.ongkir||0),
    shippingZone:String(b.zone||"z1"),total:Number(data.total||0),profit:Number(data.profit||0),
    items:Array.isArray(data.items)?data.items:[],payment,status:data.status||"Menunggu diproses",
    proof,branchId:data.cabang_id||branchId,branchName:data.cabang_nama||String(b.branchName||"AYK SAYUR Pusat"),
    latitude,longitude,courierId:null,courierName:"",courierStatus:"menunggu_kurir"
   };
   return json(res,200,{ok:true,order});
  }catch(e){console.error("Neon regular checkout failed:",e);const m=String(e?.message||"");return json(res,400,{ok:false,error:/Stok|Harga|Produk|Cabang|Paket|Data|checkout/i.test(m)?m:"Pesanan gagal disimpan ke Neon. Periksa koneksi lalu coba lagi."});}
 }
 if(action==="order-cancel"){
  const orderId=String(b.orderId||"").trim(),phone=normalizeOrderPhone(b.phone);
  if(!orderId||orderId.length>120||phone.length<6)return json(res,400,{ok:false,error:"Nomor pesanan atau WhatsApp tidak valid."});
  try{const sql=neon(DATABASE_URL);const result=await sql`select public.ayk_cancel_regular_order(${orderId},${phone},false) as result`;return json(res,200,result[0]?.result||{ok:true});}
  catch(e){console.error("Neon buyer cancellation failed:",e);return json(res,400,{ok:false,error:String(e?.message||"Pesanan gagal dibatalkan.")});}
 }
 if(action==="order-status"){
  if(!verifyAdmin(req))return json(res,401,{ok:false,error:"Sesi Admin Pusat tidak valid. Silakan login kembali."});
  const orderId=String(b.orderId||"").trim(),status=String(b.status||"");
  if(!orderId||orderId.length>120)return json(res,400,{ok:false,error:"Nomor pesanan tidak valid."});
  try{const sql=neon(DATABASE_URL);const result=await sql`select public.ayk_set_regular_order_status(${orderId},${status}) as result`;return json(res,200,result[0]?.result||{ok:true});}
  catch(e){console.error("Neon order status update failed:",e);return json(res,400,{ok:false,error:String(e?.message||"Gagal mengubah status pesanan.")});}
 }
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
    const usernameValid=/^[a-zA-Z0-9_.-]+$/.test(username)||/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(username);
    if(!nama||nama.length>120||!username||username.length>100||!usernameValid)return json(res,400,{ok:false,error:"Username harus berupa nama pengguna tanpa spasi atau alamat email yang valid."});
    if(password.length<6||password.length>256)return json(res,400,{ok:false,error:"Password penjual minimal 6 karakter."});
    if(whatsapp.length>30||wilayah.length>120)return json(res,400,{ok:false,error:"Nomor WhatsApp atau wilayah terlalu panjang."});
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
