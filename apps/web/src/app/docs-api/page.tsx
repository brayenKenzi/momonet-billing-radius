import { AppShell } from "@/components/layout/AppShell";
import { StatusBadge, Surface } from "@/components/ui/primitives";

const ENDPOINTS = [
  { method: "POST", path: "/api/rest/v1/client/request-otp", desc: "Kirim OTP WhatsApp ke nomor pelanggan" },
  { method: "POST", path: "/api/rest/v1/client/login", desc: "Login Portal Pelanggan (OTP / Password) → Bearer JWT" },
  { method: "GET", path: "/api/rest/v1/client/dashboard", desc: "Profil layanan, tagihan, dan tiket pelanggan" },
  { method: "GET", path: "/api/rest/v1/client/tagihan/:invoiceId/channels", desc: "Daftar channel Tripay (QRIS, VA)" },
  { method: "POST", path: "/api/rest/v1/client/tagihan/:invoiceId/pay", desc: "Buat transaksi bayar Tripay" },
  { method: "POST", path: "/api/rest/v1/client/tiket", desc: "Buat tiket gangguan baru dari pelanggan" },
  { method: "GET", path: "/api/rest/v1/client/wifi", desc: "Lihat SSID & status ONT tertaut GenieACS" },
  { method: "POST", path: "/api/rest/v1/client/wifi/:serviceNumber", desc: "Ubah SSID / Password Wi-Fi 2.4GHz & 5GHz via GenieACS" },
  { method: "POST", path: "/api/webhooks/tripay", desc: "Callback Webhook Tripay (X-Callback-Signature HMAC-SHA256)" }
];

export default function DocsApiPage() {
  return (
    <AppShell
      title="Dokumentasi REST API"
      subtitle="Referensi endpoint integrasi Portal Pelanggan (/api/rest/v1/client/*) & Webhook Tripay."
    >
      <Surface className="overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
            <tr>
              <th className="px-5 py-3 font-semibold">Method</th>
              <th className="px-5 py-3 font-semibold">Endpoint</th>
              <th className="px-5 py-3 font-semibold">Deskripsi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {ENDPOINTS.map((e) => (
              <tr key={e.path}>
                <td className="px-5 py-3">
                  <StatusBadge tone={e.method === "GET" ? "emerald" : "sky"}>{e.method}</StatusBadge>
                </td>
                <td className="px-5 py-3 font-mono text-xs">{e.path}</td>
                <td className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300">{e.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Surface>
    </AppShell>
  );
}
