import { defineConfig } from "tsup";

// tsup bundles src/index.ts into dist/ twice:
//   index.js  (ES module, for `import`)  and  index.cjs (CommonJS, for `require`),
// plus .d.ts files (type declarations, the TypeScript equivalent of a reference assembly's metadata).
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  sourcemap: true,
  target: "node22",
});
