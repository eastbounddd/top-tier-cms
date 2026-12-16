const retiredWriters: Readonly<Record<string, string>> = {
  "kary-haeth-ca0cf206": "kary-heath",
  "kary-haeth": "kary-heath",
  "kary-heath-ab2ac1d3": "kary-heath",
};

export const canonicalWriterSlug = (slug: string) => Object.hasOwn(retiredWriters, slug) ? retiredWriters[slug] : slug;
export const writerPath = (slug: string) => `/writers/${encodeURIComponent(canonicalWriterSlug(slug))}`;

const writerSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Lowercase hyphenated profile slug. Accents are removed and other punctuation becomes a hyphen. */
export function writerSlugFromName(name: string) {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function isWriterSlug(slug: string) {
  return writerSlugPattern.test(slug);
}

/** Keep a published or hand-edited slug. Otherwise build one from the name. */
export function writerSlugForForm(input: { id: string; slug: string; name: string; slugLocked: boolean }) {
  if (input.id || input.slugLocked) return input.slug;
  return writerSlugFromName(input.name);
}
