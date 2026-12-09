export type WaTriggerTypeKey =
  | "REGISTRASI"
  | "PENAGIHAN"
  | "ISOLIR"
  | "LUNAS"
  | "TIKET_MASUK"
  | "UPDATE_TIKET"
  | "JADWAL_TIKET"
  | "KIRIM_VOUCHER";

export interface WaTemplateDefinition {
  triggerType: WaTriggerTypeKey;
  order: number;
  title: string;
  variables: string[];
  defaultBody: string;
}

export const RLRADIUS_WA_TEMPLATES: readonly WaTemplateDefinition[] = [
  {
    triggerType: "REGISTRASI",
    order: 1,
    title: "NOTIFIKASI REGISTRASI",
    variables: [
      "{nama_pelanggan}",
      "{nolayanan}",
      "{phone}",
      "{alamat_pasang}",
      "{profile}",
      "{harga}",
      "{jenis_tagihan}",
      "{tgl_aktif}",
      "{tgl_isolir}",
      "{link_client_area}"
    ],
    defaultBody: `Pelanggan Yth,
Kami informasikan bahwa pendaftaran langganan internet anda sudah berhasil dengan rincian sebagai berikut :

No.Layanan : {nolayanan}
Pelanggan : {nama_pelanggan}
No Whatsapp : {phone}
Alamat pasang : {alamat_pasang}
Paket : *{profile} ({harga})*
Jenis tagihan : {jenis_tagihan}
Tgl Aktif : {tgl_aktif}
Tgl Isolir : {tgl_isolir}

Untuk melihat rincian layanan dan pembayaran tagihan silahkan klik link dibawah ini {link_client_area}

Terima kasih telah memilih kami sebagai penyedia layanan internet Anda. Kepuasan Anda adalah prioritas kami 🙏

Apabila ada data yang tidak sesuai mohon untuk menghubungi kami.
Terima kasih.`
  },
  {
    triggerType: "PENAGIHAN",
    order: 2,
    title: "NOTIFIKASI PENAGIHAN",
    variables: [
      "{invoice}",
      "{nama_pelanggan}",
      "{nolayanan}",
      "{profile}",
      "{jatuh_tempo}",
      "{total}",
      "{link_invoice}"
    ],
    defaultBody: `Pelanggan yang terhormat,
Berikut kami sampaikan tagihan anda bulan ini :

Invoice : {invoice}
Pelanggan : {nama_pelanggan}
No.Layanan : {nolayanan}
Profil Internet : {profile}

Total Tagihan : *{total}*
*Pembayaran paling lambat : {jatuh_tempo}*

Silahkan klik link di bawah ini untuk melihat rincian invoice dan pembayaran :
{link_invoice}

Jika anda mengalami kesulitan dalam melakukan pembayaran silahkan hubungi kami kembali.
Terima kasih`
  },
  {
    triggerType: "ISOLIR",
    order: 3,
    title: "NOTIFIKASI ISOLIR",
    variables: [
      "{invoice}",
      "{nama_pelanggan}",
      "{nolayanan}",
      "{profile}",
      "{jatuh_tempo}",
      "{total}",
      "{link_invoice}"
    ],
    defaultBody: `Pelanggan yang terhormat,
Kami informasikan bahwa layanan internet anda saat ini sedang di *ISOLIR* oleh sistem, kami mohon maaf atas ketidaknyamanannya
Agar layanan internet dapat digunakan kembali dimohon untuk melakukan pembayaran tagihan sebagai berikut :

Invoice : {invoice}
Pelanggan : {nama_pelanggan}
No.Layanan : {nolayanan}
Profil Internet : {profile}
Total Tagihan : *{total}*
Tgl jatuh tempo : *{jatuh_tempo}*

Silahkan klik link di bawah ini untuk melihat rincian invoice dan pembayaran :
{link_invoice}

Jika anda mengalami kesulitan dalam melakukan pembayaran silahkan hubungi kami kembali.
Terima kasih`
  },
  {
    triggerType: "LUNAS",
    order: 4,
    title: "NOTIFIKASI LUNAS",
    variables: [
      "{invoice}",
      "{nama_pelanggan}",
      "{nolayanan}",
      "{profile}",
      "{channel}",
      "{tgl_lunas}",
      "{total}",
      "{tgl_isolir}"
    ],
    defaultBody: `Terima kasih 🙏
Pembayaran invoice sudah kami terima

No. Invoice : {invoice}
Pelanggan : {nama_pelanggan}
No. Layanan : {nolayanan}
Profil Internet : {profile}
Carabayar : {channel}
Total dibayarkan : {total}
Tanggal Lunas : {tgl_lunas}

✅ Layanan sudah aktif dan dapat digunakan sampai dengan {tgl_isolir}
✳️ Jika internet belum terhubung silahkan matikan dan hidupkan kembali Modem/ONT

Terima kasih`
  },
  {
    triggerType: "TIKET_MASUK",
    order: 5,
    title: "NOTIFIKASI TIKET MASUK",
    variables: [
      "{no_tiket}",
      "{nolayanan}",
      "{judul}",
      "{deskripsi}",
      "{nama_pelanggan}",
      "{phone}",
      "{alamat}",
      "{tgl_masuk}"
    ],
    defaultBody: `Pelanggan yth,
Tiket laporan anda sudah masuk ke sistem kami.

No tiket : {no_tiket}
Judul : {judul}
Deskripsi : {deskripsi}
No.layanan : {nolayanan}
Pelanggan : {nama_pelanggan}
Whatsapp : {phone}
Alamat : {alamat}
Tgl masuk : {tgl_masuk}

✳️ Tiket anda akan kami proses secepat mungkin
✳️ Setiap proses perubahan tiket akan kami informasikan.
✳️ Pastikan nomor anda selalu aktif agar bisa di hubungi kembali.

Terima kasih.`
  },
  {
    triggerType: "UPDATE_TIKET",
    order: 6,
    title: "NOTIFIKASI UPDATE TIKET",
    variables: ["{no_tiket}", "{status}", "{deskripsi}", "{tgl_update}"],
    defaultBody: `Pelanggan yth,
Berikut kami informasikan update tiket anda.

No tiket : {no_tiket}
Status : {status}
Keterangan : {deskripsi}
Tgl update : {tgl_update}

Terima kasih`
  },
  {
    triggerType: "JADWAL_TIKET",
    order: 7,
    title: "NOTIFIKASI JADWAL PENGERJAAN TIKET",
    variables: ["{no_tiket}", "{status}", "{deskripsi}", "{tgl_pengerjaan}", "{tgl_update}"],
    defaultBody: `Pelanggan yth,
Kami informasikan bahwa tiket anda sedang dalam proses dan akan segera kami tindak lanjuti.

No Tiket : {no_tiket}
Status : {status}
Deskripsi : {deskripsi}
Tgl update : {tgl_update}
Jadwal pengerjaan : {tgl_pengerjaan}

Pastikan nomor anda selalu aktif agar bisa di hubungi kembali.
Terima kasih.`
  },
  {
    triggerType: "KIRIM_VOUCHER",
    order: 8,
    title: "NOTIFIKASI KIRIM VOUCHER",
    variables: [
      "{kode_voucher}",
      "{profile}",
      "{harga_jual}",
      "{masa_aktif}",
      "{limit_quota}",
      "{limit_durasi}",
      "{tgl_aktif}",
      "{tgl_expired}",
      "{outlet}",
      "{url_login}"
    ],
    defaultBody: `Pelanggan Yth,
Berikut rincian pembelian voucher anda :

KODE VOUCHER
*{kode_voucher}*

Paket : {profile} - {harga_jual}
Masa aktif : {masa_aktif}
Limit Kuota : {limit_quota}
Limit Durasi : {limit_durasi}
Tgl diaktifkan : {tgl_aktif}
Tgl Kadaluarsa : {tgl_expired}
Outlet : {outlet}

URL Login : {url_login}
Silahkan hubungkan perangkat anda ke wifi kami dan klik url login diatas.

Terima kasih`
  }
];

export const WA_TEMPLATE_META_BY_TRIGGER: Record<WaTriggerTypeKey, WaTemplateDefinition> =
  Object.fromEntries(RLRADIUS_WA_TEMPLATES.map((tpl) => [tpl.triggerType, tpl])) as Record<
    WaTriggerTypeKey,
    WaTemplateDefinition
  >;
