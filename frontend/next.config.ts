import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Docker image copies `.next/standalone`, so the runtime build has to
  // emit it. Without this the image build fails at COPY.
  output: "standalone",
  reactStrictMode: true,
};

export default nextConfig;
