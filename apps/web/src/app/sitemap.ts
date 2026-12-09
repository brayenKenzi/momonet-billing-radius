import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = (process.env.PUBLIC_APP_URL || "https://billing.brayenkenzi.my.id").replace(
    /\/+$/,
    ""
  );
  const now = new Date();
  return [
    {
      url: `${baseUrl}/`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.8
    },
    {
      url: `${baseUrl}/portal`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1.0
    }
  ];
}
