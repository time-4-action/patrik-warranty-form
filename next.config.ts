import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Pictures come from public/ only. Without this the picture service follows redirects of our
  // own pages to other sites.
  images: { maximumRedirects: 0 },
  async redirects() {
    return [
      {
        source: "/",
        destination: "https://www.patrikinternational.com",
        statusCode: 301,
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  widenClientFileUpload: true,
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
  },
});
