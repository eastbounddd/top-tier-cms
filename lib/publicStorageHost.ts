export function publicStorageHost() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !URL.canParse(url)) return undefined;
  const parsed = new URL(url);
  return parsed.protocol === "https:" ? parsed.hostname : undefined;
}
