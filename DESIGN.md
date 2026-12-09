# DESIGN.md — MomoNet RADIUS Design System

**Arah Desain:** *Crisp Technical Precision*  
Operasi jaringan & billing ISP harian yang tenang, padat informasi, mudah dipindai, segar, dan profesional — tanpa dekorasi berlebihan (*no AI slop*, tanpa gradien ungu-biru generik, tanpa kartu bersarang di dalam kartu).

---

## 1. Palet Warna Multi-Dimensi (Light & Dark)

| Token | Light Mode | Dark Mode | Penggunaan |
|---|---|---|---|
| `--bg-canvas` | `#F8FAFC` (Slate 50) | `#0B1120` (Deep Slate) | Latar belakang utama kanvas halaman |
| `--bg-surface` | `#FFFFFF` | `#111827` (Gray 900) | Kartu, tabel, modal, sidebar, topbar |
| `--bg-subtle` | `#F1F5F9` (Slate 100) | `#1E293B` (Slate 800) | Header tabel, hover bar, input muted |
| `--border-hairline` | `#E2E8F0` (Slate 200) | `#1E293B` (Slate 800) | Garis pemisah 1px antar elemen |
| `--text-primary` | `#0F172A` (Slate 900) | `#F8FAFC` (Slate 50) | Judul, angka KPI, teks utama |
| `--text-secondary` | `#475569` (Slate 600) | `#94A3B8` (Slate 400) | Label, subjudul, deskripsi sekunder |
| `--accent-primary` | `#0D9488` (Teal 600) | `#14B8A6` (Teal 500) | Aksi primer, active nav, fokus input |
| `--status-online` | `#10B981` (Emerald 500) | `#34D399` | Online, Lunas (`Paid`), Aktif |
| `--status-warn` | `#F59E0B` (Amber 500) | `#FBBF24` | `Unpaid`, Pending, Dispensasi |
| `--status-danger` | `#E11D48` (Rose 600) | `#FB7185` | Terisolir, Offline, Gagal, Error |
| `--status-info` | `#0284C7` (Sky 600) | `#38BDF8` | PPPoE, Hotspot Voucher, Info |

---

## 2. Tipografi & Numerik

- **UI Font:** `Plus Jakarta Sans`, system sans fallback.
- **Monospace Font:** `JetBrains Mono` untuk IP Address, MAC Address, Nomor Invoice, Username PPPoE/Voucher, `Mikrotik-Rate-Limit`, dan Nominal/Kode Unik.
- **Tabular Numerals:** Wajib menerapkan `font-variant-numeric: tabular-nums` pada seluruh KPI, tabel nominal Rupiah, uptime, dan jam server WITA agar digit tidak bergeser saat diperbarui.
- **Text Wrapping:**
  - `text-wrap: balance` pada judul halaman & judul kartu.
  - `text-wrap: pretty` pada deskripsi singkat & empty state.

---

## 3. Geometri, Elevasi, & Motion

- **Concentric Radius:**
  - Kontainer luar / kartu / modal: `16px` (`rounded-2xl`)
  - Elemen internal / tombol / input / item sidebar: `10px` (`rounded-xl`) atau `8px` (`rounded-lg`)
- **Borders & Shadows:** Gunakan border hairline 1px sebagai pemisah utama, ditambah shadow berlapis sangat halus hanya pada modal, popover, dan dropdown.
- **Explicit Transitions (Dilarang `transition: all`):**
  - Gunakan hanya properti spesifik (`transition-colors`, `transition-transform`, `transition-shadow`) dengan `duration-150 ease-out`.
  - Tactile button press: `active:scale-[0.98]`.
- **Hit Areas:** Tombol aksi dan kontrol tabel/navigasi memiliki tinggi/area klik minimal `40px` (`min-h-[40px]` / `h-10`) dan tetap nyaman di mobile maupun desktop.

---

## 4. Kontrak State & Komponen

Setiap halaman operasional wajib menangani 4 state secara eksplisit:
1. **Loading:** Skeleton terstruktur yang menjaga tinggi layout (tidak lompat).
2. **Empty:** Penjelasan ringkas mengapa data kosong + tombol CTA langsung (mis. "Tambah Router MikroTik").
3. **Error:** Pesan kesalahan spesifik yang dapat dimengerti operator + tombol "Coba Lagi".
4. **Success / Feedback:** Toast notifikasi ringan + pembaruan data otomatis tanpa reload penuh.
