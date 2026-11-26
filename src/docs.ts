// The Fizen API documentation, from the OpenAPI definition bundled in spec/fizen-api.json
// (refreshed from https://docs.fizen.com with `npm run update-spec`). Works without credentials.

import { readFileSync } from "node:fs";

type Json = Record<string, unknown>;

export type DocEntry = {
  /** A section's name (e.g. "environments") or an endpoint as "GET /path". */
  id: string;
  kind: "section" | "endpoint";
  title: string;
  /** The group it belongs to on docs.fizen.com. */
  group: string;
};

type Indexed = DocEntry & { text: string; raw: string; titleText: string };

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

export const loadSpec = (url = new URL("../spec/fizen-api.json", import.meta.url)): Json => JSON.parse(readFileSync(url, "utf8")) as Json;

/** Lowercase, without diacritics: "Środowisko" matches "srodowisko". */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1);

export class Docs {
  private readonly entries: Indexed[] = [];
  private readonly tags = new Map<string, Json>();
  private readonly groups = new Map<string, string>();

  constructor(private readonly spec: Json = loadSpec()) {
    for (const g of (spec["x-tagGroups"] as { name: string; tags: string[] }[] | undefined) ?? []) for (const t of g.tags) this.groups.set(t, g.name);
    for (const t of (spec.tags as Json[] | undefined) ?? []) {
      const name = String(t.name);
      this.tags.set(name, t);
      const title = String(t["x-displayName"] || name);
      const raw = `${title} ${String(t.description ?? "")}`;
      this.entries.push({ id: sectionId(name), kind: "section", title, group: this.groups.get(name) ?? "", text: fold(raw), raw, titleText: fold(`${title} ${name}`) });
    }
    for (const [path, ops] of Object.entries((spec.paths as Record<string, Json>) ?? {})) {
      for (const m of METHODS) {
        const op = ops[m] as Json | undefined;
        if (!op) continue;
        const tag = ((op.tags as string[] | undefined) ?? [])[0] ?? "";
        const tagTitle = String(this.tags.get(tag)?.["x-displayName"] || tag);
        const title = `${String(op.summary ?? path)} (${tagTitle}${tag.endsWith("-company") ? ", company accounts" : tag.endsWith("-retail") ? ", retail accounts" : ""})`;
        const params = ((op.parameters as Json[] | undefined) ?? []).map((p) => this.resolve(p)).map((p) => `${String(p.name)} ${String(p.description ?? "")}`).join(" ");
        this.entries.push({
          id: `${m.toUpperCase()} ${path}`,
          kind: "endpoint",
          title,
          group: this.groups.get(tag) ?? "",
          text: fold(`${title} ${path} ${String(op.description ?? "")} ${params}`),
          raw: `${title} ${path} ${String(op.description ?? "")} ${params}`,
          titleText: fold(`${title} ${path} ${String(op.operationId ?? "")}`),
        });
      }
    }
  }

  /** Every section and endpoint, in the documentation's order. */
  list(): DocEntry[] {
    return this.entries.map(({ id, kind, title, group }) => ({ id, kind, title, group }));
  }

  /** Sections and endpoints matching the words of a query, best first. */
  search(query: string, limit = 8): (DocEntry & { snippet: string })[] {
    const terms = words(query);
    if (!terms.length) return [];
    const scored = this.entries
      .map((e) => {
        // Entries matching more of the words come first; then title matches and frequency.
        let score = 0;
        let matched = 0;
        for (const t of terms) {
          const inTitle = e.titleText.includes(t);
          const hits = e.text.split(t).length - 1;
          if (!inTitle && !hits) continue;
          matched++;
          score += (inTitle ? 6 : 0) + Math.min(hits, 5);
        }
        return { e, score, matched };
      })
      .filter((x) => x.matched > 0)
      .sort((a, b) => b.matched - a.matched || b.score - a.score);
    return scored.slice(0, limit).map(({ e }) => ({ id: e.id, kind: e.kind, title: e.title, group: e.group, snippet: snippet(e.text, e.raw, terms) }));
  }

  /** A section or an endpoint as Markdown; undefined when there is no such id. */
  read(id: string): string | undefined {
    const raw = id.trim();
    const endpoint = /^(GET|POST|PUT|PATCH|DELETE)\s+(\S+)$/i.exec(raw);
    if (endpoint) return this.endpoint(endpoint[1].toLowerCase(), endpoint[2]);
    const tag = [...this.tags.keys()].find((t) => sectionId(t) === sectionId(raw) || fold(String(this.tags.get(t)?.["x-displayName"] ?? "")) === fold(raw));
    return tag ? this.section(tag) : undefined;
  }

  private section(tag: string) {
    const t = this.tags.get(tag)!;
    const title = String(t["x-displayName"] || tag);
    const ops = this.entries.filter((e) => e.kind === "endpoint" && this.tagOf(e.id) === tag);
    return [
      `# ${title}`,
      "",
      String(t.description ?? "").trim(),
      ...(ops.length ? ["", "## Endpoints", "", ...ops.map((o) => `- \`${o.id}\`: ${o.title}`)] : []),
      "",
      `Source: ${this.source()}`,
    ].join("\n");
  }

  private tagOf(id: string) {
    const [m, path] = id.split(" ");
    const op = ((this.spec.paths as Record<string, Json>)[path] ?? {})[m.toLowerCase()] as Json | undefined;
    return ((op?.tags as string[] | undefined) ?? [])[0];
  }

  private endpoint(method: string, path: string) {
    const op = ((this.spec.paths as Record<string, Json>)[path] ?? {})[method] as Json | undefined;
    if (!op) return undefined;
    const servers = ((this.spec.servers as Json[] | undefined) ?? []).map((s) => String(s.url));
    const params = ((op.parameters as Json[] | undefined) ?? []).map((p) => this.resolve(p));
    const lines = [`# ${String(op.summary ?? path)}`, "", `\`${method.toUpperCase()} ${path}\``, "", `Servers: ${servers.join(", ")}`, "", String(op.description ?? "").trim(), ""];
    if (params.length) {
      lines.push("## Parameters", "", "| name | in | required | type | description |", "|---|---|---|---|---|");
      for (const p of params) {
        const schema = this.resolve((p.schema as Json) ?? {});
        const type = schema.enum ? (schema.enum as unknown[]).map(String).join(" \\| ") : String(schema.type ?? "");
        lines.push(`| ${String(p.name)} | ${String(p.in)} | ${p.required ? "yes" : "no"} | ${type} | ${cell(String(p.description ?? ""))} |`);
      }
      lines.push("");
    }
    const body = this.resolve((op.requestBody as Json) ?? {});
    const bodySchema = ((body.content as Json | undefined)?.["application/json"] as Json | undefined)?.schema as Json | undefined;
    if (bodySchema) lines.push("## Request body (JSON)", "", "```", this.shape(bodySchema), "```", "");
    const responses = (op.responses as Record<string, Json> | undefined) ?? {};
    if (Object.keys(responses).length) {
      lines.push("## Responses", "");
      for (const [code, r0] of Object.entries(responses)) {
        const r = this.resolve(r0);
        const schema = ((r.content as Json | undefined)?.["application/json"] as Json | undefined)?.schema as Json | undefined;
        lines.push(`### ${code} ${String(r.description ?? "").trim()}`);
        if (schema) lines.push("", "```", this.shape(schema), "```");
        lines.push("");
      }
    }
    const samples = (op["x-codeSamples"] as Json[] | undefined) ?? [];
    if (samples.length) {
      lines.push("## Example", "");
      for (const s of samples) lines.push("```" + fence(String(s.lang ?? "")), String(s.source ?? "").trim(), "```", "");
    }
    lines.push(`Source: ${this.source()}`);
    return lines.join("\n");
  }

  private source() {
    const info = (this.spec.info as Json | undefined) ?? {};
    return `${String(info["x-source"] ?? "https://docs.fizen.com")}${info["x-retrieved"] ? ` (retrieved ${String(info["x-retrieved"])})` : ""}`;
  }

  private resolve(node: Json): Json {
    let n = node;
    for (let i = 0; i < 10 && n && typeof n.$ref === "string"; i++) {
      let target: unknown = this.spec;
      for (const part of String(n.$ref).replace(/^#\//, "").split("/")) target = (target as Json | undefined)?.[part];
      n = (target as Json) ?? {};
    }
    return n ?? {};
  }

  /** A JSON schema as an indented outline: `field: type, description`. */
  private shape(schema: Json, depth = 0, seen = new Set<Json>()): string {
    const s = this.resolve(schema);
    const pad = "  ".repeat(depth);
    if (seen.has(s) || depth > 5) return `${pad}...`;
    const next = new Set(seen).add(s);
    if (s.type === "array" && s.items) return `${pad}array of:\n${this.shape(s.items as Json, depth + 1, next)}`;
    const props = (s.properties as Record<string, Json> | undefined) ?? {};
    if (!Object.keys(props).length) return `${pad}${typeOf(s)}${s.description ? `, ${oneLine(String(s.description))}` : ""}`;
    const required = new Set((s.required as string[] | undefined) ?? []);
    return Object.entries(props)
      .map(([k, v0]) => {
        const v = this.resolve(v0);
        const head = `${pad}${k}${required.has(k) ? " (required)" : ""}: ${typeOf(v)}${v.description ? `, ${oneLine(String(v.description))}` : ""}${v.example !== undefined ? ` (e.g. ${JSON.stringify(v.example)})` : ""}`;
        const nested = v.properties || (v.type === "array" && v.items && this.resolve(v.items as Json).properties);
        if (!nested) return head;
        const inner = v.type === "array" ? (v.items as Json) : v;
        return `${head}\n${this.shape(inner, depth + 1, next)}`;
      })
      .join("\n");
  }
}

const sectionId = (tag: string) => fold(tag).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const typeOf = (s: Json) => (s.enum ? `one of ${(s.enum as unknown[]).map((x) => JSON.stringify(x)).join(", ")}` : s.type === "array" ? "array" : String(s.type ?? (s.properties ? "object" : "any")) + (s.format ? ` (${String(s.format)})` : ""));
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 240);
const cell = (s: string) => oneLine(s).replace(/\|/g, "\\|");
const fence = (lang: string) => (/curl/i.test(lang) ? "bash" : fold(lang).replace(/[^a-z]/g, ""));
/** Some words around the first match, from the original text (folding keeps the positions of Latin letters). */
const snippet = (folded: string, raw: string, terms: string[]) => {
  const found = terms.map((t) => folded.indexOf(t)).filter((i) => i >= 0);
  const at = found.length ? Math.min(...found) : 0;
  const start = Math.max(0, at - 60);
  const text = (folded.length === raw.length ? raw : folded).slice(start, start + 200).replace(/[*#`]/g, "").replace(/\s+/g, " ").trim();
  return `${start > 0 ? "..." : ""}${text}...`;
};
