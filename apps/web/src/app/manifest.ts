import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Portal Pelanggan & Billing Internet",
    short_name: "Portal ISP",
    description:
      "Cek tagihan internet, top-up saldo, kelola Wi-Fi rumah, dan layanan bantuan pelanggan.",
    start_url: "/portal",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0d9488",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml"
      }
    ]
  };
}
