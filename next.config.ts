import type { NextConfig } from "next";

// manifest plus the public replay demo corpus (jup-solana-* only)
const demoCorpus = [
  "./fixtures/manifest.json",
  "./fixtures/jup-solana-now-*.json",
  "./fixtures/jup-solana-keyless-*.json",
  "./fixtures/jup-solana-keyed-*.json",
];

const config: NextConfig = {
  // node:sqlite is a builtin — tell Next not to bundle it
  serverExternalPackages: ["node:sqlite"],
  // readFileSync'd paths aren't auto-traced into the lambda bundle — ship the
  // demo corpus with every route that rebuilds a replay.
  outputFileTracingIncludes: {
    "/api/scan": demoCorpus,
    "/api/card/*": demoCorpus,
    "/r/*": demoCorpus,
  },
};

export default config;
