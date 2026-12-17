const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

function load(file, stubs) {
  const output = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exportsObject = {};
  new Function("exports", "require", "module", "__filename", "__dirname", output)(
    exportsObject,
    request => (stubs[request] ? stubs[request] : require(request)),
    { exports: exportsObject },
    path.resolve(file),
    path.dirname(path.resolve(file)),
  );
  return exportsObject;
}

const { schools } = load("lib/schools.ts", {});
const { schoolColors, schoolLabelStyle } = load("lib/schoolColors.ts", { "@/lib/schools": { getSchoolBySlug: slug => schools.find(school => school.slug === slug) } });

const darkSurfaces = ["#17191d", "#202329", "#262a31"];
const lightSurfaces = ["#ffffff", "#f8f9fa", "#fafafa"];

function channels(hex) {
  const full = hex.replace("#", "");
  return [0, 2, 4].map(start => parseInt(full.slice(start, start + 2), 16));
}

function mix(foreground, background, amount) {
  const fg = channels(foreground);
  const bg = channels(background);
  return fg.map((channel, index) => Math.round(channel * amount + bg[index] * (1 - amount)));
}

function luminance(rgb) {
  const linear = rgb.map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(ink, swatch) {
  const [light, dark] = [luminance(channels(ink)), luminance(swatch)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function parseMix(value) {
  const match = String(value).match(/color-mix\(in srgb, (#[0-9A-F]{6}) (\d+)%, transparent\)/i);
  assert.ok(match, `expected a translucent school fill, got ${value}`);
  return { fill: match[1], amount: Number(match[2]) / 100 };
}

function tone(style, mode) {
  const suffix = mode === "dark" ? "-dark" : "";
  const background = parseMix(style[`--school-label-bg${suffix}`]);
  return { ...background, ink: style[`--school-label-ink${suffix}`], border: style[`--school-label-border${suffix}`] };
}

function worst(toneValue, surfaces) {
  return Math.min(...surfaces.map(surface => contrast(toneValue.ink, mix(toneValue.fill, surface, toneValue.amount))));
}

test("every school label stays readable on light and dark cards", () => {
  for (const school of schools) {
    const style = schoolLabelStyle(school.slug);
    const colors = schoolColors(school.slug);
    for (const [mode, surfaces] of [["light", lightSurfaces], ["dark", darkSurfaces]]) {
      const badge = tone(style, mode);
      const ratio = worst(badge, surfaces);
      assert.ok(ratio >= 4.5, `${school.name} ${mode} text ${badge.ink} on ${Math.round(badge.amount * 100)}% ${badge.fill} is ${ratio.toFixed(2)}:1`);
      assert.match(badge.border, /^#[0-9A-F]{6}$/i, `${school.name} ${mode} border`);
      const allowed = [colors.primary, colors.secondary, "#FFFFFF", "#111111"].map(color => color.toUpperCase());
      assert.ok(allowed.includes(badge.fill.toUpperCase()), `${school.name} ${mode} fill ${badge.fill} is not a school color`);
    }
  }
});

test("LSU uses purple and gold in both modes", () => {
  const style = schoolLabelStyle("lsu");
  for (const mode of ["light", "dark"]) {
    const badge = tone(style, mode);
    assert.equal(badge.fill.toUpperCase(), "#461D7C");
    assert.equal(badge.ink.toUpperCase(), "#FDD023");
    assert.ok(worst(badge, mode === "dark" ? darkSurfaces : lightSurfaces) >= 4.5);
  }
});

test("black and navy schools do not use a dark ink on dark cards", () => {
  for (const slug of ["missouri", "iowa", "ucf", "vanderbilt", "wake-forest", "michigan", "penn-state", "ole-miss"]) {
    const badge = tone(schoolLabelStyle(slug), "dark");
    assert.ok(luminance(channels(badge.ink)) > 0.2, `${slug} dark ink ${badge.ink} is too dark`);
  }
});
