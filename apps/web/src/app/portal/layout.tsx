import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Portal Pelanggan",
  description:
    "Portal layanan mandiri pelanggan internet untuk cek tagihan, pembayaran online, top-up saldo PPOB, ubah Wi-Fi rumah, dan lapor gangguan.",
  alternates: {
    canonical: "/portal"
  },
  openGraph: {
    title: "Portal Pelanggan Layanan Internet",
    description:
      "Cek tagihan internet, top-up saldo, atur Wi-Fi rumah, dan pantau status koneksi Anda dalam satu portal mandiri.",
    url: "/portal",
    type: "website",
    locale: "id_ID"
  },
  robots: {
    index: true,
    follow: true
  }
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return children;
}
