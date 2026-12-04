import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    environment: "happy-dom",
  },
  pack: [
    {
      entry: [
        "src/index.ts",
        "src/core.ts",
        "src/signals.ts",
        "src/registry.ts",
        "src/bind.ts",
        "src/each.ts",
      ],
      format: ["esm"],
      platform: "browser",
      target: "es2022",
      dts: true,
      clean: true,
      minify: false,
      treeshake: true,
      copy: [{ from: "src/contract.js", to: "dist" }],
    },
    {
      entry: {
        "contract.min": "src/contract.js",
      },
      format: ["esm"],
      platform: "browser",
      target: "es2022",
      dts: false,
      clean: false,
      minify: true,
      outputOptions: {
        entryFileNames: "[name].js",
      },
    },
  ],
});
