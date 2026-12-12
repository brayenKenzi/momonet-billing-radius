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

export async function generateMetadata(): Promise<Metadata> {
  const siteUrl = resolveSiteUrl();
  const titleDefault = "Billing ISP — Layanan Internet & Portal Pelanggan";
  const description =
    "Sistem manajemen billing ISP, pembayaran tagihan online, voucher hotspot, dan portal pelanggan mandiri.";
  const faviconHref = "/api/public/favicon";

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: titleDefault,
      template: "%s | Billing ISP"
    },
    description,
    applicationName: "Billing ISP",
    icons: {
      icon: faviconHref,
      shortcut: faviconHref,
      apple: faviconHref
    },
    keywords: [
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
      siteName: "Billing ISP",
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

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const siteUrl = resolveSiteUrl();
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "Billing ISP",
        description: "Solusi Manajemen Billing Internet & Portal Pelanggan",
        url: siteUrl
      },
      {
        "@type": "WebSite",
        name: "Billing ISP",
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
