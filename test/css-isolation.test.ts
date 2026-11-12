import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// Every selector that can match an element owned by the host must be gated on this view being in
// the DOM and presented, so native mode (no plugin DOM) can never be affected by this stylesheet.
const GATE = '.oc-project-sidebar[data-presented="true"]';
// The shipped stylesheet is the entry's @import chain, flattened in cascade order.
const STYLES_DIR = "src/styles";
const imported = [...readFileSync(`${STYLES_DIR}/index.css`, "utf8").matchAll(/@import\s+"\.\/([\w-]+\.css)";/g)].map(m => m[1]!);
const css = imported.map(file => readFileSync(`${STYLES_DIR}/${file}`, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");

test("the style entry imports every stylesheet exactly once", () => {
  const onDisk = readdirSync(STYLES_DIR).filter(file => file.endsWith(".css") && file !== "index.css").sort();
  assert.deepEqual([...imported].sort(), onDisk);
  assert.equal(new Set(imported).size, imported.length);
});

function selectors(source: string): string[] {
  const out: string[] = [];
  let depth = 0; let buffer = "";
  const stack: string[] = [];
  for (const ch of source) {
    if (ch === "{") {
      const prelude = buffer.trim(); buffer = "";
      stack.push(prelude);
      // Statement blocks (@media, @supports) nest rules; declaration blocks end at "}".
      if (!/^@(media|supports|layer|container)\b/.test(prelude) && !prelude.startsWith("@")) out.push(...splitList(prelude));
      depth++;
    } else if (ch === "}") { depth--; stack.pop(); buffer = ""; }
    else if (ch === ";" && depth >= 0) { if (!stack.length) buffer = ""; else buffer += ch; }
    else buffer += ch;
  }
  return out;
}
function splitList(list: string): string[] {
  const parts: string[] = []; let depth = 0; let current = "";
  for (const ch of list) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === "," && depth === 0) { parts.push(current.trim()); current = ""; } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts.filter(Boolean);
}
// Keyframe step selectors (from/to/percentages) are not element selectors.
const all = selectors(css).filter(sel => !/^(from|to|\d+(\.\d+)?%)$/.test(sel));

test("stylesheet parsing finds the host-facing selectors it is meant to police", () => {
  assert.ok(all.length > 50);
  assert.ok(all.some(sel => sel.includes(".sidebar-shell")), "fixture sanity: host selectors exist");
});

// Splits a complex selector into compounds and the combinators between them.
function compounds(selector: string): { parts: string[]; combinators: string[] } {
  const parts: string[] = []; const combinators: string[] = []; let current = ""; let depth = 0; let pending = "";
  const flush = () => { if (current) { parts.push(current); current = ""; } };
  for (const ch of selector.trim()) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (depth === 0 && /[\s>+~]/.test(ch)) {
      if (current) { flush(); pending = ""; }
      pending += ch.trim() || (pending ? "" : " ");
      continue;
    }
    if (pending) { combinators.push(pending.replace(/\s+/g, "") || " "); pending = ""; }
    current += ch;
  }
  flush();
  return { parts, combinators };
}

test("every rule either is gated on the presented view or can only match inside plugin-owned elements", () => {
  const offenders: string[] = [];
  for (const sel of all) {
    if (sel.includes(GATE)) continue;
    if (/:has\(/.test(sel)) { offenders.push(sel); continue; }
    const { parts, combinators } = compounds(sel);
    // combinators[i] sits between parts[i] and parts[i + 1]. An `.oc-` ancestor reached only through
    // descendant/child combinators confines every match to our subtree (or to our own element).
    // Once inside our subtree even sibling combinators only reach other plugin-owned descendants.
    const confined = parts.some((part, index) => /\.oc-[\w-]+/.test(part) &&
      (index === parts.length - 1 || combinators[index] === " " || combinators[index] === ">"));
    if (!confined) offenders.push(sel);
  }
  assert.deepEqual(offenders, []);
});

test("gated rules require the exact presented attribute and name host elements deliberately", () => {
  const gated = all.filter(sel => sel.includes(GATE) && !/^\.oc-project-sidebar/.test(sel));
  assert.ok(gated.length >= 4);
  for (const sel of gated) assert.match(sel, /:has\(>? ?\.oc-project-sidebar\[data-presented="true"\]\)/, sel);
});

test("no selector targets the document root or body", () => {
  const offenders = all.filter(sel => compounds(sel).parts.some(part => /^(:root|html|body)(?![\w-])/.test(part)));
  assert.deepEqual(offenders, []);
});

test("custom properties are declared on plugin-owned elements only", () => {
  const declaring: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g; let match: RegExpExecArray | null;
  while ((match = re.exec(css))) if (/(^|[;\s])--oc-ps-[\w-]+\s*:/.test(match[2]!)) declaring.push(...splitList(match[1]!.trim()));
  assert.ok(declaring.length > 0);
  for (const sel of declaring) assert.match(sel, /^\.oc-(project-sidebar|agent-picker-menu|modal-backdrop|context-menu)$/, sel);
});

test("keyframes and animation names are namespaced", () => {
  for (const match of css.matchAll(/@keyframes\s+([\w-]+)/g)) assert.match(match[1]!, /^oc-/);
});

// The entry and every module extracted from it must leave host elements alone. toggle/rail-bridge.ts is the
// one deliberate exception: it marks the host's own rail item, and its writes are unwound on dispose.
// bridge-page.ts only decorates elements it creates itself.
const ENTRY_SOURCES = [
  "src/control-ui.ts", "src/constants.ts", "src/lifecycle.ts",
  ...["data", "actions"].flatMap(dir => readdirSync(`src/${dir}`).map(file => `src/${dir}/${file}`)),
  "src/toggle/view-toggle.ts",
];

test("control-ui entry modules never write classes, styles or attributes onto host elements", () => {
  for (const file of ENTRY_SOURCES) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /classList\.(add|toggle)|\.style\.|setAttribute|parentElement|\.closest\(/, file);
  }
});
