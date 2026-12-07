import { neon } from "@neondatabase/serverless";
const json=(res,status,body)=>{res.status(status).setHeader("Content-Type","application/json");res.setHeader("Cache-Control","no-store");return res.end(JSON.stringify(body));};
export default async function handler(req,res){
  if(req.method!=="POST"){res.setHeader("Allow","POST");return json(res,405,{ok:false,error:"Method not allowed"});}
  if(!process.env.DATABASE_URL)return json(res,503,{ok:false,error:"Database Neon belum dikonfigurasi."});
  const b=req.body||{};
  if(!Number.isSafeInteger(Number(b.sellerId))||Number(b.sellerId)<=0||
    typeof b.name!=="string"||!b.name.trim()||b.name.length>120||
    typeof b.phone!=="string"||b.phone.trim().length<6||b.phone.length>30||
    typeof b.address!=="string"||b.address.trim().length<5||b.address.length>500||
    !Number.isFinite(Number(b.latitude))||Number(b.latitude)<-90||Number(b.latitude)>90||
    !Number.isFinite(Number(b.longitude))||Number(b.longitude)<-180||Number(b.longitude)>180||
    !Array.isArray(b.items)||!b.items.length||b.items.length>50)
    return json(res,400,{ok:false,error:"Data checkout tidak valid."});
  const items=b.items.map(x=>({id:Number(x.id),qty:Number(x.qty)}));
  if(items.some(x=>!Number.isSafeInteger(x.id)||x.id<=0||!Number.isFinite(x.qty)||x.qty<=0||x.qty>10000)||new Set(items.map(x=>x.id)).size!==items.length)
    return json(res,400,{ok:false,error:"Daftar barang tidak valid atau berulang."});
  const orderId="AYK-KL-"+Date.now()+"-"+Math.floor(Math.random()*10000).toString().padStart(4,"0");
  try{
    const sql=neon(process.env.DATABASE_URL);
    const result=await sql`select ayk_checkout_keliling(
      ${Number(b.sellerId)},${orderId},${b.name.trim()},${b.phone.trim()},${b.address.trim()},
      ${Number(b.latitude)},${Number(b.longitude)},${JSON.stringify(items)}::jsonb,${String(b.branchName||"").slice(0,120)}
    ) as result`;
    const data=result[0]?.result||{};
    return json(res,200,{ok:true,orderId:data.order_id||orderId,total:data.subtotal});
  }catch(e){
    console.error("Neon buyer keliling checkout failed:",e);
    const msg=String(e?.message||"");
    return json(res,400,{ok:false,error:/Stok|Harga|Penjual|Data|Jumlah|produk/i.test(msg)?msg:"Pesanan gagal disimpan ke Neon. Silakan coba kembali."});
  }
}
