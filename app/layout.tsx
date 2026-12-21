import type { Metadata } from "next";
import { MedeoSans } from "medeo-font/sans";
import { MedeoMono } from "medeo-font/mono";

import { JsonLd } from "@/components/json-ld";
import { rootMetadata } from "@/lib/seo/metadata";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/seo/site";

import "./globals.css";

export const metadata: Metadata = rootMetadata;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body className={`${MedeoSans.variable} ${MedeoMono.variable} font-sans`}>
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: SITE_NAME,
            url: SITE_URL,
            description: SITE_DESCRIPTION,
            inLanguage: "ru-RU",
            publisher: {
              "@type": "Organization",
              name: "dev.avgst",
              url: SITE_URL,
            },
          }}
        />
        {children}
      </body>
    </html>
  );
}
