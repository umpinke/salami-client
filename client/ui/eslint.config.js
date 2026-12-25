import hooks from "eslint-plugin-react-hooks";
import ts from "typescript-eslint";

export default ts.config(
  { ignores: ["dist", "node_modules"] },
  ...ts.configs.recommended,
  hooks.configs.flat["recommended-latest"],
  // Meldet nur, was der React-Compiler nicht übersetzen kann (TanStack Virtual). Wir bauen ohne ihn.
  { rules: { "react-hooks/incompatible-library": "off" } },
);
