import type { MetadataRoute } from "next";
import { siteOrigin } from "../lib/site-config";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/auth/google/", "/api/pay/checkout", "/api/pay/portal"],
    },
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
