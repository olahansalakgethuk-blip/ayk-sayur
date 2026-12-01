import { createClient } from "@supabase/supabase-js";

const json=(res,status,body)=>{res.status(status).setHeader("Content-Type","application/json");res.setHeader("Cache-Control","no-store");return res.end(JSON.stringify(body));};

export default async function handler(req,res){
  if(req.method!=="POST"){res.setHeader("Allow","POST");return json(res,405,{error:"Method not allowed"});}
  const {SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY}=process.env;
  if(!SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY)return json(res,500,{error:"Konfigurasi server belum lengkap."});
  const b=req.body||{};
  if(!Number.isSafeInteger(Number(b.sellerId))||Number(b.sellerId)<=0||
     typeof b.name!=="string"||!b.name.trim()||b.name.length>120||
     typeof b.phone!=="string"||b.phone.trim().length<6||b.phone.length>30||
     typeof b.address!=="string"||b.address.trim().length<5||b.address.length>500||
     !Number.isFinite(Number(b.latitude))||Number(b.latitude)<-90||Number(b.latitude)>90||
     !Number.isFinite(Number(b.longitude))||Number(b.longitude)<-180||Number(b.longitude)>180||
     !Array.isArray(b.items)||!b.items.length||b.items.length>50)
    return json(res,400,{error:"Data checkout tidak valid."});
  const items=b.items.map(x=>({id:Number(x.id),qty:Number(x.qty)}));
  if(items.some(x=>!Number.isSafeInteger(x.id)||x.id<=0||!Number.isFinite(x.qty)||x.qty<=0||x.qty>10000)||
     new Set(items.map(x=>x.id)).size!==items.length)
    return json(res,400,{error:"Daftar barang tidak valid atau berulang."});
  const db=createClient(SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
  const orderId="AYK-KL-"+Date.now()+"-"+Math.floor(Math.random()*10000).toString().padStart(4,"0");
  try{
    const {data,error}=await db.rpc("ayk_checkout_keliling",{
      p_seller_id:Number(b.sellerId),p_order_id:orderId,p_buyer_name:b.name.trim(),
      p_phone:b.phone.trim(),p_address:b.address.trim(),p_lat:Number(b.latitude),
      p_lng:Number(b.longitude),p_items:items,p_branch_name:String(b.branchName||"").slice(0,120)
    });
    if(error)throw error;
    return json(res,200,{ok:true,orderId:data?.order_id||orderId,total:data?.subtotal});
  }catch(e){
    console.error("buyer keliling checkout",e);
    const msg=String(e?.message||"");
    return json(res,400,{error:msg.includes("Stok")||msg.includes("Harga")||msg.includes("Penjual")||msg.includes("Data")||msg.includes("Jumlah")?msg:"Pesanan gagal disimpan. Silakan coba kembali."});
  }
}
