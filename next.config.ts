import type { NextConfig } from "next";
import { indexNowKeyRewrite } from "./lib/indexnowKey";
import { publicStorageHost } from "./lib/publicStorageHost";

const storageHost = publicStorageHost();

const nextConfig: NextConfig = {
  trailingSlash: false,
  expireTime: 360,
  outputFileTracingIncludes: { "/*": ["./public/images/schools/**/*", "./public/images/school-x/**/*", "./public/images/x-avatars/*.jpg", "./public/x-avatars/*.jpg", "./app/fonts/*-OG.ttf", "./app/fonts/BarlowCondensed-Black.ttf", "./public/images/top-tier-logo-og.png"] },
  async rewrites() {
    const rewrite = indexNowKeyRewrite();
    return rewrite ? { beforeFiles: [rewrite] } : [];
  },
  async redirects() {
    return [
      { source: "/college-basketball", destination: "/basketball", permanent: true },
      {
        source: "/articles/articles-alex-collins-arkansas-razorbacks",
        destination: "/articles/alex-collins-arkansas-razorbacks",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [{ source: "/:asset(.*\\.(?:png|webp|ico))", headers: [{key:"Cache-Control",value:"public, max-age=86400, stale-while-revalidate=604800"}] }];
  },
  images: {
    qualities: [75, 85],
    deviceSizes: [390, 640, 768, 960, 1200, 1600, 1920],
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      ...(storageHost ? [{ protocol: "https" as const, hostname: storageHost }] : []),
      { protocol: "https", hostname: "encrypted-tbn0.gstatic.com", pathname: "/images" },
      { protocol: "https", hostname: "images.openai.com", pathname: "/static-rsc-4/**" },
      { protocol: "https", hostname: "a.espncdn.com" },
      { protocol: "https", hostname: "on3static.com", pathname: "/uploads/**" },
      { protocol: "https", hostname: "unavatar.io" }
    ]
  }
};

export default nextConfig;
