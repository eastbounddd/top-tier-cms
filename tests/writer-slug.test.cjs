const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function load(file) {
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", code)(require, module, module.exports);
  return module.exports;
}

const { writerSlugFromName, writerSlugForForm, isWriterSlug } = load("lib/writerPaths.ts");

test("writer names become lowercase hyphenated slugs with accents removed", () => {
  assert.equal(writerSlugFromName("Dylan Kite"), "dylan-kite");
  assert.equal(writerSlugFromName("  José Niño  "), "jose-nino");
  assert.equal(writerSlugFromName("Mary-Jane O'Brien"), "mary-jane-o-brien");
  assert.equal(writerSlugFromName("Caleb   Gurley"), "caleb-gurley");
  assert.equal(isWriterSlug(writerSlugFromName("Dylan Kite")), true);
  assert.equal(isWriterSlug(""), false);
  assert.equal(isWriterSlug("Dylan Kite"), false);
});

test("autofill stops after a manual edit and never replaces a published slug", () => {
  assert.equal(writerSlugForForm({ id: "", slug: "", name: "Dylan Kite", slugLocked: false }), "dylan-kite");
  assert.equal(writerSlugForForm({ id: "", slug: "custom-slug", name: "Someone Else", slugLocked: true }), "custom-slug");
  assert.equal(writerSlugForForm({ id: "writer-1", slug: "dylan-kite", name: "Dylan Kite Jr.", slugLocked: false }), "dylan-kite");
  assert.equal(writerSlugForForm({ id: "writer-1", slug: "dylan-kite", name: "Dylan Kite Jr.", slugLocked: true }), "dylan-kite");
});
