-- AYK SAYUR: izinkan laporan harian disimpan sebagai draft stok awal
alter table public.laporan_harian_keliling
  drop constraint if exists laporan_harian_keliling_status_check;

alter table public.laporan_harian_keliling
  add constraint laporan_harian_keliling_status_check
  check (status in ('draft','menunggu_cabang','menunggu_pusat','disetujui','ditolak'));
