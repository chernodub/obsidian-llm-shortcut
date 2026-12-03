import json from "@eslint/json";
import markdown from "@eslint/markdown";
import obsidianmd from "eslint-plugin-obsidianmd";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  tseslint.configs.recommended,
  {
    files: ["src/**/*.ts"],
    ignores: ["**/*.spec.ts", "**/*.d.ts"],
    plugins: { obsidianmd },
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/require-await": "error",
      "obsidianmd/no-misused-promises": "error",
      "obsidianmd/no-global-this": "error",
      "obsidianmd/no-nodejs-modules": "error",
      "obsidianmd/no-unsupported-api": "error",
      "obsidianmd/prefer-create-el": "error",
      "obsidianmd/prefer-window-timers": "error",
      "obsidianmd/settings-tab/no-problematic-settings-headings": "error",
      "no-alert": "error",
      "no-console": ["error", { allow: ["debug", "error"] }],
    },
  },
  {
    files: ["**/*.json"],
    plugins: { json },
    language: "json/json",
    extends: ["json/recommended"],
  },
  {
    files: ["**/*.jsonc"],
    plugins: { json },
    language: "json/jsonc",
    extends: ["json/recommended"],
  },
  {
    files: ["**/*.md"],
    plugins: { markdown },
    language: "markdown/gfm",
    extends: ["markdown/recommended"],
  },
  {
    ignores: ["tsconfig.json", "package-lock.json", "main.js"],
  },
]);
