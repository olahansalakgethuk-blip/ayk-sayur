async function kelilingDailyStart(){
  const app=document.getElementById('app');
  app.innerHTML=`<header><h1>📋 Laporan Stok Harian</h1><p>${currentKelilingSellerName||'Penjual Keliling'}</p></header><div class="page"><button class="btn light full" onclick="kelilingApp()">← Kembali</button><div class="panel"><p>Masukkan stok awal yang dibawa saat mulai berjualan. Stok awal disimpan sebagai draft.</p><div id="dailyStockRows">Memuat stok...</div><button class="btn green full" onclick="kelilingDailySaveOpening()">💾 Simpan Stok Awal</button></div></div>`;
  try{
    const {data,error}=await sb.from('stok_penjual_keliling').select('produk_id,stok,harga_jual').eq('penjual_id',currentKelilingSellerId);
    if(error)throw error;
    const rows=(data||[]).map(x=>{const p=products.find(z=>String(z.id)===String(x.produk_id));return p?{id:x.produk_id,name:p.name,stock:Number(x.stok||0),price:Number(x.harga_jual||p.price||0),cost:Number(p.cost||0),unit:p.unit||'kg'}:null}).filter(Boolean);
    window.aykDailyRows=rows;
    document.getElementById('dailyStockRows').innerHTML=rows.length?rows.map((x,i)=>`<div class="panel"><b>${x.name}</b><small>Stok sistem: ${x.stock} ${x.unit}</small><input class="input" type="number" min="0" step="0.01" id="dailyOpen${i}" value="${x.stock}" placeholder="Stok awal"></div>`).join(''):'<p>Belum ada stok yang diatur.</p>';
  }catch(e){console.error(e);document.getElementById('dailyStockRows').textContent='Gagal memuat stok: '+e.message}
}
async function kelilingDailySaveOpening(){
  const rows=window.aykDailyRows||[];
  const items=rows.map((x,i)=>({produk_id:Number(x.id),nama:x.name,stok_awal:Number(document.getElementById('dailyOpen'+i)?.value||0),harga_jual:Number(x.price||0),harga_modal:Number(x.cost||0)}));
  if(!items.length)return toast('Belum ada stok produk');
  if(items.some(x=>!Number.isFinite(x.stok_awal)||x.opening<0))return toast('Periksa jumlah stok awal');
  try{const r=await fetch('/api/keliling-actions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+currentKelilingToken},body:JSON.stringify({action:'save-opening-stock',items})});const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw new Error(j.error||'Gagal menyimpan');toast('Stok awal berhasil disimpan');kelilingDailyClose();}catch(e){toast(e.message)}
}
async function kelilingDailyClose(){
  const app=document.getElementById('app');
  app.innerHTML=`<header><h1>📊 Tutup Penjualan Harian</h1></header><div class="page"><button class="btn light full" onclick="kelilingApp()">← Kembali</button><div id="dailyCloseRows">Memuat laporan...</div><div class="panel"><label>Catatan penjual</label><textarea id="dailySellerNote" class="input" placeholder="Catatan hari ini"></textarea><button class="btn green full" onclick="kelilingDailySubmit()">Kirim ke Admin Cabang</button></div></div>`;
  try{const {data,error}=await sb.from('laporan_harian_keliling').select('*').eq('penjual_id',currentKelilingSellerId).order('tanggal',{ascending:false}).limit(1).maybeSingle();if(error)throw error;if(!data||data.status!=='draft')throw new Error('Stok awal hari ini belum disimpan atau laporan sudah dikirim');window.aykDailyReport=data;const rows=Array.isArray(data.items)?data.items:[];document.getElementById('dailyCloseRows').innerHTML=rows.map((x,i)=>`<div class="panel"><b>${x.name||x.nama_produk||x.produk_id}</b><small>Stok awal: ${x.opening}</small>${[['terjual','Terjual'],['kembali','Dikembalikan'],['busuk','Rusak'],['hilang','Hilang']].map(([k,t])=>`<label>${t}</label><input class="input" type="number" min="0" step="0.01" id="daily${k}${i}" value="0">`).join('')}</div>`).join('');}catch(e){document.getElementById('dailyCloseRows').textContent=e.message}
}
async function kelilingDailySubmit(){
  const report=window.aykDailyReport;if(!report)return toast('Laporan stok awal tidak ditemukan');
  const items=(report.items||[]).map((x,i)=>({...x,terjual:Number(document.getElementById('dailyterjual'+i)?.value||0),kembali:Number(document.getElementById('dailykembali'+i)?.value||0),busuk:Number(document.getElementById('dailybusuk'+i)?.value||0),hilang:Number(document.getElementById('dailyhilang'+i)?.value||0)}));
  for(const x of items){if(Math.abs(x.terjual+x.kembali+x.busuk+x.hilang-Number(x.stok_awal))>0.000001)return toast('Jumlah terjual + kembali + rusak + hilang harus sama dengan stok awal: '+(x.name||x.produk_id));}
  try{const r=await fetch('/api/keliling-actions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+currentKelilingToken},body:JSON.stringify({action:'submit-daily-report',items,catatan:document.getElementById('dailySellerNote')?.value||''})});const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw new Error(j.error||'Gagal mengirim laporan');toast('Laporan dikirim ke Admin Cabang');kelilingApp();}catch(e){toast(e.message)}
}