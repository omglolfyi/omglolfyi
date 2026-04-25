import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    localPatterns: [
      {
        pathname: "/api/story-image",
      },
    ],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "platform.theverge.com",
      },
      {
        protocol: "https",
        hostname: "images.ctfassets.net",
      },
      {
        protocol: "https",
        hostname: "techcrunch.com",
      },
      {
        protocol: "https",
        hostname: "media.wired.com",
      },
      {
        protocol: "https",
        hostname: "www.wired.com",
      },
      {
        protocol: "https",
        hostname: "developer-blogs.nvidia.com",
      },
      {
        protocol: "https",
        hostname: "blogs.nvidia.com",
      },
    ],
  },
};

export default nextConfig;
