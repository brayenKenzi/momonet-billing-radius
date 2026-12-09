import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Masuk Administrator",
  description: "Halaman masuk panel manajemen pelanggan dan penagihan layanan internet.",
  alternates: {
    canonical: "/login"
  },
  robots: {
    index: false,
    follow: false
  }
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
