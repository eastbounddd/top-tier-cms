const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const sharp = require("sharp");
const ts = require("typescript");

const root = join(__dirname, "..");
const registry = ts.transpileModule(readFileSync(join(root, "lib", "schools.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const exported = {};
new Function("exports", registry.outputText)(exported);
const { schools, schoolEspnLogo } = exported;

async function decodesLogo(input) {
  if (!input) return false;
  const stats = await sharp(input).ensureAlpha().stats().catch(() => undefined);
  return (stats?.channels[3]?.max ?? 0) > 0;
}

async function checkSchool(school) {
  const local = ["svg", "png", "webp"].map(ext => join(root, "public", "images", "schools", school.slug + "." + ext))
    .find(file => existsSync(file));
  const url = schoolEspnLogo(school);
  const hasLocal = await decodesLogo(local);
  let hasRemote = false;
  if (url) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      hasRemote = response.ok && await decodesLogo(Buffer.from(await response.arrayBuffer()));
    } catch {
      // Network failures are reported per school below.
    }
  }
  return { slug: school.slug, hasLocal, hasRemote, mapped: Boolean(url) };
}

async function main() {
  const results = [];
  for (let start = 0; start < schools.length; start += 8) {
    results.push(...await Promise.all(schools.slice(start, start + 8).map(checkSchool)));
  }
  const missing = results.filter(result => !result.hasLocal && !result.hasRemote);
  for (const result of results) {
    if (!result.mapped || !result.hasLocal || !result.hasRemote) {
      console.log(`${result.slug}: local ${result.hasLocal ? "OK" : "missing"}, ESPN ${result.hasRemote ? "OK" : result.mapped ? "unavailable" : "unmapped"}`);
    }
  }
  console.log(`${schools.length - missing.length}/${schools.length} schools have a logo (${results.filter(r => r.hasLocal).length} local, ${results.filter(r => r.hasRemote).length} ESPN).`);
  console.log(missing.length ? "Missing logos: " + missing.map(result => result.slug).join(", ") : "Missing logos: none");
  if (missing.length || results.some(result => !result.mapped)) process.exitCode = 1;
}

main().catch(error => { console.error(error); process.exitCode = 1; });
