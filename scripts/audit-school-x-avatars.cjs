const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const sharp = require("sharp");
const ts = require("typescript");

const root = join(__dirname, "..");
process.chdir(root);

function load(file, resolveImport = require) {
  const source = readFileSync(join(root, file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exported = {};
  new Function("require", "exports", outputText)(resolveImport, exported);
  return exported;
}

const registry = load("lib/schools.ts");
const { schoolXAvatar } = load("lib/schoolColors.ts", id => id === "@/lib/schools" ? registry : require(id));

async function main() {
  const accounts = registry.schools.filter(school => school.xHandle);
  const missing = [];
  for (const school of accounts) {
    const avatar = schoolXAvatar(school.slug);
    const image = avatar && await sharp(join(root, "public", avatar)).stats().catch(() => null);
    if (!image) missing.push(school);
  }
  for (const { name, slug, xHandle } of missing.sort((a, b) => a.name.localeCompare(b.name))) {
    console.log(`${name} (@${xHandle}): public/images/x-avatars/${slug}.jpg`);
  }
  console.log(`${accounts.length - missing.length}/${accounts.length} school X accounts have usable avatar files.`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
