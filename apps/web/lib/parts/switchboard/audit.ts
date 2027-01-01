import { existsSync, readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { parts } from "./catalog";
import { admissions } from "../admission";
import { testSiteParts } from "../test-site";

const prefix = "NEXT_PUBLIC_TEMPO_PART_";
// Injected by next.config.ts and the switchboard plug, never set by the owner.
const buildMetadata = ["TEMPO_BUILD_REVISION", "TEMPO_BUILD_PARTS"];
const switches = new Set(parts.map(part => part.flag));

// Check plugs anywhere in the application, and scope setting reads to the matching kit folder.
export function audit(path: string, source: string): string[] {
  const issues = new Set<string>();
  for (const [flag] of source.matchAll(/\bNEXT_PUBLIC_TEMPO_PART_[A-Z0-9_]+\b/g)) {
    if (!switches.has(flag)) issues.add(flag);
  }
  const slug = /\/parts\/([\w-]+)/.exec(path)?.[1];
  const flag = slug && prefix + slug.toUpperCase().replaceAll("-", "_");
  const part = parts.find(row => row.flag === flag);
  if (path === "apps/web/lib/parts/admission.ts") {
    for (const row of admissions) if (!switches.has(row.flag)) issues.add(row.flag);
  } else if (path === "apps/web/lib/parts/test-site.ts") {
    for (const name of testSiteParts) if (!switches.has(name)) issues.add(name);
  } else if (slug && !part) issues.add(flag!);
  if (!part || !source.includes("env")) return [...issues];
  const known = new Set([part.flag, ...part.settings, ...part.optional, ...buildMetadata]);
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const aliases = new Set(["env", "process.env", "Bun.env", "import.meta.env"]);
  function isEnvironment(expr: ts.Expression): boolean {
    while (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr)) expr = expr.expression;
    return aliases.has(expr.getText(tree));
  }
  function check(name: string) {
    if (/^[A-Z][A-Z_0-9]*$/.test(name) && !known.has(name) && !switches.has(name)) issues.add(name);
  }
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.initializer && isEnvironment(node.initializer)) {
      if (ts.isIdentifier(node.name)) aliases.add(node.name.text);
      else if (ts.isObjectBindingPattern(node.name)) {
        for (const field of node.name.elements) check((field.propertyName ?? field.name).getText(tree));
      }
    }
    if (ts.isPropertyAccessExpression(node) && isEnvironment(node.expression)) check(node.name.text);
    if (ts.isElementAccessExpression(node) && isEnvironment(node.expression)) {
      if (ts.isStringLiteralLike(node.argumentExpression)) check(node.argumentExpression.text);
      else if (path !== "apps/web/lib/parts/switchboard/catalog.ts") issues.add("dynamic environment lookup");
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return [...issues];
}

// Work on an unpacked kit as well as a Git checkout. Never read dotenv files.
export function sources(): string[] {
  const paths: string[] = [];
  function visitDirectory(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || ["node_modules", "dist", "build", "out", "coverage", "_to_delete"].includes(entry.name)) continue;
      const path = dir + "/" + entry.name;
      if (entry.isDirectory()) visitDirectory(path);
      if (entry.isFile() && /\.[cm]?[jt]sx?$/.test(path) && !/\.(test|spec)\./.test(path)) paths.push(path);
    }
  }
  for (const dir of ["apps/web", "apps/phone", "apps/desktop", "packages", "scripts/walk"]) {
    if (existsSync(dir)) visitDirectory(dir);
  }
  if (!paths.includes("apps/web/lib/parts/switchboard/catalog.ts")) throw Error("Run at the repository root");
  return paths;
}

export function checkSource(paths = sources()) {
  return paths.flatMap(path => audit(path, readFileSync(path, "utf8")).map(issue => path + " — " + issue));
}
