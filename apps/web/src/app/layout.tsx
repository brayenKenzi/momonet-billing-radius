import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans"
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono"
});

function resolveSiteUrl(): string {
  const raw = process.env.PUBLIC_APP_URL || "https://billing.brayenkenzi.my.id";
  return raw.replace(/\/+$/, "");
}

async function fetchPublicBrand(): Promise<{
  companyName: string;
  companySlogan: string;
  logoVersion: string;
}> {
  const apiBase = (process.env.INTERNAL_API_URL || "http://127.0.0.1:4101").replace(/\/+$/, "");
  try {
    const res = await fetch(`${apiBase}/api/public/branding`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(1200)
    });
    if (res.ok) {
      const json = (await res.json()) as {
        companyName?: string;
        companySlogan?: string;
        logoVersion?: string;
      };
      return {
        companyName: json.companyName?.trim() || "Billing ISP",
        companySlogan: json.companySlogan?.trim() || "Solusi Internet Cepat & Stabil",
        logoVersion: json.logoVersion || "default"
      };
    }
  } catch {
    // Fallback aman saat proses static build tanpa container API aktif
  }
  return {
    companyName: "Billing ISP",
    companySlogan: "Solusi Internet Cepat & Stabil",
    logoVersion: "default"
  };
}

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = resolveSiteUrl();
  const brand = await fetchPublicBrand();
  const titleDefault = `${brand.companyName} — Layanan Internet & Portal Pelanggan`;
  const description = `Layanan internet cepat & stabil dari ${brand.companyName}. Cek tagihan bulanan, bayar online, top-up saldo, dan kelola Wi-Fi rumah mandiri.`;
  const faviconHref = `/api/public/favicon?v=${encodeURIComponent(brand.logoVersion)}`;

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: titleDefault,
      template: `%s | ${brand.companyName}`
    },
    description,
    applicationName: brand.companyName,
    icons: {
      icon: faviconHref,
      shortcut: faviconHref,
      apple: faviconHref
    },
    keywords: [
      brand.companyName,
      "billing isp",
      "portal pelanggan internet",
      "bayar tagihan internet",
      "kelola wifi rumah",
      "layanan internet fiber"
    ],
    alternates: {
      canonical: "/"
    },
    openGraph: {
      type: "website",
      locale: "id_ID",
      url: siteUrl,
      siteName: brand.companyName,
      title: titleDefault,
      description
    },
    twitter: {
      card: "summary_large_image",
      title: titleDefault,
      description
    },
    robots: {
      index: true,
      follow: true
    }
  };
}

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const siteUrl = resolveSiteUrl();
  const brand = await fetchPublicBrand();
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: brand.companyName,
        description: brand.companySlogan,
        url: siteUrl
      },
      {
        "@type": "WebSite",
        name: brand.companyName,
        url: siteUrl,
        inLanguage: "id-ID"
      }
    ]
  };
  const safeJsonLd = JSON.stringify(structuredData).replace(/</g, "\\u003c");

  return (
    <html lang="id" suppressHydrationWarning>
      <body className={`${jakarta.variable} ${jetbrainsMono.variable} font-sans antialiased`}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonLd }}
        />
        {children}
      </body>
    </html>
  );
}
