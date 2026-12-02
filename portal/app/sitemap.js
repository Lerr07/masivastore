import { site } from "@/lib/config";

const pages = [
  ["/", 1.0, "weekly"],
  ["/paket/", 0.9, "monthly"],
  ["/cara-order/", 0.8, "monthly"],
  ["/panduan/", 0.7, "monthly"],
  ["/faq/", 0.7, "monthly"],
  ["/syarat/", 0.3, "yearly"],
  ["/privasi/", 0.3, "yearly"],
  ["/kontak/", 0.4, "yearly"],
];

export const dynamic = "force-static";

export default function sitemap() {
  const now = new Date();
  return pages.map(([path, priority, changeFrequency]) => ({
    url: `${site.url}${path}`,
    lastModified: now,
    changeFrequency,
    priority,
  }));
}
