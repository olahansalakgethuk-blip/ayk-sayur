async function adminKelilingReports(){
  const c=document.getElementById('adminContent');if(!c)return;
  c.innerHTML='<h2>📋 Laporan Harian Penjual Keliling</h2><button class="btn light full" onclick="adminKelilingReports()">🔄 Muat ulang</button><div id="dailyAdminList">Memuat laporan...</div>';
  try{
    let q=sb.from('laporan_harian_keliling').select('*').order('tanggal',{ascending:false}).order('created_at',{ascending:false}).limit(200);
    if(adminMode!=='pusat')q=q.eq('cabang_id',currentBranchId);
    const {data,error}=await q;if(error)throw error;
    const rows=data||[];const host=document.getElementById('dailyAdminList');if(!host)return;
    const labels={draft:'Draft',menunggu_cabang:'Menunggu Cabang',menunggu_pusat:'Menunggu Pusat',disetujui:'Disetujui',ditolak:'Ditolak'};
    host.innerHTML=rows.length?rows.map(x=>`<div class="panel"><b>📅 ${x.tanggal} — Laporan #${x.id}</b><p>Status: <b>${labels[x.status]||x.status}</b> | Penjual ID: ${x.penjual_id} | Cabang: ${x.cabang_id}</p><p>Omzet: ${rp(Number(x.total_omzet||0))}<br>Modal: ${rp(Number(x.total_modal||0))}<br>Keuntungan kotor: ${rp(Number(x.keuntungan_kotor||0))}${x.keuntungan_bersih!==null?'<br>Keuntungan bersih: '+rp(Number(x.keuntungan_bersih||0)):''}</p><details><summary>Rincian barang</summary>${(Array.isArray(x.items)?x.items:[]).map(z=>`<p>${z.nama||z.produk_id}: awal ${z.stok_awal}, terjual ${z.terjual}, kembali ${z.kembali}, rusak ${z.busuk}, hilang ${z.hilang}</p>`).join('')}</details><p><small>Catatan penjual: ${x.catatan_penjual||'-'}<br>Catatan cabang: ${x.catatan_cabang||'-'}<br>Catatan pusat: ${x.catatan_pusat||'-'}</small></p>${adminMode!=='pusat'&&x.status==='menunggu_cabang'?`<button class="btn green full" onclick="adminReviewDaily(${x.id},'menunggu_pusat')">Teruskan ke Admin Pusat</button><button class="btn light full" onclick="adminReviewDaily(${x.id},'ditolak')">Tolak laporan</button>`:''}${adminMode==='pusat'&&x.status==='menunggu_pusat'?`<button class="btn green full" onclick="adminReviewDaily(${x.id},'disetujui')">Setujui & Finalkan Keuntungan</button><button class="btn light full" onclick="adminReviewDaily(${x.id},'ditolak')">Tolak laporan</button>`:''}</div>`).join(''):'<div class="panel">Belum ada laporan harian.</div>';
  }catch(e){console.error(e);const host=document.getElementById('dailyAdminList');if(host)host.textContent='Gagal memuat laporan: '+e.message;}
}
async function adminReviewDaily(id,status){
  const note=prompt('Catatan pemeriksaan (boleh dikosongkan):')||'';
  try{const {data,error}=await sb.rpc('ayk_review_laporan_keliling',{p_id:id,p_status:status,p_catatan:note});if(error)throw error;if(data&&!data.ok)throw new Error('Pemeriksaan gagal');toast(status==='disetujui'?'Laporan disetujui. Keuntungan bersih difinalkan.':status==='menunggu_pusat'?'Laporan diteruskan ke Admin Pusat.':'Laporan ditolak.');adminKelilingReports();}catch(e){console.error(e);toast('Gagal memproses: '+e.message)}
}