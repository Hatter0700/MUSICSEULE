import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: process.cwd() },
  serverExternalPackages: ["ali-oss", "@alicloud/credentials"],
  // Never turn an authorized cover response into a reusable public image URL.
  images: { unoptimized: true },
};

export default nextConfig;
