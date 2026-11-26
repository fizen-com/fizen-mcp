import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { VERSION } from "../src/server.js";

const json = (f: string) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));

describe("release metadata", () => {
  it("names one version in package.json, server.json, the bundle manifest and the server", () => {
    const pkg = json("package.json");
    const server = json("server.json");
    const manifest = json("manifest.json");
    expect(server.version).toBe(pkg.version);
    expect(server.packages[0]).toMatchObject({ registryType: "npm", identifier: pkg.name, version: pkg.version });
    expect(manifest.version).toBe(pkg.version);
    expect(VERSION).toBe(pkg.version);
  });

  it("uses the registry name the npm package declares, and a short description", () => {
    expect(json("server.json").name).toBe(json("package.json").mcpName);
    expect(json("server.json").description.length).toBeLessThanOrEqual(100);
  });

  it("lists the same tools in the bundle manifest as the server has", async () => {
    const source = readFileSync(new URL("../src/server.ts", import.meta.url), "utf8");
    const registered = [...source.matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map((m) => m[1]).sort();
    expect(json("manifest.json").tools.map((t: { name: string }) => t.name).sort()).toEqual(registered);
  });
});
