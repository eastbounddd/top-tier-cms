import localFont from "next/font/local";
import { schemaJson } from "@/lib/structuredData";
import { topTierLogo } from "@/lib/brand";
import { rssAlternates, socialCardUrl } from "@/lib/pageMetadata";
import { initializeTheme } from "@/lib/theme";
import type { Metadata } from "next";
import Script from "next/script";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import "./social-polish.css";
import "./editorial.css";
import "./newsroom.css";
import "./theme.css";

const barlow = localFont({
  src: [
    { path: "./fonts/barlow-700.woff2", weight: "700" },
    { path: "./fonts/barlow-800.woff2", weight: "800" },
  ],
  variable: "--font-display",
  display: "swap",
});
const inter = localFont({
  src: [
    { path: "./fonts/inter-400.woff2", weight: "400" },
    { path: "./fonts/inter-500.woff2", weight: "500" },
    { path: "./fonts/inter-600.woff2", weight: "600" },
    { path: "./fonts/inter-700.woff2", weight: "700" },
  ],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.toptierstate.net"),
  title: { default: "Top Tier | College Football News", template: "%s | Top Tier" },
  description: "Independent college football news, analysis and original reporting.",
  alternates: { types: rssAlternates() },
  openGraph: { images: [{ url: socialCardUrl(), width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: [socialCardUrl()] },
  icons: {
    icon: ["/favicon.ico", { url: "/icon.png", sizes: "512x512", type: "image/png" }],
    apple: { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
  }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${barlow.variable} ${inter.variable}`} style={{ WebkitTextSizeAdjust: "100%" }}>
      <head>
        <script blocking="render" dangerouslySetInnerHTML={{ __html: initializeTheme }} />
        <Script
          strategy="lazyOnload"
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4496694336127208"
          crossOrigin="anonymous"
        />
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-EC1F990094"
          strategy="lazyOnload"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-EC1F990094');`}
        </Script>
      </head>
      <body><a className="skip-link" href="#main-content">Skip to main content</a>{children}<script type="application/ld+json" dangerouslySetInnerHTML={{__html:schemaJson({"@context":"https://schema.org","@graph":[{"@type":["NewsMediaOrganization","Organization"],"@id":"https://www.toptierstate.net/#organization",name:"Top Tier Media",alternateName:"Top Tier",url:"https://www.toptierstate.net",logo:{"@type":"ImageObject",url:`https://www.toptierstate.net${topTierLogo.src}`,width:topTierLogo.width,height:topTierLogo.height},sameAs:["https://x.com/TopTierStateX","https://www.instagram.com/TopTierState","https://www.tiktok.com/@TopTierState"]},{"@type":"WebSite",name:"Top Tier",url:"https://www.toptierstate.net",publisher:{"@id":"https://www.toptierstate.net/#organization"}}]})}}/><Analytics /></body>
    </html>
  );
}
