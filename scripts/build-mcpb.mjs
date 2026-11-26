#!/usr/bin/env node
// Builds fizen-mcp-<version>.mcpb, the one-click bundle for Claude Desktop (https://github.com/modelcontextprotocol/mcpb):
// manifest.json and icon.png at the top, the built server with its production dependencies under server/.
// Run `npm run build` first.

import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const at = (p) => new URL(p, root).pathname;
const pkg = JSON.parse(readFileSync(at("package.json"), "utf8"));
const manifest = JSON.parse(readFileSync(at("manifest.json"), "utf8"));
if (manifest.version !== pkg.version) throw new Error(`manifest.json version ${manifest.version} differs from package.json ${pkg.version}`);
if (!existsSync(at("dist/index.js"))) throw new Error("dist/ is missing: run npm run build first");

const stage = at("build/mcpb/");
rmSync(stage, { recursive: true, force: true });
mkdirSync(`${stage}server`, { recursive: true });
for (const f of ["manifest.json", "icon.png", "LICENSE", "NOTICE", "README.md"]) cpSync(at(f), `${stage}${f}`);
for (const f of ["dist", "spec", "package.json", "package-lock.json"]) cpSync(at(f), `${stage}server/${f}`, { recursive: true });
// Production dependencies only, without running any package scripts.
execFileSync("npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: `${stage}server`, stdio: "inherit" });
rmSync(`${stage}server/package-lock.json`);

const out = at(`build/fizen-mcp-${pkg.version}.mcpb`);
execFileSync("npx", ["-y", "@anthropic-ai/mcpb@2.1.2", "pack", stage, out], { stdio: "inherit" });
writeFileSync(at("build/.gitkeep"), "");
console.log(`Built ${out}`);
