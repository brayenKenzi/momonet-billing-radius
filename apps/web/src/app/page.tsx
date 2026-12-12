import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SaasLandingPage } from "@/components/saas/SaasLandingPage";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  const hdrs = await headers();
  const rawHost = hdrs.get("x-forwarded-host") || hdrs.get("host") || "";
  const cleanHost = rawHost.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");

  if (
    cleanHost === "adtradius.my.id" ||
    cleanHost === "www.adtradius.my.id" ||
    cleanHost.startsWith("radius.")
  ) {
    return <SaasLandingPage onHomeHref="/" />;
  }

  redirect("/home");
}
