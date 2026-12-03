import json from "@eslint/json";
import markdown from "@eslint/markdown";
import obsidianmd from "eslint-plugin-obsidianmd";
import { defineConfig } from "eslint/config";

export default defineConfig([
  ...obsidianmd.configs.recommendedWithLocalesEn,
  {
    name: "Node build and release scripts",
    files: ["config/rename-file-esbuild-plugin.ts", "config/update-versions.mjs"],
    rules: { "obsidianmd/no-nodejs-modules": "off" },
  },
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: { projectService: true },
    },
  },
  {
    files: ["src/**/*.ts"],
    ignores: ["**/*.spec.ts", "**/*.d.ts"],
    rules: {
      "@typescript-eslint/require-await": "error",
      "obsidianmd/ui/sentence-case": "warn",
    },
  },
  {
    files: ["**/*.json"],
    plugins: { json },
    language: "json/json",
    extends: ["json/recommended"],
  },
  {
    files: ["**/*.jsonc", "tsconfig.json"],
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
    ignores: ["package-lock.json", "main.js"],
  },
]);
