import type { MetadataRoute } from "next";

/** Nothing here is for search engines: it is a private app full of health information. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
