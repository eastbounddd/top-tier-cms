import { parse, type DefaultTreeAdapterMap } from "parse5";
import { on3Teams } from "./on3Teams";

type ObjectData = Record<string, unknown>;
type Node = DefaultTreeAdapterMap["node"];
type Entry = {
  external_id: string; player_name: string; position: string | null; stars: number | null;
  detail: string | null; announced_on: string; headshot_url: string | null; source_url: string;
  status: string; portal_status?: string;
};

const object = (value: unknown): ObjectData =>
  value && typeof value === "object" && !Array.isArray(value) ? value as ObjectData : {};
const text = (value: unknown): string | null => {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
};
const label = (value: unknown) => text(value) ?? text(object(value).name ?? object(value).label);

function embeddedData(html: string) {
  function findScript(node: Node): string | undefined {
    if ("tagName" in node && node.tagName === "script" && node.attrs.some(a => a.name === "id" && a.value === "__NEXT_DATA__")) {
      return node.childNodes.map(child => "value" in child ? child.value : "").join("");
    }
    if ("childNodes" in node) {
      for (const child of node.childNodes) {
        const found = findScript(child);
        if (found !== undefined) return found;
      }
    }
  }
  const json = findScript(parse(html));
  if (!json) throw new Error("Missing On3 __NEXT_DATA__");
  return object(object(object(JSON.parse(json)).props).pageProps);
}

function playerRows(html: string) {
  const data = object(embeddedData(html).playerList);
  const pagination = object(data.pagination);
  const singlePage = Array.isArray(data.list) && (data.list.length ? pagination.pageCount === 1 : pagination.pageCount === 0 || pagination.pageCount === 1);
  if (!Array.isArray(data.list) || pagination.count !== data.list.length || !singlePage) {
    throw new Error("On3 collection is missing a verified total or is paginated");
  }
  return data.list.map(object);
}

function headshot(value: unknown) {
  const asset = object(value);
  const domain = text(asset.domainOverride) ?? text(asset.domain);
  const source = text(asset.sourceOverride) ?? text(asset.source);
  if (asset.assetType !== "Image" || domain !== "on3static.com" || !source?.startsWith("/uploads/") ||
      /silhouette|placeholder|default|no[-_]?photo/i.test(source)) return null;

  try {
    const url = new URL(`https://${domain}${source}`);
    return url.origin === "https://on3static.com" && url.pathname.startsWith("/uploads/") ? url.href : null;
  } catch {
    return null;
  }
}

function hasAnnouncementDate(row: ObjectData, transfer: boolean) {
  const movement = object(row.status);
  return text(transfer ? movement.transferEntered ?? movement.date : movement.date) !== null;
}

function playerEntry(row: ObjectData, status: string, source_url: string, transfer = false): Entry {
  const player = object(row.player);
  const movement = object(row.status);
  const external_id = assetKey(player);
  const player_name = text(player.fullName);
  const position = text(object(player.position).abbr);
  const date = text(transfer ? movement.transferEntered ?? movement.date : movement.date);
  const announced_on = date?.match(/^\d{4}-\d{2}-\d{2}(?=$|T)/)?.[0];
  if (!external_id || !player_name || !announced_on || Number.isNaN(Date.parse(announced_on)) ||
    new Date(announced_on).toISOString().slice(0, 10) !== announced_on) {
    throw new Error("On3 row is missing a player identity or valid announcement date");
  }

  const rating = object(row.rating);
  const stars = Number(rating.consensusStars ?? rating.stars);
  const hometown = player.hometown ?? row.hometown;
  const hometownLabel = label(hometown) ?? [text(object(hometown).city), text(object(hometown).state)].filter(Boolean).join(", ");
  const rank = Number(rating.consensusNationalRank ?? rating.nationalRank ?? player.nationalRank);
  const detail = [
    label(player.highSchool ?? row.highSchool), hometownLabel, Number.isInteger(rank) && rank > 0 ? `National #${rank}` : null,
    ...(transfer ? [label(movement.transferredAsset), label(movement.committedAsset)] : []),
  ].filter(Boolean).join(" · ") || null;

  return {
    external_id, player_name, position, status, announced_on, detail, source_url,
    stars: Number.isInteger(stars) && stars >= 1 && stars <= 5 ? stars : null,
    headshot_url: headshot(player.defaultAsset),
  };
}

function assetKey(value: ObjectData) {
  return typeof value.key === "number" && Number.isSafeInteger(value.key) && value.key > 0
    ? String(value.key) : null;
}

function teamKey(team: string) {
  const key = team.match(/-(\d+)$/)?.[1];
  if (!key) throw new Error("On3 team slug is missing its numeric key");
  return key;
}

export function parseOn3Commits(html: string, source: string, team: string, warnings: string[] = []) {
  const school = teamKey(team);
  return unique(playerRows(html).flatMap(row => {
    const status = object(row.status);
    if (!hasAnnouncementDate(row, false)) { warnings.push(`Skipped On3 commit without an announcement date: ${text(object(row.player).fullName) ?? "unknown"}`); return []; }
    const destination = assetKey(object(status.committedAsset));
    if (destination && destination !== school) return [];
    if (status.type === "Signed" || status.type === "Enrolled") return [playerEntry(row, "Signed", source)];
    if (status.type === "Committed") return [playerEntry(row, "Verbal", source)];
    throw new Error("Unknown On3 commitment status");
  }));
}

const portalStatuses: Readonly<Record<string, string | undefined>> = {
  Expected: "Expected", Entered: "Entered", Committed: "Committed", Signed: "Committed",
  Enrolled: "Committed", Withdrawn: "Withdrawn",
};

export function parseOn3Transfers(html: string, source: string, team: string, warnings: string[] = []) {
  const school = teamKey(team);
  const portal: Entry[] = [];
  const transfers: Entry[] = [];

  for (const row of playerRows(html)) {
    const status = object(row.status);
    const state = text(status.type);
    const portalStatus = state && portalStatuses[state];
    if (!portalStatus) throw new Error("Unknown On3 portal status");

    const from = object(status.transferredAsset);
    const to = object(status.committedAsset);
    const movement = assetKey(from) === school ? "Out" : assetKey(to) === school ? "In" : null;
    if (!movement) throw new Error("On3 transfer does not identify the team's role");

    if (!hasAnnouncementDate(row, true)) { warnings.push(`Skipped On3 transfer without an announcement date: ${text(object(row.player).fullName) ?? "unknown"}`); continue; }
    const entry = playerEntry(row, portalStatus, source, true);
    portal.push(entry);
    if (portalStatus === "Withdrawn" && movement === "In") continue;

    const origin = text(from.name) ?? "previous school";
    const destination = text(to.name);
    const suffix = state === "Enrolled" ? "enrolled" : portalStatus.toLowerCase();
    const route = movement === "In" ? `From ${origin}` : destination ? `To ${destination}` : "No new school yet";
    const detail = portalStatus === "Withdrawn"
      ? `Withdrew from the portal, staying at ${origin}`
      : `${route} · ${suffix}`;
    transfers.push({ ...entry, status: movement, portal_status: portalStatus, detail });
  }
  return { portal: unique(portal), transfers: unique(transfers) };
}

function unique(entries: Entry[]) {
  if (new Set(entries.map(entry => entry.external_id)).size !== entries.length) {
    throw new Error("Duplicate On3 player identity in a board");
  }
  return entries;
}

export function on3BoardSources(slug: string, cycle: number) {
  const team = on3Teams[slug];
  if (!team) return null;
  const base = `https://www.on3.com/college/${team}/football/${cycle}`;
  return { team, commits: `${base}/commits/`, transfers: `${base}/transfers/` };
}

export function on3ClassYear(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago", year: "numeric", month: "numeric",
  }).formatToParts(date);
  return Number(parts.find(part => part.type === "year")?.value)
    + Number(Number(parts.find(part => part.type === "month")?.value) >= 7);
}
