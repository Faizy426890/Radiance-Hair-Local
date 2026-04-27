import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "testsad-sigma.vercel.app",
        pathname: "/norwood%20scale/**",
      },
    ],
  },
};

export default nextConfig;
