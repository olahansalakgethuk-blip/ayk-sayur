-- AYK SAYUR Neon migration 002
-- Atomic seller checkout, cash sale, cancellation, and order status transitions.
-- All stock and order mutations run inside PostgreSQL transactions.

create or replace function ayk_checkout_keliling(
  p_seller_id bigint, p_order_id text, p_buyer_name text, p_phone text,
  p_address text, p_lat double precision, p_lng double precision,
  p_items jsonb, p_branch_name text default ''
) returns jsonb
language plpgsql
as $$
declare
  v_seller record; v_item jsonb; v_pid bigint; v_qty numeric;
  v_stock numeric; v_price numeric; v_cost numeric; v_name text;
  v_subtotal numeric := 0; v_profit numeric := 0;
  v_order_items jsonb := '[]'::jsonb;
begin
  if p_seller_id is null or p_seller_id<=0
    or length(trim(coalesce(p_order_id,'')))<8
    or length(trim(coalesce(p_buyer_name,''))) not between 1 and 120
    or length(trim(coalesce(p_phone,''))) not between 6 and 30
    or length(trim(coalesce(p_address,''))) not between 5 and 500
    or p_lat is null or p_lat not between -90 and 90
    or p_lng is null or p_lng not between -180 and 180
    or jsonb_typeof(p_items)<>'array'
    or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then
    raise exception 'Data checkout tidak valid.';
  end if;
  select pk.id,pk.nama,pk.cabang_id,coalesce(c.nama,'Pusat') as cabang_nama into v_seller
    from penjual_keliling pk left join cabang c on c.id=pk.cabang_id
   where pk.id=p_seller_id and pk.aktif=true for share of pk;
  if not found then raise exception 'Penjual tidak aktif atau tidak ditemukan.'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_pid := (v_item->>'id')::bigint;
    v_qty := (v_item->>'qty')::numeric;
    if v_pid is null or v_pid<=0 or v_qty is null or v_qty<=0 or v_qty>10000 then
      raise exception 'Jumlah atau produk tidak valid.';
    end if;
    select s.stok,coalesce(s.harga_jual,p.harga),coalesce(s.harga_modal,p.modal),p.nama
      into v_stock,v_price,v_cost,v_name
      from stok_penjual_keliling s join produk p on p.id=s.produk_id and p.aktif=true
     where s.penjual_id=p_seller_id and s.produk_id=v_pid for update of s;
    if not found or v_stock<v_qty then
      raise exception 'Stok barang % tidak mencukupi atau sudah berubah.',coalesce(v_name,v_pid::text);
    end if;
    if v_price is null or v_price<=0 then raise exception 'Harga barang % belum diatur.',v_name; end if;
    update stok_penjual_keliling set stok=stok-v_qty
     where penjual_id=p_seller_id and produk_id=v_pid;
    v_subtotal:=v_subtotal+v_price*v_qty;
    v_profit:=v_profit+(v_price-coalesce(v_cost,0))*v_qty;
    v_order_items:=v_order_items||jsonb_build_array(jsonb_build_object(
      'id',v_pid,'name',v_name,'qty',v_qty,'price',v_price,'cost',coalesce(v_cost,0),'type','keliling'));
  end loop;
  insert into pesanan(id,nama_pelanggan,whatsapp,alamat,latitude,longitude,
    subtotal,ongkir,zona,total,profit,metode_pembayaran,status,status_kurir,
    kurir_id,kurir_nama,bukti_pembayaran,items,cabang_id,cabang_nama,penjual_keliling_id)
  values(p_order_id,trim(p_buyer_name),trim(p_phone),trim(p_address),p_lat,p_lng,
    v_subtotal,0,'penjual_keliling',v_subtotal,v_profit,'Atur dengan penjual',
    'Menunggu diproses','menunggu_kurir',null,'','',v_order_items,
    coalesce(v_seller.cabang_id,'pusat'),v_seller.cabang_nama,p_seller_id);
  return jsonb_build_object('ok',true,'order_id',p_order_id,'subtotal',v_subtotal);
end $$;

create or replace function ayk_seller_sale(
  p_seller_id bigint,p_product_id bigint,p_qty numeric,p_payment text
) returns jsonb language plpgsql as $$
declare v_stock numeric; v_price numeric; v_cost numeric; v_name text; v_branch text; v_branch_name text; v_total numeric;
begin
  if p_seller_id is null or p_seller_id<=0 or p_product_id is null or p_product_id<=0
    or p_qty is null or p_qty<=0 or p_qty>10000
    or p_payment not in ('Tunai','Transfer','QRIS','COD') then
    raise exception 'Data transaksi tidak valid.';
  end if;
  select pk.cabang_id,coalesce(c.nama,'Pusat') into v_branch,v_branch_name
    from penjual_keliling pk left join cabang c on c.id=pk.cabang_id
   where pk.id=p_seller_id and pk.aktif=true for share of pk;
  if not found then raise exception 'Penjual tidak aktif.'; end if;
  select s.stok,coalesce(s.harga_jual,p.harga),coalesce(s.harga_modal,p.modal),p.nama
    into v_stock,v_price,v_cost,v_name from stok_penjual_keliling s
    join produk p on p.id=s.produk_id and p.aktif=true
   where s.penjual_id=p_seller_id and s.produk_id=p_product_id for update of s;
  if not found or v_stock<p_qty then raise exception 'Stok tidak mencukupi.'; end if;
  if v_price is null or v_price<=0 then raise exception 'Harga jual belum diatur.'; end if;
  v_total:=v_price*p_qty;
  update stok_penjual_keliling set stok=stok-p_qty where penjual_id=p_seller_id and produk_id=p_product_id;
  insert into transaksi_penjual_keliling(penjual_id,produk_id,jumlah,harga,total,keuntungan,pembayaran,cabang_id,cabang_nama)
  values(p_seller_id,p_product_id,p_qty,v_price,v_total,(v_price-coalesce(v_cost,0))*p_qty,
    p_payment,coalesce(v_branch,'pusat'),coalesce(v_branch_name,'Pusat'));
  return jsonb_build_object('ok',true,'product',v_name,'qty',p_qty,'total',v_total);
end $$;

create or replace function ayk_cancel_keliling_order(p_seller_id bigint,p_order_id text)
returns jsonb language plpgsql as $$
declare v_order record; v_item jsonb; v_pid bigint; v_qty numeric;
begin
  select id,items into v_order from pesanan where id=p_order_id
    and penjual_keliling_id=p_seller_id and status='Menunggu diproses' for update;
  if not found then raise exception 'Pesanan tidak ditemukan atau sudah diproses.'; end if;
  for v_item in select value from jsonb_array_elements(coalesce(v_order.items,'[]'::jsonb)) loop
    v_pid:=(v_item->>'id')::bigint;
    v_qty:=coalesce((v_item->>'qty')::numeric,(v_item->>'jumlah')::numeric,0);
    if v_pid is null or v_qty<=0 then raise exception 'Detail barang pesanan tidak valid.'; end if;
    update stok_penjual_keliling set stok=stok+v_qty where penjual_id=p_seller_id and produk_id=v_pid;
    if not found then raise exception 'Baris stok barang % tidak ditemukan.',v_pid; end if;
  end loop;
  update pesanan set status='Dibatalkan' where id=p_order_id;
  return jsonb_build_object('ok',true,'order_id',p_order_id);
end $$;

create or replace function ayk_set_keliling_order_status(p_seller_id bigint,p_order_id text,p_status text)
returns jsonb language plpgsql as $$
declare v_prev text;
begin
  if p_status='Sedang diproses' then v_prev:='Menunggu diproses';
  elsif p_status='Siap diantar' then v_prev:='Sedang diproses';
  elsif p_status='Sedang diantar' then v_prev:='Siap diantar';
  elsif p_status='Selesai' then v_prev:='Sedang diantar';
  else raise exception 'Status tidak diizinkan.'; end if;
  update pesanan set status=p_status where id=p_order_id
    and penjual_keliling_id=p_seller_id and status=v_prev;
  if not found then raise exception 'Pesanan tidak ditemukan atau status sudah berubah.'; end if;
  return jsonb_build_object('ok',true,'order_id',p_order_id,'status',p_status);
end $$;
