#!/usr/bin/env node
// Refreshes spec/fizen-api.json from the public Fizen API documentation (https://docs.fizen.com).
//
// The documentation page embeds its OpenAPI definition. This script extracts it and keeps what this
// server covers: the general sections (access, environments, notifications, lifetimes), the bank list,
// consents and account information (AIS) for retail and company accounts. Payment endpoints are left out.
// Example credential values are replaced with placeholders.
//
// Usage: node scripts/update-spec.mjs [path-to-saved-docs.html]

import { readFileSync, writeFileSync } from "node:fs";

const SOURCE = "https://docs.fizen.com";
const OUT = new URL("../spec/fizen-api.json", import.meta.url);

const KEEP_TAGS = [
  "Welcome",
  "Getting started",
  "Features",
  "Environments",
  "ip_addresses",
  "lifetime",
  "notifications",
  "banks_list",
  "consents",
  "ais-retail",
  "ais-company",
];

const html = process.argv[2] ? readFileSync(process.argv[2], "utf8") : await (await fetch(SOURCE)).text();

const at = html.indexOf('"openapi":"3.');
if (at < 0) throw new Error("No OpenAPI definition found on the documentation page");
let spec;
for (let start = html.lastIndexOf("{", at); start >= 0 && !spec; start = html.lastIndexOf("{", start - 1)) {
  const candidate = balanced(html, start);
  if (!candidate) continue;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && parsed.paths && parsed.openapi) spec = parsed;
  } catch {
    // not this brace
  }
}
if (!spec) throw new Error("Could not parse the OpenAPI definition");

const keep = new Set(KEEP_TAGS);
const paths = {};
for (const [path, ops] of Object.entries(spec.paths)) {
  for (const [method, op] of Object.entries(ops)) {
    if (!op || typeof op !== "object" || !Array.isArray(op.tags)) continue;
    if (!op.tags.some((t) => keep.has(t))) continue;
    (paths[path] ??= {})[method] = op;
  }
}

const out = {
  openapi: spec.openapi,
  info: { ...spec.info, "x-source": SOURCE, "x-retrieved": new Date().toISOString().slice(0, 10) },
  servers: spec.servers,
  tags: (spec.tags ?? []).filter((t) => keep.has(t.name)),
  "x-tagGroups": (spec["x-tagGroups"] ?? []).map((g) => ({ ...g, tags: g.tags.filter((t) => keep.has(t)) })).filter((g) => g.tags.length),
  paths,
  components: spec.components,
};

// Example credentials in the documentation are illustrations; keep them out of the snapshot all the same.
writeFileSync(OUT, JSON.stringify(scrub(out), null, 2) + "\n");
console.log(`spec/fizen-api.json: ${Object.keys(paths).length} paths, ${out.tags.length} sections`);

/** Placeholders for credential values: header parameter examples and the headers in code samples. */
function scrub(node, key) {
  if (Array.isArray(node)) return node.map((x) => scrub(x));
  if (node && typeof node === "object") {
    const credential = node.in === "header" && /^(apikey|token)$/i.test(String(node.name));
    return Object.fromEntries(
      Object.entries(node).map(([k, v]) => {
        if (credential && k === "example") return [k, placeholder(node.name)];
        if (credential && k === "schema" && v && typeof v === "object" && "example" in v) return [k, { ...v, example: placeholder(node.name) }];
        return [k, scrub(v, k)];
      }),
    );
  }
  if (typeof node === "string" && key !== "$ref") {
    return node.replace(/\b(api[kK]ey|token):\s*[A-Za-z0-9+/=_-]{8,}/g, (_, name) => `${name}: ${placeholder(name)}`);
  }
  return node;
}

function placeholder(name) {
  return /token/i.test(name) ? "YOUR_TOKEN" : "YOUR_API_KEY";
}

/** The JSON object starting at `start`, by matching braces outside strings. */
function balanced(s, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return s.slice(start, i + 1);
  }
  return undefined;
}
