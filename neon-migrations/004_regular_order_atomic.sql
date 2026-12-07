-- AYK SAYUR migration 004
-- Regular buyer checkout and stock changes are atomic in Neon.
-- Existing rows are preserved; only functions are added/replaced.

create or replace function public.ayk_checkout_regular_order(
  p_order_id text,
  p_buyer_name text,
  p_phone text,
  p_address text,
  p_lat double precision,
  p_lng double precision,
  p_branch_id text,
  p_ongkir numeric,
  p_zona text,
  p_payment text,
  p_proof text,
  p_items jsonb
) returns jsonb
language plpgsql
as $$
declare
  v_branch record;
  v_product record;
  v_item jsonb;
  v_pid bigint;
  v_qty numeric;
  v_factor numeric;
  v_stock_need numeric;
  v_stock numeric;
  v_price numeric;
  v_cost numeric;
  v_package_unit text;
  v_match text[];
  v_type text;
  v_subtotal numeric := 0;
  v_profit numeric := 0;
  v_items jsonb := '[]'::jsonb;
  v_before numeric;
  v_after numeric;
  v_branch_id text := coalesce(nullif(trim(p_branch_id),''),'pusat');
  v_status text;
begin
  if length(trim(coalesce(p_order_id,''))) < 8
    or length(trim(coalesce(p_buyer_name,''))) not between 1 and 120
    or length(trim(coalesce(p_phone,''))) not between 6 and 30
    or length(trim(coalesce(p_address,''))) not between 1 and 500
    or (p_lat is not null and p_lat not between -90 and 90)
    or (p_lng is not null and p_lng not between -180 and 180)
    or p_ongkir is null or p_ongkir < 0 or p_ongkir > 1000000
    or p_payment not in ('COD','TRANSFER','QRIS')
    or length(coalesce(p_proof,'')) > 2000
    or jsonb_typeof(p_items) <> 'array'
    or jsonb_array_length(p_items) < 1
    or jsonb_array_length(p_items) > 50 then
    raise exception 'Data checkout tidak valid.';
  end if;

  select id,nama into v_branch
    from public.cabang
   where id=v_branch_id and aktif=true;
  if not found then raise exception 'Cabang tidak ditemukan atau tidak aktif.'; end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_pid := (v_item->>'id')::bigint;
    v_qty := (v_item->>'qty')::numeric;
    v_type := coalesce(v_item->>'type','normal');
    if v_pid is null or v_pid<=0 or v_qty is null or v_qty<=0 or v_qty>10000
      or v_type not in ('normal','package') then
      raise exception 'Barang atau jumlah pesanan tidak valid.';
    end if;

    select id,nama,harga,modal,stock,satuan,paket5k_aktif,paket5k_satuan,aktif
      into v_product
      from public.produk
     where id=v_pid and aktif=true
     for update;
    if not found then raise exception 'Produk % tidak ditemukan atau tidak aktif.',v_pid; end if;

    v_price := coalesce(v_product.harga,0);
    v_cost := coalesce(v_product.modal,0);
    v_stock := coalesce(v_product.stock,0);
    if v_branch_id <> 'pusat' then
      select stock,harga_khusus,harga_modal
        into v_stock,v_price,v_cost
        from public.produk_cabang
       where cabang_id=v_branch_id and produk_id=v_pid
       for update;
      if not found then raise exception 'Stok produk % belum diatur pada cabang ini.',v_product.nama; end if;
      v_stock := coalesce(v_stock,0);
      v_price := coalesce(v_price,v_product.harga,0);
      v_cost := coalesce(v_cost,v_product.modal,0);
    end if;

    v_factor := 1;
    v_package_unit := coalesce(v_product.paket5k_satuan,'');
    if v_type='package' then
      if v_product.paket5k_aktif is not true then
        raise exception 'Paket 5K untuk % sedang tidak aktif.',v_product.nama;
      end if;
      v_match := regexp_match(lower(v_package_unit),'([0-9]+([.,][0-9]+)?)\s*gram');
      if v_match is not null and lower(coalesce(v_product.satuan,'')) in ('kg','gram') then
        v_factor := replace(v_match[1],',','.')::numeric;
        if lower(v_product.satuan)='kg' then v_factor := v_factor/1000; end if;
      end if;
      v_price := 5000;
    end if;

    v_stock_need := v_qty*v_factor;
    if v_stock < v_stock_need then
      raise exception 'Stok % tidak mencukupi. Tersedia %, dibutuhkan %.',v_product.nama,v_stock,v_stock_need;
    end if;
    if v_price <= 0 then raise exception 'Harga jual % belum diatur.',v_product.nama; end if;

    v_before := v_stock;
    v_after := v_stock-v_stock_need;
    if v_branch_id='pusat' then
      update public.produk set stock=v_after where id=v_pid;
    else
      update public.produk_cabang set stock=v_after
       where cabang_id=v_branch_id and produk_id=v_pid;
    end if;

    v_subtotal := v_subtotal+(v_price*v_qty);
    v_profit := v_profit+((v_price-(v_cost*v_factor))*v_qty);
    v_items := v_items||jsonb_build_array(jsonb_build_object(
      'id',v_pid,'name',v_product.nama,'qty',v_qty,'type',v_type,
      'price',v_price,'cost',v_cost*v_factor,
      'package',(v_type='package'),'packageUnit',v_package_unit,
      'stockNeed',v_stock_need,'stockBefore',v_before,'stockAfter',v_after
    ));
  end loop;

  v_status := case when p_payment='COD'
    then 'Menunggu diproses' else 'Menunggu konfirmasi pembayaran' end;

  insert into public.pesanan(
    id,nama_pelanggan,whatsapp,alamat,latitude,longitude,
    subtotal,ongkir,zona,total,profit,metode_pembayaran,status,status_kurir,
    kurir_id,kurir_nama,bukti_pembayaran,items,cabang_id,cabang_nama,penjual_keliling_id
  ) values (
    p_order_id,trim(p_buyer_name),trim(p_phone),trim(p_address),p_lat,p_lng,
    v_subtotal,p_ongkir,coalesce(nullif(p_zona,''),'z1'),v_subtotal+p_ongkir,v_profit,
    p_payment,v_status,'menunggu_kurir',null,'',coalesce(p_proof,''),v_items,
    v_branch_id,v_branch.nama,null
  );

  return jsonb_build_object(
    'ok',true,'order_id',p_order_id,'subtotal',v_subtotal,
    'ongkir',p_ongkir,'total',v_subtotal+p_ongkir,'profit',v_profit,
    'status',v_status,'items',v_items,'cabang_id',v_branch_id,'cabang_nama',v_branch.nama
  );
end;
$$;

create or replace function public.ayk_cancel_regular_order(
  p_order_id text,
  p_phone text default null,
  p_admin boolean default false
) returns jsonb
language plpgsql
as $$
declare
  v_order record;
  v_item jsonb;
  v_pid bigint;
  v_need numeric;
  v_phone text;
begin
  v_phone := regexp_replace(coalesce(p_phone,''),'\D','','g');
  if left(v_phone,2)='62' then v_phone := '0'||substr(v_phone,3); end if;

  select id,items,cabang_id,status,whatsapp
    into v_order
    from public.pesanan
   where id=p_order_id and penjual_keliling_id is null
   for update;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  if not p_admin then
    if v_phone='' or
      (case when left(regexp_replace(coalesce(v_order.whatsapp,''),'\D','','g'),2)='62'
        then '0'||substr(regexp_replace(coalesce(v_order.whatsapp,''),'\D','','g'),3)
        else regexp_replace(coalesce(v_order.whatsapp,''),'\D','','g') end) <> v_phone then
      raise exception 'Nomor WhatsApp tidak cocok.';
    end if;
  end if;
  if v_order.status <> 'Menunggu diproses' then
    raise exception 'Pesanan sudah diproses dan tidak dapat dibatalkan.';
  end if;

  for v_item in select value from jsonb_array_elements(coalesce(v_order.items,'[]'::jsonb)) loop
    v_pid := (v_item->>'id')::bigint;
    v_need := coalesce(nullif(v_item->>'stockNeed','')::numeric,
                       nullif(v_item->>'qty','')::numeric,0);
    if v_pid is null or v_need<=0 then raise exception 'Rincian stok pesanan tidak valid.'; end if;
    if coalesce(v_order.cabang_id,'pusat')='pusat' then
      update public.produk set stock=coalesce(stock,0)+v_need where id=v_pid;
    else
      update public.produk_cabang set stock=coalesce(stock,0)+v_need
       where cabang_id=v_order.cabang_id and produk_id=v_pid;
    end if;
    if not found then raise exception 'Stok produk % tidak ditemukan saat pengembalian.',v_pid; end if;
  end loop;

  update public.pesanan set status='Dibatalkan' where id=p_order_id;
  return jsonb_build_object('ok',true,'order_id',p_order_id,'status','Dibatalkan');
end;
$$;

create or replace function public.ayk_set_regular_order_status(
  p_order_id text,
  p_status text
) returns jsonb
language plpgsql
as $$
begin
  if p_status='Dibatalkan' then
    return public.ayk_cancel_regular_order(p_order_id,null,true);
  end if;
  if p_status not in (
    'Menunggu konfirmasi pembayaran','Menunggu diproses','Sedang diproses',
    'Siap diantar','Sedang diantar','Selesai','Ditolak'
  ) then raise exception 'Status pesanan tidak diizinkan.'; end if;
  update public.pesanan set status=p_status
   where id=p_order_id and penjual_keliling_id is null;
  if not found then raise exception 'Pesanan tidak ditemukan.'; end if;
  return jsonb_build_object('ok',true,'order_id',p_order_id,'status',p_status);
end;
$$;
