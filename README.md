# MomoNet Billing ISP & FreeRADIUS Platform

Platform manajemen billing ISP, manajemen pelanggan **PPPoE / DHCP / Hotspot Voucher**, dan automasi **FreeRADIUS (CoA/PoD)** untuk MikroTik RouterOS v6/v7.

## Fitur Utama

- **Dashboard Operasional Real-Time:** 6 kartu KPI harian (Pemasukan Voucher, Invoice, Pengeluaran, Voucher Online, PPPoE-DHCP Online, Pelanggan Terisolir), grafik tren pemasukan & pengeluaran bulanan, kesehatan PostgreSQL/RADIUS/Redis, dan feed audit log.
- **Data Pelanggan & FreeRADIUS Sync:** Manajemen akun PPPoE/DHCP/Hotspot, kredensial `Username` & `Password` terenkripsi (AES-256-GCM) dengan tombol lihat/salin cepat, 8 filter ala RLRadius, aksi massal (`MENU`), export `/ppp secret add` (`.rsc`), isolir otomatis & CoA/PoD.
- **Hotspot Voucher:** Profil hotspot, generator batch voucher & kartu cetak dengan template HTML tersanitasi, monitoring voucher online/offline/terjual, serta ganti router massal.
- **Billing, Invoice & Payment Gateway (Tripay):** Generate invoice prorata/siklus tetap/siklus bulan, pembayaran rapel, diskon, dispensasi, kuitansi/invoice siap cetak, transaksi & callback Tripay, serta mutasi mitra/reseller.
- **WhatsApp Gateway (Fonnte):** Antrean BullMQ (`waQueue`) dengan kunci klaim atomik dan deduplikasi 60 detik untuk mencegah pengiriman berulang, WA Blast, serta template notifikasi otomatis (`REGISTRASI`, `INVOICE`, `ISOLIR`, `LUNAS`, `OTP`).
- **FTTH, OLT, GenieACS & LibreQoS:** Peta interaktif Leaflet (OSM Street / ESRI Satelit) untuk Pelanggan & ODP/ODC + GPS Coordinate Picker, monitoring OLT SNMP, manajemen ONT TR-069 GenieACS (RX Power, Summon, Wi-Fi, Reboot, Factory Reset), integrasi LibreQoS, dan tiket gangguan + notifikasi Bot Telegram.
- **Keamanan & RBAC:** Autentikasi JWT + sesi database, enkripsi secret NAS/PG/WA, RBAC granular per modul, IP/CIDR admin whitelist, rate limiting Redis, audit log, dan Portal Pelanggan dengan verifikasi OTP WhatsApp.

## Tech Stack

| Layer | Teknologi |
|-------|-----------|
| **Frontend** | Next.js 15 (App Router), React, TypeScript, Tailwind CSS, Leaflet |
| **Backend API** | Fastify, TypeScript, Prisma ORM, Zod |
| **Worker Queue** | Redis 7 + BullMQ (CoA/PoD & Fonnte WhatsApp) |
| **Database** | PostgreSQL 16 (`billing_db` & `radius_db`) |
| **RADIUS Server** | FreeRADIUS (`rlm_sql` PostgreSQL + CoA/PoD) |
| **Deployment** | Docker Compose & Cloudflare Tunnel (`cloudflared`) |

## Struktur Monorepo

- `apps/web` — Dashboard & Portal Next.js (port `4100/tcp`)
- `apps/api` — Fastify REST API & BullMQ Worker (port `4101/tcp`)
- `packages/shared` — Skema validasi Zod, konstanta RBAC, & tipe bersama
- `infra/freeradius` — Konfigurasi & entrypoint FreeRADIUS (`1812-1813/udp`)
- `infra/postgres` — Skrip inisialisasi database (`billing_db` & `radius_db`)

## Quick Start (Docker Compose)

1. Salin file contoh konfigurasi environment dan isi kredensial kuat:
   ```bash
   cp .env.example .env
   ```
2. Bangun dan jalankan seluruh layanan:
   ```bash
   docker compose up -d --build
   ```
3. Cek kesehatan layanan:
   ```bash
   docker compose ps
   curl -s http://127.0.0.1:4101/api/health
   ```

## Pengembangan & Pengujian Lokal

```bash
npm install
npm run build:shared
npm run typecheck
npm test
npm run build
```

## Backup & Restore Database

```bash
# Backup billing_db & radius_db
docker compose exec -T postgres pg_dump -U momonet_admin billing_db > billing_backup.sql
docker compose exec -T postgres pg_dump -U momonet_admin radius_db > radius_backup.sql

# Restore
cat billing_backup.sql | docker compose exec -T postgres psql -U momonet_admin -d billing_db
cat radius_backup.sql | docker compose exec -T postgres psql -U momonet_admin -d radius_db
```
