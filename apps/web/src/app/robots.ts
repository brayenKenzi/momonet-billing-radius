import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = (process.env.PUBLIC_APP_URL || "https://billing.brayenkenzi.my.id").replace(
    /\/+$/,
    ""
  );
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/portal"],
        disallow: [
          "/home",
          "/admin",
          "/setting",
          "/logs",
          "/api/",
          "/langganan",
          "/billing",
          "/voucher",
          "/routers",
          "/odp",
          "/olt",
          "/nms",
          "/acs",
          "/libreqos",
          "/tiket",
          "/tools",
          "/whatsapp",
          "/mitra",
          "/keuangan",
          "/transaksi",
          "/map",
          "/myaccount",
          "/docs-api",
          "/login"
        ]
      }
    ],
    sitemap: `${baseUrl}/sitemap.xml`
  };
}
