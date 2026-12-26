import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export lets the same build deploy cleanly to Vercel, Docker+Nginx,
  // Cloudflare Pages, Netlify, or S3/CloudFront with zero Node server memory overhead.
  output: "export",
  outputFileTracingRoot: __dirname,
  images: {
    unoptimized: true,
  },
  // Expose legacy VITE_* env vars alongside NEXT_PUBLIC_* so existing Vercel / Docker
  // deployments keep working without renaming environment variables.
  env: {
    NEXT_PUBLIC_API_BASE_URL:
      process.env.NEXT_PUBLIC_API_BASE_URL ?? process.env.VITE_API_BASE_URL ?? "",
    NEXT_PUBLIC_GOOGLE_CLIENT_ID:
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? process.env.VITE_GOOGLE_CLIENT_ID ?? "",
  },
};

export default nextConfig;
