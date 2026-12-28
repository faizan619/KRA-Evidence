/** @type {import('next').NextConfig} */
const nextConfig = {
  reactCompiler: true,
  poweredByHeader: false,
  // Lets phones on the same Wi-Fi open the dev server (http://192.168.x.x:3000).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  // exceljs is a plain Node package; keep it out of the bundle.
  serverExternalPackages: ["exceljs"],
  experimental: {
    // Set by the Next.js security upgrade (16.4.2 -> 16.5.3).
    agentUpgrade: "security",
  },
};

export default nextConfig;
