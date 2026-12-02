-- AYK SAYUR: checkout Penjual Keliling secara atomik.
-- Jalankan sekali di Supabase SQL Editor. Tidak menghapus atau mengubah data lama.
create or replace function public.ayk_checkout_keliling(
  p_seller_id bigint,
  p_order_id text,
  p_buyer_name text,
  p_phone text,
  p_address text,
  p_lat double precision,
  p_lng double precision,
  p_items jsonb,
  p_branch_name text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seller record;
  v_item jsonb;
  v_product_id bigint;
  v_qty numeric;
  v_stock numeric;
  v_price numeric;
  v_cost numeric;
  v_name text;
  v_subtotal numeric := 0;
  v_profit numeric := 0;
  v_order_items jsonb := '[]'::jsonb;
begin
  if p_seller_id is null or p_seller_id <= 0
     or length(trim(coalesce(p_order_id,''))) < 8
     or length(trim(coalesce(p_buyer_name,''))) not between 1 and 120
     or length(trim(coalesce(p_phone,''))) not between 6 and 30
     or length(trim(coalesce(p_address,''))) not between 5 and 500
     or p_lat is null or p_lat < -90 or p_lat > 90
     or p_lng is null or p_lng < -180 or p_lng > 180
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Data checkout tidak valid.';
  end if;

  select id, nama, cabang_id into v_seller
  from penjual_keliling
  where id = p_seller_id and aktif = true
  for share;

  if not found then raise exception 'Penjual tidak aktif atau tidak ditemukan.'; end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'id')::bigint;
    v_qty := (v_item->>'qty')::numeric;
    if v_product_id is null or v_product_id <= 0 or v_qty is null or v_qty <= 0 or v_qty > 10000 then
      raise exception 'Jumlah atau produk tidak valid.';
    end if;

    select s.stok, coalesce(s.harga_jual, p.harga), coalesce(s.harga_modal, p.modal), p.nama
      into v_stock, v_price, v_cost, v_name
    from stok_penjual_keliling s
    join produk p on p.id = s.produk_id and p.aktif = true
    where s.penjual_id = p_seller_id and s.produk_id = v_product_id
    for update of s;

    if not found or v_stock < v_qty then
      raise exception 'Stok barang % tidak mencukupi atau sudah berubah.', coalesce(v_name, v_product_id::text);
    end if;
    if v_price is null or v_price <= 0 then
      raise exception 'Harga barang % belum diatur.', coalesce(v_name, v_product_id::text);
    end if;

    update stok_penjual_keliling
      set stok = stok - v_qty
      where penjual_id = p_seller_id and produk_id = v_product_id;

    v_subtotal := v_subtotal + (v_price * v_qty);
    v_profit := v_profit + ((v_price - coalesce(v_cost,0)) * v_qty);
    v_order_items := v_order_items || jsonb_build_array(jsonb_build_object(
      'id', v_product_id, 'name', v_name, 'qty', v_qty,
      'price', v_price, 'cost', coalesce(v_cost,0), 'type', 'keliling'
    ));
  end loop;

  insert into pesanan (
    id, nama_pelanggan, whatsapp, alamat, latitude, longitude,
    subtotal, ongkir, zona, total, profit, metode_pembayaran,
    status, status_kurir, kurir_id, kurir_nama, bukti_pembayaran,
    items, cabang_id, cabang_nama, penjual_keliling_id
  ) values (
    p_order_id, trim(p_buyer_name), trim(p_phone), trim(p_address), p_lat, p_lng,
    v_subtotal, 0, 'penjual_keliling', v_subtotal, v_profit, 'Atur dengan penjual',
    'Menunggu diproses', 'menunggu_kurir', null, '', '',
    v_order_items, coalesce(v_seller.cabang_id,'pusat'),
    coalesce(nullif(trim(p_branch_name),''),'Pusat'), p_seller_id
  );

  return jsonb_build_object('ok', true, 'order_id', p_order_id, 'subtotal', v_subtotal);
end;
$$;

revoke all on function public.ayk_checkout_keliling(bigint,text,text,text,text,double precision,double precision,jsonb,text) from public, anon, authenticated;
grant execute on function public.ayk_checkout_keliling(bigint,text,text,text,text,double precision,double precision,jsonb,text) to service_role;
