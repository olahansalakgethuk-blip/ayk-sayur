-- AYK SAYUR: transaksi kasir penjual keliling + pembatalan pesanan atomik.
-- Jalankan setelah ayk_checkout_keliling.sql. Tidak menghapus data.

-- Checkout hanya boleh dipanggil API server dengan service role.
DO $
BEGIN
  IF to_regprocedure('public.ayk_checkout_keliling(bigint,text,text,text,text,double precision,double precision,jsonb,text)') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.ayk_checkout_keliling(bigint,text,text,text,text,double precision,double precision,jsonb,text) FROM PUBLIC, anon, authenticated';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.ayk_checkout_keliling(bigint,text,text,text,text,double precision,double precision,jsonb,text) TO service_role';
  END IF;
END $body$;

create or replace function public.ayk_seller_sale(
  p_seller_id bigint,
  p_product_id bigint,
  p_qty numeric,
  p_payment text
) returns jsonb
language plpgsql security definer set search_path=public
as $$
declare
  v_stock numeric; v_price numeric; v_cost numeric; v_name text;
  v_branch text; v_branch_name text; v_total numeric;
begin
  if p_seller_id is null or p_seller_id<=0 or p_product_id is null or p_product_id<=0
     or p_qty is null or p_qty<=0 or p_qty>10000
     or p_payment not in ('Tunai','Transfer','QRIS','COD') then
    raise exception 'Data transaksi tidak valid.';
  end if;
  select cabang_id into v_branch from penjual_keliling where id=p_seller_id and aktif=true for share;
  if not found then raise exception 'Penjual tidak aktif.'; end if;
  select s.stok,coalesce(s.harga_jual,p.harga),coalesce(s.harga_modal,p.modal),p.nama
    into v_stock,v_price,v_cost,v_name
    from stok_penjual_keliling s join produk p on p.id=s.produk_id and p.aktif=true
   where s.penjual_id=p_seller_id and s.produk_id=p_product_id for update of s;
  if not found or v_stock<p_qty then raise exception 'Stok tidak mencukupi.'; end if;
  if v_price is null or v_price<=0 then raise exception 'Harga jual belum diatur.'; end if;
  v_total:=v_price*p_qty;
  update stok_penjual_keliling set stok=stok-p_qty where penjual_id=p_seller_id and produk_id=p_product_id;
  insert into transaksi_penjual_keliling(penjual_id,produk_id,jumlah,harga,total,keuntungan,pembayaran,cabang_id,cabang_nama)
  values(p_seller_id,p_product_id,p_qty,v_price,v_total,(v_price-coalesce(v_cost,0))*p_qty,p_payment,
         coalesce(v_branch,'pusat'),coalesce(nullif(v_branch,''),'Pusat'));
  return jsonb_build_object('ok',true,'product',v_name,'qty',p_qty,'total',v_total);
end $$;

create or replace function public.ayk_cancel_keliling_order(p_seller_id bigint,p_order_id text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_order record; v_item jsonb; v_pid bigint; v_qty numeric;
begin
  select id,items into v_order from pesanan
   where id=p_order_id and penjual_keliling_id=p_seller_id and status='Menunggu diproses'
   for update;
  if not found then raise exception 'Pesanan tidak ditemukan atau sudah diproses.'; end if;
  for v_item in select value from jsonb_array_elements(coalesce(v_order.items,'[]'::jsonb)) loop
    v_pid:=(v_item->>'id')::bigint; v_qty:=coalesce((v_item->>'qty')::numeric,(v_item->>'jumlah')::numeric,0);
    if v_pid is null or v_qty<=0 then raise exception 'Detail barang pesanan tidak valid.'; end if;
    update stok_penjual_keliling set stok=stok+v_qty where penjual_id=p_seller_id and produk_id=v_pid;
    if not found then raise exception 'Baris stok barang % tidak ditemukan.',v_pid; end if;
  end loop;
  update pesanan set status='Dibatalkan' where id=p_order_id;
  return jsonb_build_object('ok',true,'order_id',p_order_id);
end $$;

create or replace function public.ayk_set_keliling_order_status(p_seller_id bigint,p_order_id text,p_status text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_prev text;
begin
  if p_status='Diproses' then v_prev:='Menunggu diproses';
  elsif p_status='Selesai' then v_prev:='Diproses';
  else raise exception 'Status tidak diizinkan.'; end if;
  update pesanan set status=p_status
   where id=p_order_id and penjual_keliling_id=p_seller_id and status=v_prev;
  if not found then raise exception 'Pesanan tidak ditemukan atau status sudah berubah.'; end if;
  return jsonb_build_object('ok',true,'order_id',p_order_id,'status',p_status);
end $$;

revoke all on function public.ayk_seller_sale(bigint,bigint,numeric,text) from public,anon,authenticated;
revoke all on function public.ayk_cancel_keliling_order(bigint,text) from public,anon,authenticated;
revoke all on function public.ayk_set_keliling_order_status(bigint,text,text) from public,anon,authenticated;
grant execute on function public.ayk_seller_sale(bigint,bigint,numeric,text) to service_role;
grant execute on function public.ayk_cancel_keliling_order(bigint,text) to service_role;
grant execute on function public.ayk_set_keliling_order_status(bigint,text,text) to service_role;
