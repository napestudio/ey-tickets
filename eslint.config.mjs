import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  {
    rules: {
      // Only reports that the React Compiler would skip a component (react-hook-form
      // watch(), TanStack useReactTable). The compiler is NOT enabled in this app
      // (no `reactCompiler` in next.config.ts), so it has no effect. Turn it back
      // on together with the compiler.
      "react-hooks/incompatible-library": "off",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
