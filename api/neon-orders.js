import { neon } from "@neondatabase/serverless";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const json=(res,status,body)=>{
  res.status(status).setHeader("Content-Type","application/json");
  res.setHeader("Cache-Control","no-store");
  return res.end(JSON.stringify(body));
};
function verifyAdmin(req){
  const secret=process.env.AYK_ADMIN_SESSION_SECRET;
  if(!secret)return false;
  const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
  const parts=token.split(".");
  if(parts.length!==3)return false;
  const expected=Buffer.from(createHmac("sha256",secret).update(parts[0]+"."+parts[1]).digest("base64url"));
  const supplied=Buffer.from(parts[2]);
  if(expected.length!==supplied.length||!timingSafeEqual(expected,supplied))return false;
  try{
    const payload=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
    return payload.aud==="ayk-admin"&&payload.role==="admin"&&payload.sub==="admin-pusat"&&payload.exp>Math.floor(Date.now()/1000);
  }catch{return false;}
}
function normalizePhone(value){
  let n=String(value||"").replace(/\D/g,"");
  if(n.startsWith("62"))n="0"+n.slice(2);
  return n;
}
function mapOrder(o,{buyer=false}={}){
  const items=(Array.isArray(o.items)?o.items:[]).map(i=>{
    const clean={id:i.id,name:i.name||i.nama,qty:Number(i.qty||i.jumlah||0),type:i.type||"normal",
      price:Number(i.price||0),package:i.package===true||i.type==="package",packageUnit:i.packageUnit||""};
    if(!buyer){clean.cost=Number(i.cost||0);clean.stockBefore=i.stockBefore;clean.stockAfter=i.stockAfter;}
    return clean;
  });
  return {
    id:o.id,date:o.created_at?new Date(o.created_at).toLocaleString("id-ID",{timeZone:"Asia/Jakarta"}):"",
    name:o.nama_pelanggan,phone:o.whatsapp,address:o.alamat,
    subtotal:Number(o.subtotal||0),shipping:Number(o.ongkir||0),shippingZone:o.zona,
    total:Number(o.total||0),profit:buyer?undefined:Number(o.profit||0),
    items,payment:o.metode_pembayaran,status:o.status,proof:buyer?undefined:(o.bukti_pembayaran||""),
    branchId:o.cabang_id||"pusat",branchName:o.cabang_nama||"AYK SAYUR Pusat",
    latitude:o.latitude==null?null:Number(o.latitude),longitude:o.longitude==null?null:Number(o.longitude),
    courierId:o.kurir_id||null,courierName:o.kurir_nama||"",courierStatus:o.status_kurir||"menunggu_kurir",
    sellerId:o.penjual_keliling_id||null,sellerName:o.penjual_keliling_nama||""
  };
}
export default async function handler(req,res){
  if(!process.env.DATABASE_URL)return json(res,503,{ok:false,error:"Database Neon belum dikonfigurasi."});
  const sql=neon(process.env.DATABASE_URL);

  if(req.method==="GET"){
    const kind=String(req.query?.kind||"");
    try{
      if(kind==="admin"){
        if(!verifyAdmin(req))return json(res,401,{ok:false,error:"Sesi Admin Pusat tidak valid. Silakan login kembali."});
        const rows=await sql`select p.*,pk.nama as penjual_keliling_nama
          from pesanan p left join penjual_keliling pk on pk.id=p.penjual_keliling_id
          where p.penjual_keliling_id is null
          order by p.created_at desc limit 200`;
        return json(res,200,{ok:true,orders:rows.map(o=>mapOrder(o))});
      }
      if(kind==="buyer"){
        const phone=normalizePhone(req.query?.phone);
        if(phone.length<6)return json(res,400,{ok:false,error:"Nomor WhatsApp tidak valid."});
        const rows=await sql`select p.*,pk.nama as penjual_keliling_nama
          from pesanan p left join penjual_keliling pk on pk.id=p.penjual_keliling_id
          where (case when left(regexp_replace(coalesce(p.whatsapp,''),'\\D','','g'),2)='62'
            then '0'||substr(regexp_replace(coalesce(p.whatsapp,''),'\\D','','g'),3)
            else regexp_replace(coalesce(p.whatsapp,''),'\\D','','g') end) = ${phone}
          order by p.created_at desc limit 20`;
        return json(res,200,{ok:true,orders:rows.map(o=>mapOrder(o,{buyer:true}))});
      }
      return json(res,400,{ok:false,error:"Jenis data pesanan tidak dikenal."});
    }catch(e){
      console.error("Neon orders read failed:",e);
      return json(res,500,{ok:false,error:"Gagal membaca pesanan dari Neon."});
    }
  }

  if(req.method!=="POST"){res.setHeader("Allow","GET, POST");return json(res,405,{ok:false,error:"Method not allowed"});}
  const b=req.body||{},action=String(b.action||"");
  try{
    if(action==="checkout"){
      const name=String(b.name||"").trim(),phone=String(b.phone||"").trim(),address=String(b.address||"").trim();
      const branchId=String(b.branchId||"pusat").trim();
      const payment=String(b.payment||"").toUpperCase();
      const shipping=Number(b.shipping);
      const latitude=b.latitude==null||b.latitude===""?null:Number(b.latitude);
      const longitude=b.longitude==null||b.longitude===""?null:Number(b.longitude);
      const items=Array.isArray(b.items)?b.items.map(x=>({id:Number(x.id),qty:Number(x.qty),type:String(x.type||"normal")})):[];
      if(!name||name.length>120||phone.length<6||phone.length>30||!address||address.length>500||
        !branchId||branchId.length>120||!Number.isFinite(shipping)||shipping<0||shipping>1000000||
        !["COD","TRANSFER","QRIS"].includes(payment)||items.length<1||items.length>50||
        items.some(x=>!Number.isSafeInteger(x.id)||x.id<=0||!Number.isFinite(x.qty)||x.qty<=0||x.qty>10000||!["normal","package"].includes(x.type))||
        (latitude!==null&&(!Number.isFinite(latitude)||latitude < -90||latitude>90))||
        (longitude!==null&&(!Number.isFinite(longitude)||longitude < -180||longitude>180)))
        return json(res,400,{ok:false,error:"Data checkout tidak valid."});
      const proof=String(b.proof||"");
      if(payment!=="COD"&&!proof)return json(res,400,{ok:false,error:"Bukti pembayaran wajib diunggah."});
      const orderId="AYK-"+Date.now()+"-"+randomBytes(3).toString("hex").toUpperCase();
      const result=await sql`select public.ayk_checkout_regular_order(
        ${orderId},${name},${phone},${address},${latitude},${longitude},
        ${branchId},${shipping},${String(b.zone||"z1").slice(0,40)},
        ${payment},${proof.slice(0,2000)},${JSON.stringify(items)}::jsonb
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
    }
    if(action==="cancel"){
      const orderId=String(b.orderId||"").trim(),phone=normalizePhone(b.phone);
      if(!orderId||orderId.length>120||phone.length<6)return json(res,400,{ok:false,error:"Nomor pesanan atau WhatsApp tidak valid."});
      const result=await sql`select public.ayk_cancel_regular_order(${orderId},${phone},false) as result`;
      return json(res,200,result[0]?.result||{ok:true});
    }
    if(action==="status"){
      if(!verifyAdmin(req))return json(res,401,{ok:false,error:"Sesi Admin Pusat tidak valid. Silakan login kembali."});
      const orderId=String(b.orderId||"").trim(),status=String(b.status||"");
      if(!orderId||orderId.length>120)return json(res,400,{ok:false,error:"Nomor pesanan tidak valid."});
      const result=await sql`select public.ayk_set_regular_order_status(${orderId},${status}) as result`;
      return json(res,200,result[0]?.result||{ok:true});
    }
    return json(res,400,{ok:false,error:"Perintah pesanan tidak dikenal."});
  }catch(e){
    console.error("Neon order action failed:",e);
    const message=String(e?.message||"");
    return json(res,400,{ok:false,error:/Stok|Harga|Produk|Pesanan|WhatsApp|Cabang|Paket|Status|Barang|checkout|Data/i.test(message)?message:"Pesanan gagal diproses di Neon. Periksa koneksi lalu coba lagi."});
  }
}
