import type { NextConfig } from "next";

// Attachments are sent through server actions. Vercel accepts at most 4.5 MB per request.
const config: NextConfig = { experimental: { serverActions: { bodySizeLimit: "4.4mb" } } };
export default config;
