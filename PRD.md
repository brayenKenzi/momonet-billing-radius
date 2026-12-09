# Product Requirements Document (PRD): Sistem Billing ISP & Manajemen RADIUS

**Versi Dokumen:** 2.2 (Audited — Bebas Konflik Port/Konfigurasi & Keputusan Phase 1 Final)  
**Tanggal:** 9 Desember 2026  
**Referensi Sistem Acuan:** RLRadius (`momonet.rlradius.app`, v4.03.07.2026)  
**Target Layanan:** PPPoE, DHCP, & Hotspot Voucheran  
**Perangkat NAS Utama:** MikroTik RouterOS (v6 & v7)  
**Target Skala:** 500 – 2.500 Pelanggan Aktif (+ ribuan sesi voucher)

---

## 1. Ringkasan Eksekutif & Matriks Paritas

### 1.1 Visi Produk
Membangun sistem **Billing ISP & Manajemen FreeRADIUS mandiri** yang menyamai kelengkapan fitur operasional sistem lama (**RLRadius**) namun dimiliki sepenuhnya (*self-hosted / private cloud*), tanpa biaya lisensi per pelanggan/kuota sesi, serta dilengkapi peningkatan teknis pada **isolir/buka isolir real-time via RADIUS CoA/PoD**, **integrasi LibreQoS**, dan **modul Keuangan operasional** yang utuh.

### 1.2 Matriks Paritas (RLRadius vs Custom Build)

| Area Fitur | Paritas 1:1 dengan RLRadius | Peningkatan di Sistem Custom |
|---|---|---|
| **Lisensi & Kuota** | UI manajemen lisensi/info sistem | **Tanpa batasan kuota** sesi online, jumlah voucher, pelanggan, atau jumlah router NAS. |
| **Layanan Pelanggan** | PPPoE, DHCP, Hotspot berlangganan + siklus tetap/profile/bulan, prorata, kode unik | Validasi ketat lifecycle & sinkronisasi satu arah ke FreeRADIUS SQL. |
| **Voucher & Mitra** | Batch generator, outlet, cetak HTML/CSS (`#placeholder#`), saldo deposit, limit hutang, komisi | Performa query stok voucher cepat untuk ribuan kode & audit mutasi saldo atomik. |
| **Isolir & Pemicu Otomatis** | Jam isolir, grace/dispensasi, sambung dari tgl bayar/isolir | **Native Worker + RADIUS CoA/PoD (UDP 3799)** langsung dari server tanpa bergantung scheduler `/tool fetch` MikroTik. |
| **Pembayaran Otomatis** | Payment Gateway (Tripay, Duitku, Xendit, Pronpay) + Mutasi Bank (Moota.co, MutasiBank + Kode Unik) | **Idempotency key & verifikasi signature** ketat pada seluruh webhook PG/Mutasi Bank. |
| **Infrastruktur & QoS** | Map Pelanggan & ODP, ODC/ODP, OLT (SNMP), GenieACS (TR-069) | Tambahan integrasi **LibreQoS** (`ShapedDevices.csv`/API) dengan aturan satu sumber *shaping*. |
| **Keuangan & Laporan** | Rekap harian/bulanan, BHP/USO, Transaksi Kas | **Modul Keuangan Laba/Rugi & Arus Kas** langsung tersedia (tidak lagi berstatus *Coming Soon*). |

---

## 2. Peta Navigasi & Struktur 20 Modul

Struktur navigasi Admin Panel mengikuti pola 20 menu utama RLRadius agar tim operasional (Admin, Kasir, CS, Teknisi/NOC, Mitra) langsung familier tanpa kurva belajar berat:

1. **Dashboard** (`/home`)
2. **Router** (`/servernas`)
3. **Mitra** (`/mitra`)
4. **Voucher** *(dropdown 6 sub-modul)*:
   - Profile Voucher (`/profile/voucher`)
   - Stok Voucher (`/voucher/stok`)
   - Voucher Terjual (`/voucher/terjual`)
   - Voucher Online (`/voucher/online`)
   - Voucher Offline (`/voucher/offline`)
   - Template (`/voucher/template`)
5. **Langganan** *(dropdown 5 sub-modul)*:
   - Profile Langganan (`/profile/langganan`)
   - Data Langganan (`/langganan` & `/langganan/add`)
   - Stop Langganan (`/langganan/stop`)
   - Langganan Online (`/langganan/online`)
   - Langganan Offline (`/langganan/offline`)
6. **Map** *(dropdown 2 sub-modul)*:
   - Map Pelanggan (`/map/pelanggan`)
   - Map ODP (`/map/odp`)
7. **ODP** (`/odp` — termasuk manajemen ODC)
8. **OLT** (`/olt`)
9. **GenieACS** (`/acs`)
10. **Tiket** (`/tiket`)
11. **Billing** *(dropdown 6 sub-modul)*:
    - Invoice Unpaid (`/invoice/unpaid`)
    - Invoice Paid (`/invoice/paid`)
    - TopUp Saldo (`/invoice/topup`)
    - Mutasi Saldo (`/mutasi`)
    - Kupon Diskon (`/kupon`)
    - Transaksi PG (`/billing/pgtransaksi/:vendor`)
12. **Keuangan** (`/keuangan`)
13. **Transaksi** (`/transaksi`)
14. **WhatsApp** (`/whatsapp`)
15. **Setting** (`/setting` — 5 tab utama)
16. **Tools** (`/tools`)
17. **Admin** (`/admin`)
18. **Logs** (`/log`)
19. **Dok. API** (`/docs/rest-api`)
20. **About** (`/about`)
- *Utility Header:* **MyAccount** (`/myaccount`), Notifikasi, Toggle Light/Dark, Fullscreen, Waktu Server real-time, & Banner peringatan jika 2FA/OTP belum aktif.

---

## 3. Arsitektur Sistem & Topologi Integrasi

### 3.1 Diagram Arsitektur Sistem

```mermaid
flowchart LR
    ADM["Admin / CS / Finance / NOC / Mitra"] --> WEB["Web Admin & PWA"]
    CUST["Pelanggan End-User"] --> PORTAL["Portal Pelanggan & REST API (HMAC + Bearer)"]

    WEB --> API["Backend API & RBAC Engine"]
    PORTAL --> API

    API --> DB["App Database (PostgreSQL / MySQL)"]
    API --> QUEUE["Worker Queue & Scheduler (Cron / Job Queue)"]

    QUEUE --> PG["Payment Gateway (Tripay / Duitku / Xendit / Pronpay)"]
    QUEUE --> BANK["Mutasi Bank (Moota.co / MutasiBank)"]
    PG -- "Webhook (Signature + Idempotent)" --> API
    BANK -- "Webhook Kode Unik" --> API

    QUEUE --> WA["WhatsApp Gateway (Fonnte / Cloud API)"]
    QUEUE --> TG["Telegram Bot Teknisi"]
    WA --> CUST

    API -- "Sync 1 Arah (Source of Truth)" --> RADDB["FreeRADIUS SQL (radcheck / radreply / radacct / nas)"]
    RAD["FreeRADIUS Server (UDP 1812 Auth / 1813 Acct)"] <--> RADDB
    QUEUE -- "CoA / Disconnect-Request (UDP 3799)" --> MT["MikroTik NAS v6/v7 (PPPoE / DHCP / Hotspot)"]
    MT <--> |"RADIUS UDP 1812 / 1813"| RAD

    subgraph MGMT["Jalur Manajemen Privat (VPN / WireGuard / MGMT VLAN)"]
        API --> MT_SNMP["MikroTik SNMP / Script"]
        API --> OLT["OLT (SNMP Read/Write)"]
        API --> ACS["GenieACS (TR-069 NBI)"]
        API --> LQOS["LibreQoS (ShapedDevices.csv / API)"]
    end
```

### 3.2 Prinsip Jaringan & Keamanan Kritis
1. **Jalur Manajemen Privat Wajib:** Koneksi dari server Billing/RADIUS ke MikroTik NAS, OLT, GenieACS, dan LibreQoS **wajib** melalui VPN (WireGuard/IPSec) atau VLAN manajemen privat. Dilarang membuka Winbox, API router, SNMP, atau port RADIUS ke internet publik.
2. **Kemandirian Plane RADIUS:** FreeRADIUS tetap melayani autentikasi dan accounting langsung ke SQL meskipun aplikasi web sedang restart atau update.
3. **Billing sebagai Single Source of Truth:** Semua perubahan paket, status isolir, atau voucher di Billing disinkronkan satu arah ke tabel FreeRADIUS.

---

## 4. Spesifikasi Fungsional Mendalam per Modul

### 4.1 Dashboard (`/home`)
- **Ringkasan Hari Ini (Live — 6 Kartu):**
  1. Pemasukan Voucher (`Rp...`)
  2. Pemasukan Invoice (`Rp...`)
  3. Pengeluaran Kas (`Rp...`)
  4. Voucher Online (jumlah sesi aktif)
  5. PPPoE-DHCP Online (jumlah sesi aktif)
  6. Pelanggan Terisolir (jumlah akun expired/isolated)
- **Widget Log Aplikasi:** Aktivitas terbaru admin & sistem (login, pelunasan, isolir, rollback) + shortcut ke `/log`.
- **Widget Transaksi Bulan Ini:** Total Pemasukan, Total Pengeluaran, Total Profit bulan berjalan.
- **Grafik Pemasukan & Pengeluaran:** Visualisasi perbandingan bulanan dengan filter Bulan (`JANUARI–DESEMBER`) & Tahun.
- **Panel Kesehatan Server & RADIUS:** Status proses FreeRADIUS, status antrean worker WA/CoA, status konektivitas NAS MikroTik, dan penggunaan CPU/RAM/Disk server.

### 4.2 Router / NAS (`/servernas`)
- Manajemen router MikroTik RouterOS v6 & v7:
  - Kolom: `Nama Router`, `Tipe Koneksi`, `IP Address`, `Secret` (terenkripsi di DB, dimasking di UI), `Status Online`, `Script`, `SNMP`.
  - Aksi massal (`Set Aktif`, `Non Aktif`, `Hapus`), `Tambah Router`, pengaturan `Server/VPN`, `Static Routing`, dan modal `Tips/Panduan VPN` + generator script konfigurasi RouterOS (RADIUS incoming port 3799, auth/acct, profile/NAT isolir).

### 4.3 Mitra / Reseller & Biller (`/mitra`)
- Manajemen agen/reseller voucher maupun biller penagih tagihan:
  - Data utama: `ID`, `Status` (Aktif/Nonaktif), `Status OTP`, `Nama`, `Kategori`, `Stok Voucher`, `Phone`, `Email`, `Alamat`, `Saldo Deposit`, `Limit Hutang`, `Kode Unik`, `Komisi`, plus jejak sesi login terakhir (`Waktu Login`, `Perangkat`, `IP Address`, `Last Login`).
  - Mendukung pemotongan saldo mitra otomatis untuk pembelian stok voucher maupun pembayaran invoice pelanggan (baik *recurring* maupun *one-time*).

### 4.4 Modul Voucher / Hotspot (6 Sub-modul)
1. **Profile Voucher (`/profile/voucher`):**
   - Konfigurasi `Nama Profile`, `Group`, `Address-List`, `Rate Limit` (`Mikrotik-Rate-Limit`), `Shared` (`Simultaneous-Use`), `Kuota`, `Durasi`, `Masa Aktif`, `HPP`, `Komisi Mitra`, `Harga Jual`, serta counter jumlah voucher.
2. **Stok Voucher (`/voucher/stok`):**
   - Filter: Search, Tanggal Pembuatan, Mitra, Router (`ALL ROUTER`/per NAS), pagination `10–500`.
   - Aksi lengkap: `Buat VC` (batch generator), `Buat User`, `Kelola Outlet`, `Cetak Terpilih / Print`, `Lock MAC` / `Unlock MAC`, `Set Aktif / Non Aktif`, `Ganti Router`, `Import / Export`, `Riwayat`, dan modal **`Setting Hotspot`** (Nama Hotspot, DNS Name MikroTik, Upload Logo JPG/PNG max 100KB, Nomor CS).
3. **Voucher Terjual (`/voucher/terjual`):**
   - Melacak kode yang sudah aktif/terjual beserta `Tgl Aktif`, `Tgl Expired`, `MAC Address`, `Mitra`, `Outlet`, `HPP`, `Komisi`, `Harga`, serta fitur `Rekap`, `Laporan`, dan `Export`.
4. **Voucher Online (`/voucher/online`) & Voucher Offline (`/voucher/offline`):**
   - Monitoring sesi dari `radacct`: `Uptime`, `Upload/Download`, `Router`, `Interface`, `IP Address`, `MAC Addr`, `Last Connected`, `Last Update`, dan `Reason` (saat offline).
   - Aksi pada sesi online: `Kick User` (Disconnect-Request UDP 3799), `Hapus` sesi macet (*stale session*), dan `Sinkronkan`.
5. **Template Voucher (`/voucher/template`):**
   - Editor HTML/CSS berbasis 3 blok (`HEADER`, `ROW`, `FOOTER`) dengan dukungan QR Code (`qrious`) dan tombol `Preview`, `Tambah`, `Update`, `Hapus`.
   - Mendukung placeholder dinamis: `#username#`, `#password#`, `#profile#`, `#harga#`, `#aktif#`, `#durasi#`, `#kuota#`, `#color#`, `#dns#`, `#hsname#`, `#printdate#`, `#printtime#`, `#mitra#`, `#outlet#`, `#nomor#`, `#logo#`, `#kode#`, `#mitraphone#`, `#csphone#`, serta blok kondisional `#kodevoucher#...#kodevoucher#` dan `#usernamepassword#...#usernamepassword#`.

### 4.5 Modul Langganan — PPPoE / DHCP / Hotspot Berlangganan (5 Sub-modul)
1. **Profile Langganan (`/profile/langganan`):**
   - Kategori `Tipe` (`Rumahan`, `Bisnis`, `Dedicated`) dan `Media` (`Fiber Optic`, `Koaksial`, `Wireless`, `Twisted Pair`, `Satelit`).
   - Parameter teknis & bisnis: `Group`, `Rate Limit`, `Shared`, `Masa Aktif`, `HPP`, `Komisi`, `Harga`, serta jumlah pelanggan aktif.
2. **Data Langganan (`/langganan` & `/langganan/add`):**
   - Data terintegrasi: `No. Layanan`, `Pelanggan`, `Kategori (PPP/DHCP/HOTSPOT)`, `Media/Tipe`, `Profile`, `Jenis Tagihan`, `Siklus`, `Tgl Aktif`, `Tgl Isolir`, `Username/Password`, `IP Address` (dinamis/statis), `MAC Address`, `Router`, `Server`, `ACS`, `Address List`, `Wilayah`, `Koordinat`, `Alamat Pasang`, `Tgl Pasang`, `Mitra`, `Kode Unik`, `Note`.
   - Filter cepat: Wilayah, Mitra, Tipe, Router, dan Status (`All Data`, `User PPP`, `User DHCP`, `User Hotspot`, `PSB Bulan Ini`, `User Aktif`, `Non Aktif`, `Isolir System`, `Isolir Manual`, `Prabayar`).
   - Aksi operasional: `Print Stiker ONT`, `Ganti Wilayah`, `Ganti Router`, `Address List`, `Ubah Siklus`, `Ubah Jenis Tagihan`, `Set Aktif/Non Aktif`, `Set Isolir Manual` / `Buka Isolir Manual`, `Import/Export`, `Simulator Billing`, dan `Secret`.
   - **Pengaturan Aturan Billing Global (`SET BILLING`):**
     - **Jenis Tagihan Default:** `Prabayar` / `Pascabayar` / `Semua Jenis`.
     - **Siklus Tagihan:** `Siklus Profile`, `Siklus Tetap`, atau `Siklus Bulan` (tanggal isolir dapat dipilih `3–25`).
     - **Terbit Invoice:** Terjadwal otomatis sebelum jatuh tempo (default **H-5**).
     - **Hitung Prorata:** Opsi `Ya/Tidak` untuk registrasi baru, upgrade, downgrade, dan stop berlangganan.
     - **Pengaturan PPN:** `Semua Wajib PPN`, `Semua Tanpa PPN`, atau `Pilihan Per Pelanggan` + tarif PPN (%).
     - **Perpanjangan Invoice Suspended:** Pilihan bisnis krusial antara **`Sambung dari Tgl Bayar`** vs **`Sambung dari Tgl Isolir`**.
     - **Jam Isolir & Suffix Username:** Penentuan jam eksekusi isolir (zona waktu server, default pergantian status 00:01) dan suffix otomatis username PPPoE.
     - **Potong Saldo Mitra:** Pengaturan terpisah untuk invoice `Recurring` dan invoice `One-Time`.
3. **Stop Langganan (`/langganan/stop`):** Arsip pelanggan berhenti permanen (`Tgl Daftar`, `Tgl Stop`, `Note`) agar histori invoice tetap utuh sementara akun RADIUS dinonaktifkan.
4. **Langganan Online (`/langganan/online`) & Offline (`/langganan/offline`):** Monitoring sesi real-time, aksi `Kick` (CoA/PoD), `Hapus` sesi stale, `Sinkronkan`, dan pelacakan `Reason` pemutusan sesi offline.

### 4.6 Integrasi FreeRADIUS, Isolir CoA/PoD & Infrastruktur FTTH/QoS
1. **Atribut RADIUS MikroTik:**
   - Menggunakan atribut standar: `Mikrotik-Rate-Limit`, `Mikrotik-Group`, `Mikrotik-Address-List`, `Framed-Pool`, `Framed-IP-Address`, `Session-Timeout`, `Simultaneous-Use`, `Mikrotik-Total-Limit`, dan `Acct-Interim-Interval` (rekomendasi **300–900 detik**).
2. **Alur Isolir & Buka Isolir Otomatis (CoA/PoD):**
   - **Isolir:** Worker scheduler mengecek invoice melewati `jatuh_tempo + dispensasi` → status menjadi `isolated` → ubah grup/atribut RADIUS ke profil `ISOLIR` (`Mikrotik-Address-List += "ISOLIR"` untuk redirect halaman bayar via NAT MikroTik) → kirim **Disconnect-Request (PoD) / CoA ke UDP 3799** NAS tempat user aktif → log hasil eksekusi & retry bila gagal.
   - **Buka Isolir:** Pembayaran valid (PG webhook / Moota / kasir) → invoice `paid`, status kembali `active` → kembalikan grup/atribut RADIUS ke profil aktif → kirim **PoD/CoA UDP 3799** → koneksi pelanggan pulih dalam **< 30 detik**.
3. **Map Pelanggan (`/map/pelanggan`) & Map ODP (`/map/odp`):** Peta interaktif berbasis Leaflet dengan pencarian username pelanggan dan filter wilayah.
4. **ODP & ODC (`/odp`):** Manajemen port ODC/ODP (`Kode ODP`, `Merek`, `ODC/Port`, `Jml Port`, `Terisi`, `Kosong`, `Okupansi %`, `Wilayah`, koordinat).
5. **OLT (`/olt`):** Konfigurasi OLT via SNMP (`Vendor`, `Model`, `Jenis`, `IP Remote`, `Port`, `Community Read/Write`, `Get Script`), pemantauan status ONU (`Online`, `LOS`, `DyingGasp`) dan redaman optik (`Rx/Tx`).
6. **GenieACS (`/acs`):** Integrasi NBI TR-069 menampilkan `Username`, `IP PPPoE`, `IP TR069`, `SN ONU`, `PON`, `Manufaktur`, `Type`, `SSID`, `User Terhubung`, `RX ONU`, `Temp`, `Uptime`, `Last Inform`, `Device ID`, `Tags`. Aksi NOC/CS: `Summon`, `Reboot`, `Reset`, `Delete`, `Sinkron`, `DHCP43`, plus ubah SSID/password Wi-Fi 2.4GHz & 5GHz.
7. **LibreQoS (Traffic Shaping Terpusat):**
   - Sinkronisasi daftar subscriber aktif (IP, parent node/AP, kecepatan download/upload paket) ke skema `ShapedDevices.csv` atau API LibreQoS sesuai versi terpasang.
   - **Aturan Arsitektur Satu Sumber Shaping:** Jika LibreQoS aktif sebagai *shaper* utama, hindari *double shaping* dengan menonaktifkan/melepas `Mikrotik-Rate-Limit` yang bertabrakan di RouterOS serta pastikan **FastTrack** dan **bridge hardware offload** di MikroTik diverifikasi agar trafik pelanggan tidak melewati jalur bypass.

### 4.7 Tiket Gangguan & Bot Telegram (`/tiket`)
- Pengelolaan tiket dari CS maupun Portal Pelanggan:
  - Status: `Baru`, `Open`, `In Progress`, `Pending`, `Selesai`.
  - Kolom & metrik SLA: `No. Tiket`, `Pelanggan`, `WhatsApp`, `Judul`, `Prioritas`, `No. Layanan`, `Tgl Dibuat`, `Teknisi`, **`Response Time`**, **`Resolution Time`**, `Pembuat`.
  - Integrasi notifikasi grup **Telegram Teknisi** (setting ID grup Telegram, verifikasi kode pairing, test kirim pesan, penugasan & update tiket).

### 4.8 Billing, Payment Gateway, Mutasi Bank & Keuangan
1. **Invoice Unpaid (`/invoice/unpaid`):**
   - Kolom: `Status` (`Unpaid`/`Suspended`), `Invoice`, `No. Layanan`, `Pelanggan`, `Profile`, `Mitra`, `Kategori`, `Tgl Terbit`, `Jth Tempo`, `Dispensasi`, `Subtotal`, `Diskon`, `PPN`, `Kode Unik`, `Total`, `Note`.
   - Aksi khas operasional ISP: `Bayar`, `Print`, **`Rapel`** (bayar beberapa bulan sekaligus), `Utang`, `Rekening`, `Diskon`, **`Dispensasi`** (perpanjang batas waktu sebelum isolir), `Tagih WA`, `Export`, `Inv Baru`.
2. **Invoice Paid (`/invoice/paid`):**
   - Pencatatan lengkap `Tgl Bayar`, `Admin`, `Cara Bayar`, `Channel`, `Rekening`, `Fee Adm`, `PG Reference`.
   - Aksi: `Print`, `Notif WA`, `Export`, `Rekap Harian`, `Rekap Bulanan`, `Laporan`, dan **Laporan `BHP/USO`** (kepatuhan regulasi PNBP BHP Telekomunikasi & USO ISP).
3. **TopUp Saldo (`/invoice/topup`) & Mutasi Saldo Mitra (`/mutasi`):** Pencatatan top-up deposit mitra beserta buku mutasi `Kredit`, `Debet`, dan `Saldo` berjalan.
4. **Kupon Diskon (`/kupon`):** Kode promo dengan nilai diskon, minimum transaksi, masa berlaku/expired, dan pelacakan invoice pemakai.
5. **Transaksi PG (`/billing/pgtransaksi/:vendor`) & Mutasi Bank Otomatis:**
   - Mendukung vendor PG (`Tripay`, `Duitku`, `Xendit`, `Pronpay`) mode `Sandbox/Produksi` untuk VA Bank, QRIS, Retail (Alfamart/Indomaret), dan E-Wallet, lengkap dengan rincian `Fee Merchant`, `Fee Customer`, `Diterima`, `Pay Code`, serta **webhook idempoten** berbasis signature & referensi eksternal.
   - Mendukung rekonsiliasi transfer bank otomatis via **Moota.co** & **MutasiBank** menggunakan pencocokan **3-digit Kode Unik (1–999)**.
6. **Transaksi Kas (`/transaksi`) & Keuangan (`/keuangan`):**
   - Pencatatan kas masuk/keluar operasional non-tagihan (`Kategori`, `Jenis`, `Qty`, `Total`, rekap harian/bulanan).
   - **Modul Keuangan (Upgrade dari RLRadius):** Laporan Laba/Rugi (omzet PPPoE + Voucher vs HPP/komisi mitra + biaya PG + kas keluar operasional), Arus Kas, dan Piutang/Aging Invoice.

### 4.9 WhatsApp Gateway (`/whatsapp`)
- Log pengiriman pesan dengan status (`Dikirim`, `Diterima`, `Dibaca`, `Gagal`) dan aksi `Kirim Ulang`, `Blast`, `Pesan Baru`, `Export`.
- **Konfigurasi Perangkat:** Adapter vendor (Fonnte, WhatsApp Official Cloud API, dll.), token terenkripsi, dan pengaturan **Delay Pengiriman (detik)** melalui antrean worker anti-ban.
- **8 Template Trigger Event (dapat dikustomisasi & *Reset to Default*):**
  1. `NOTIFIKASI REGISTRASI`
  2. `NOTIFIKASI PENAGIHAN`
  3. `NOTIFIKASI ISOLIR`
  4. `NOTIFIKASI LUNAS`
  5. `NOTIFIKASI TIKET MASUK`
  6. `NOTIFIKASI UPDATE TIKET`
  7. `NOTIFIKASI JADWAL PENGERJAAN TIKET`
  8. `NOTIFIKASI KIRIM VOUCHER`

### 4.10 Portal Pelanggan & REST API (`/rest/v1/client/...`)
- **Pengaturan Portal (`/setting` tab Portal Pelanggan):**
  - Banner pesan informasi (maks. 250 karakter) tampil di dashboard portal & API.
  - **4 Mode Login Pelanggan:**
    1. Tanpa Password di Web saja (No. HP/OTP), API tetap wajib password.
    2. Tanpa Password di API saja.
    3. Wajib Password di Web & API.
    4. Tanpa Password di Web & API (OTP WA).
- **API Client Standar (HMAC Key + Bearer Token):**
  - `Dashboard & Layanan`: `GET /rest/v1/client/dashboard`, `GET /rest/v1/client/layanan`, `GET /rest/v1/client/layanan/{nolayanan}`.
  - `Tagihan & Pembayaran`: `GET /rest/v1/client/tagihan`, `GET /rest/v1/client/tagihan/riwayat`, `POST /rest/v1/client/tagihan/panduanbayar`, `GET /rest/v1/client/tagihan/{invoice}/channels`, `POST /rest/v1/client/tagihan/{invoice}/pay`, `POST /rest/v1/client/tagihan/{invoice}/cancel`, `GET /rest/v1/client/tagihan/{invoice}/status`.
  - `Tiket Gangguan`: `GET /rest/v1/client/tiket`, `GET /rest/v1/client/tiket/{id}`, `POST /rest/v1/client/tiket`, `POST /rest/v1/client/tiket/{id}/reply`, `GET /rest/v1/client/tiket/{id}/close`.
  - `Self-Service Wi-Fi (GenieACS)`: `GET /rest/v1/client/wifi`, `POST /rest/v1/client/wifi/{nolayanan}` (lihat & ubah SSID/status/password Wi-Fi 2.4GHz & 5GHz oleh pelanggan).

### 4.11 Setting Sistem, Tools Jaringan, Admin RBAC, Logs & MyAccount
- **Setting (`/setting` — 5 Tab):**
  1. *Pengaturan Utama:* Profil perusahaan, logo light/dark/favicon, konfigurasi PWA (Admin & Client App), nama/jabatan/tanda tangan digital invoice, footer/catatan/watermark invoice, serta **Whitelist IP & Blacklist IP Admin Panel**.
  2. *Custom Domain:* Mapping domain custom + proteksi login **Cloudflare Turnstile**.
  3. *Portal Pelanggan:* Pesan informasi & 4 mode login.
  4. *Integrasi Pembayaran:* Moota.co, MutasiBank, dan Payment Gateway (Vendor, Sandbox/Produksi, Callback URL, IP Whitelist, Merchant/API/Private Key).
  5. *Pengaturan API:* Manajemen `Api Key` & `Secret Key` HMAC dengan IP/CIDR whitelist.
- **Tools (`/tools`):** Utilitas teknis NOC/ISP: IP/CIDR Kalkulator, Kalkulator Burst Limit MikroTik, Kalkulator Load Balance PCC, Whois/Cek IP & Blacklist, Kalkulator MTU/MSS (`Ethernet/PPPoE/VLAN/GRE`), Generator Address-List, BGP Toolkit link, serta DNS/NTP Checker + Download Script.
- **Admin & RBAC (`/admin`):** Manajemen user internal, status online real-time, tombol `Kick` paksa logout sesi aktif, status OTP, dan **Hak Akses Granular per Modul** (Role default: `Administrator`, `Operator`, `Keuangan`, `Teknisi`, + `Tambah Role Baru`).
- **Logs (`/log`):** Audit trail seluruh aktivitas user & worker otomatis (termasuk IP, timestamp, dan detail kejadian).
- **MyAccount (`/myaccount`):** Edit profil, preferensi UI (Light/Dark, Full/Boxed, Vertical/Horizontal sidebar, warna tema), **Keamanan 2FA/OTP** (Google Authenticator, WhatsApp, Telegram), dan manajemen **Trusted Devices**.

---

## 5. Model Data Inti

### 5.1 Entitas Database Aplikasi (`app_db`)
- **Akses & Audit:** `users`, `roles`, `role_permissions`, `user_sessions`, `trusted_devices`, `audit_logs`, `api_keys`.
- **Jaringan & FTTH:** `nas_devices`, `regions` (wilayah), `odcs`, `odps`, `olts`, `acs_servers`, `cpe_mappings`, `libreqos_sync_logs`.
- **Mitra & Voucher:** `mitras`, `outlets`, `voucher_profiles`, `vouchers`, `voucher_batches`, `voucher_templates`, `wallet_mutations`.
- **Langganan & Tiket:** `service_profiles`, `customers`, `subscriptions`, `subscription_stops`, `tickets`, `ticket_replies`.
- **Billing & Keuangan:** `invoices`, `invoice_items`, `coupons`, `payments`, `pg_transactions`, `bank_mutations`, `operating_transactions`, `billing_settings`.
- **Komunikasi & Pengaturan:** `wa_templates`, `wa_logs`, `system_settings`.

### 5.2 Tabel Standar FreeRADIUS SQL (`radius_db`)
- `nas`: Daftar router MikroTik & RADIUS secret.
- `radcheck` & `radreply`: Kredensial PPPoE/DHCP/Voucher (`Cleartext-Password`, `Simultaneous-Use`, `Expiration`) dan IP statis (`Framed-IP-Address`).
- `radgroupcheck` & `radgroupreply`: Atribut profil paket (`Mikrotik-Rate-Limit`, `Framed-Pool`, `Mikrotik-Address-List` untuk grup `ISOLIR`).
- `radusergroup`: Pemetaan username ke grup aktif atau grup `ISOLIR`.
- `radacct` & `radpostauth`: Sesi aktif/histori accounting dan log keberhasilan/kegagalan autentikasi.

---

## 6. Kebutuhan Non-Fungsional (NFR)

1. **Performa & Skalabilitas:** Mampu melayani ≥ **2.500 pelanggan PPPoE aktif** dan **5.000+ sesi voucher** dengan waktu respons autentikasi RADIUS `< 50 ms`, serta kebijakan arsip/partisi berkala tabel `radacct` (misal > 90 hari dipindah ke arsip).
2. **High Availability (HA):** FreeRADIUS dan database autentikasi dirancang terpisah dari proses aplikasi web; tersedia mekanisme backup harian otomatis + failover/secondary RADIUS agar tidak terjadi gangguan login massal saat maintenance.
3. **Keamanan Aplikasi & Data:**
   - Seluruh secret NAS, API key PG/WA/Moota, kredensial OLT/ACS, dan password HMAC dienkripsi (*AES-256*).
   - Validasi input ketat, *parameterized queries*, proteksi brute-force (rate-limit + 2FA/Turnstile), IP whitelist admin/API, dan verifikasi signature + idempotency pada seluruh webhook.
4. **Observabilitas & Reliabilitas Worker:** Dashboard monitoring antrean job (CoA/PoD retry, WA queue, sinkronisasi LibreQoS) dengan alert ke admin/NOC jika terjadi kegagalan berulang.

---

## 7. Roadmap Implementasi Bertahap (4 Fase)

| Fase | Ruang Lingkup & Deliverable Utama |
|---|---|
| **Phase 1 — MVP Core (PPPoE, Billing Engine & Auto-Isolir — Data Baru)** | Manajemen Admin/RBAC & Logs; Router/NAS MikroTik; Profile & Data Langganan PPPoE (pengujian data baru/*greenfield*, tanpa migrasi RLRadius dulu); FreeRADIUS + Isolir/Buka Isolir CoA/PoD otomatis; `SET BILLING` (Siklus, Prorata, PPN, Sambung dari Tgl Bayar/Isolir); Invoice Unpaid/Paid (`Rapel`, `Dispensasi`); PG **Tripay** saja (via pola adapter); WA Gateway **Fonnte** saja & 8 Template. |
| **Phase 2 — Hotspot Voucher, Mitra & Keuangan** | Profile Voucher, Stok & Batch Generator, Outlet, Template Editor HTML/CSS (`HEADER`/`ROW`/`FOOTER` + QR), Voucher Terjual/Online/Offline; Modul Mitra (Deposit, Limit Hutang, Komisi, Mutasi Saldo); Kupon Diskon; Transaksi Kas Operasional; Laporan Keuangan Laba/Rugi & Laporan BHP/USO. |
| **Phase 3 — Portal Pelanggan, Tiket & Pemetaan** | Portal Pelanggan PWA (4 mode login) + REST API HMAC (`/rest/v1/client/...`); Tiket Gangguan (Response/Resolution SLA) + Bot Telegram Teknisi; Manajemen ODC/ODP + Map Pelanggan & Map ODP (Leaflet). |
| **Phase 4 — Otomasi Jaringan & QoS Lanjutan** | Integrasi GenieACS (monitoring ONU, `Summon`/`Reboot`/`Reset`, Self-Service Wi-Fi 2.4GHz/5GHz); OLT Monitoring via SNMP; Integrasi LibreQoS (sinkronisasi + audit satu sumber shaping); Tools Jaringan NOC (`/tools`). |

---

## 8. Risiko Teknis, Mitigasi, & Kriteria Penerimaan (KPI)

### 8.1 Risiko Teknis & Mitigasi
| Risiko | Dampak | Mitigasi |
|---|---|---|
| **CoA / PoD (UDP 3799) gagal mengeksekusi isolir/buka isolir** | Pelanggan sudah bayar tetap terisolir atau penunggak tetap online. | Wajib verifikasi konfigurasi `radius incoming accept=yes port=3799` pada MikroTik + jalur VPN tanpa blokir UDP 3799 + retry queue + panel status gagal untuk NOC. |
| **Webhook PG / Moota masuk ganda** | Invoice lunas tercatat ganda / saldo mitra dobel. | Gunakan *unique constraint* pada `external_ref` + transaksi DB + verifikasi signature & cek status server-to-server. |
| **Tabel `radacct` membengkak** | Halaman Online/Offline lambat dan accounting melambat. | Terapkan indexing pada `username`, `acctstoptime`, `nasipaddress`, `Acct-Interim-Interval` 5–15 menit, dan arsip data tutup > 90 hari. |
| **Double shaping MikroTik Queue vs LibreQoS** | Kecepatan pelanggan turun tidak sesuai paket. | Terapkan kebijakan tunggal: jika LibreQoS aktif, lepaskan rate-limit bertabrakan di MikroTik dan cek FastTrack/bridge hardware offload. |
| **Nomor WA Gateway terblokir** | Pengiriman tagihan dan OTP gagal. | Terapkan worker antrean dengan delay acak terkonfigurasi, batasi jam kirim penagihan, atau gunakan WhatsApp Cloud API resmi. |

### 8.2 Kriteria Penerimaan (KPI)
- **Waktu Buka Isolir Pasca-Bayar:** `< 30 detik` sejak webhook pembayaran valid diterima (target rata-rata `< 10 detik`).
- **Akurasi Transaksi Keuangan:** `100%` webhook valid diproses tepat satu kali tanpa selisih rekonsiliasi.
- **Uptime Autentikasi FreeRADIUS:** `≥ 99.9%` dengan latensi respons lokal `< 50 ms`.
- **Keberhasilan Eksekusi CoA/PoD Otomatis:** `≥ 99%` pada percobaan pertama + retry otomatis.

---

## 9. Spesifikasi Server Target, Tech Stack Final & Strategi Backup/Restore

### 9.1 Spesifikasi Server Target (`momonet` — `10.10.10.7`)
Berdasarkan inspeksi langsung server target:
- **OS & Kernel:** Ubuntu 26.10 (`7.3.0-9-generic x86_64`)
- **Resource Hardware:** CPU **4 Core**, RAM **14 GB** (tersedia ~10 GB, Swap 4 GB), Disk **`/` 114 GB** (sisa **92 GB** / terpakai 15%).
- **Runtime & Infrastruktur Host Eksisting:** Docker + Docker Compose, Nginx, `cloudflared` (Cloudflare Tunnel), Node.js, Python 3.
- **Service Eksisting yang Harus Dijaga & Terintegrasi Lokal:**
  - **GenieACS Lengkap:** `genieacs-cwmp`, `genieacs-nbi`, `genieacs-fs`, `genieacs-ui` + `genieacs-mongo` (`127.0.0.1:27017`).
  - **Layanan ISP & Aplikasi Lain:** `adt-monitoring` (OLT SNMP + Multi-MikroTik), `genieacs-whatsapp` (Baileys), `genieacs-agent` (Telegram), `iptv-*` (`iptv-backend`, `iptv-nginx`, `iptv-mediamtx`), `momonet-short`, dan `momonet-speedtest`.
- **Hardening Wajib Sebelum Produksi:**
  - Ganti password SSH default dan aktifkan autentikasi **SSH Key** (nonaktifkan *password login* SSH jika memungkinkan).
  - Batasi firewall host (`ufw` / `iptables`) agar port RADIUS/CoA & layanan manajemen hanya dapat diakses dari subnet/VPN manajemen NAS MikroTik.

### 9.2 Tech Stack Final yang Direkomendasikan
Dipilih agar fleksibel dikembangkan jangka panjang, stabil untuk ribuan pelanggan, hemat RAM di server bersama service lain, serta sangat mudah di-backup dan di-restore:

| Komponen | Teknologi Terpilih | Alasan Teknis |
|---|---|---|
| **Container & Deployment** | **Docker Compose** terisolasi (`/opt/billing-radius`) | Tidak mencemari/mengganggu service eksisting di host Ubuntu, mudah di-restart atau dipindah ke server baru. |
| **RADIUS Server** | **FreeRADIUS 3.2+** (`rlm_sql_postgresql` + `radclient`) | Standar industri ISP yang terbukti stabil, mendukung atribut MikroTik & eksekusi CoA/PoD (`UDP 3799`) dengan cepat. |
| **Database Tunggal** | **PostgreSQL 16/17** (2 database terpisah: `billing_db` & `radius_db`) | Transaksi ACID kuat untuk mutasi saldo, invoice, dan *idempotent webhook*; mendukung *native table partitioning* untuk tabel `radacct`; serta backup/restore cepat & terkompresi via `pg_dump -Fc` / `pg_restore`. |
| **Queue & Cache** | **Redis 7** (AOF persistence) + **BullMQ** | Antrean job andal untuk jeda pengiriman WA anti-ban, auto-retry CoA/PoD, pemrosesan webhook PG/Moota, dan scheduler billing (`SET BILLING`). |
| **Backend API & Worker** | **TypeScript — Fastify (atau NestJS) + Prisma/Drizzle ORM + Zod** (`pnpm workspaces` monorepo) | Satu bahasa dengan frontend & ekosistem Node/GenieACS eksisting, footprint RAM ringan, performa I/O tinggi, validasi skema ketat, dan migrasi DB terstruktur. |
| **Frontend Admin & Portal (PWA)** | **Next.js (App Router, React + TypeScript) + Tailwind CSS + shadcn/ui + TanStack Table/Query + Leaflet** | UI modern responsif (Light/Dark mode), siap PWA untuk Admin & Portal Pelanggan, cepat merender tabel data ratusan baris & peta ODP/pelanggan. |
| **Reverse Proxy & SSL** | **Nginx + Cloudflared** eksisting di host `10.10.10.7` | Memanfaatkan tunnel & terminasi SSL yang sudah berjalan rapi di server tanpa bentrok port `80/443`. |

### 9.3 Alokasi Port & Isolasi Konfigurasi Anti-Bentrok di `10.10.10.7`
Berdasarkan audit langsung (`ss -tuln`, `docker network ls`, `/etc/nginx/`) pada `10.10.10.7`:
- **Port Eksisting Host yang Terpakai (Wajib Dihindari):**
  - **TCP:** `22, 80, 443, 1935, 3000 (GenieACS UI), 3400, 7547, 7557, 7558, 7559, 7567, 8080, 8085, 8088, 8090, 8099, 8554, 8888, 8889, 8892, 20241, 27017, 34421`.
  - **UDP:** `53, 5514, 8000, 8001, 8189, 8890, 8892, 8893`.
- **Alokasi Port Stack Baru (Bebas Bentrok):** *(Catatan: port `3000/tcp` tidak dipakai karena sudah digunakan oleh GenieACS UI).*

| Service | Binding & Port | Akses & Keterangan |
|---|---|---|
| **FreeRADIUS Auth** | `0.0.0.0:1812/udp` | Hanya dibuka untuk IP/subnet VPN manajemen NAS MikroTik. |
| **FreeRADIUS Acct** | `0.0.0.0:1813/udp` | Hanya dibuka untuk IP/subnet VPN manajemen NAS MikroTik. |
| **Frontend Web & Portal** | `127.0.0.1:4100/tcp` | Di-proxy melalui Nginx / `cloudflared` eksisting (menghindari `3000`). |
| **Backend API** | `127.0.0.1:4101/tcp` | Di-proxy melalui Nginx / `cloudflared` eksisting. |
| **PostgreSQL** | `127.0.0.1:5432/tcp` | Jaringan internal Docker + localhost saja (tidak dibuka ke publik). |
| **Redis** | `127.0.0.1:6379/tcp` | Jaringan internal Docker + localhost saja (tidak dibuka ke publik). |

- **Aturan Isolasi Network, Nginx & Sistem:**
  - **Docker Network Khusus:** Gunakan subnet terpisah **`172.25.0.0/24`** (nama network: `billing_radius_net`) agar tidak bentrok dengan `bridge` (`172.17.0.0/16`), `deploy_default` (`172.18.0.0/16`), maupun LAN `10.10.10.0/24`.
  - **Nginx Vhost Terpisah:** Buat file baru `/etc/nginx/sites-available/billing-radius` (dengan subdomain khusus Billing & Portal) dan **jangan mengubah** konfigurasi eksisting `/etc/nginx/sites-enabled/momonet` maupun `/etc/nginx/conf.d/momonet-cache.conf`.
  - **Direktori & Zona Waktu:** Seluruh project, volume Docker, dan backup ditempatkan terpusat di `/opt/billing-radius` dengan zona waktu seragam `TZ=Asia/Makassar` (WITA).

### 9.4 Strategi Backup & Restore Otomatis (1-Command Recovery)
- **Backup Terjadwal Harian (02:00 WITA):**
  - Dump database terkompresi (`pg_dump -Fc`) untuk `billing_db` dan `radius_db` secara atomik.
  - Arsip terkompresi (`tar.gz`) untuk `.env`, konfigurasi `freeradius/`, dan folder `uploads/` (logo, tanda tangan invoice, bukti tiket).
- **Retensi & Offsite Sync:**
  - Simpan retensi lokal **14–30 hari** di `/opt/billing-radius/backups` (dengan rotasi otomatis).
  - Sinkronisasi offsite otomatis setiap hari menggunakan **`rclone`** ke Google Drive / S3 / server cadangan agar data aman jika disk server rusak.
- **Pemulihan 1 Perintah (`./scripts/restore.sh <archive>`):**
  - Memulihkan `billing_db`, `radius_db` via `pg_restore`, konfigurasi FreeRADIUS, dan folder `uploads/` lalu menjalankan stack Docker dalam target waktu pemulihan **< 10 menit**.
  - **Uji Restore Bulanan:** Simulasi restore ke container/DB uji setiap bulan untuk memastikan file backup valid dan tidak korup.

---

## 10. Checklist Keputusan Sebelum Mulai Coding

Seluruh keputusan awal sudah dikunci dan siap dipakai sebagai dasar pengembangan Phase 1:

- [x] **Tech Stack:** Monorepo TypeScript (`pnpm workspaces`), Backend **Fastify (atau NestJS) + Prisma/Drizzle + Zod**, Worker **Redis 7 + BullMQ**, Frontend **Next.js + Tailwind CSS + shadcn/ui + TanStack Table/Query + Leaflet**, RADIUS **FreeRADIUS 3.2+**.
- [x] **Database Tunggal:** **PostgreSQL 16/17** (`billing_db` & `radius_db`) untuk transaksi ACID, partisi `radacct`, dan backup/restore `pg_dump -Fc` / `pg_restore`.
- [x] **Infrastruktur Hosting & Isolasi:** Server Ubuntu `10.10.10.7` (`momonet`, 4 Core / 14 GB RAM / 92 GB free disk) via **Docker Compose** (`/opt/billing-radius`), subnet `172.25.0.0/24`, port bebas bentrok (`4100/4101/5432/6379/1812/1813`), vhost Nginx terpisah di balik `cloudflared`.
- [x] **Adapter Pembayaran & WA Phase 1:** Menggunakan **Tripay** sebagai Payment Gateway utama dan **Fonnte** sebagai WhatsApp Gateway utama (adapter vendor lain seperti Moota.co, MutasiBank, Duitku, Xendit disiapkan pada fase lanjutan).
- [x] **Strategi Data Awal:** **Greenfield / Data Baru** — tahap awal tanpa migrasi data dari RLRadius; fokus uji coba penuh dengan data uji baru (fitur import migrasi RLRadius ditunda ke fase *cutover* produksi).
