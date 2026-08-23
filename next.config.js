/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: { remotePatterns: [{ hostname: "cdn.discordapp.com" }] },
  typescript: {
    ignoreBuildErrors: true,
  },
  reactCompiler: true,
  experimental: {
    turbopackRustReactCompiler: true,
  },
};

module.exports = nextConfig;
