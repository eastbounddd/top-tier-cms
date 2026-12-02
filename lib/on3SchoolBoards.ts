import { parse, type DefaultTreeAdapterMap } from "parse5";
import { on3Teams } from "./on3Teams";

type ObjectData = Record<string, unknown>;
type Node = DefaultTreeAdapterMap["node"];
type Entry = {
  external_id: string; player_name: string; position: string | null; stars: number | null;
  detail: string | null; announced_on: string; headshot_url: string | null; source_url: string;
  status: string;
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

function collection(value: unknown, parent: ObjectData) {
  const data = object(value);
  const rows = Array.isArray(value) ? value : data.items ?? data.results ?? data.entries ?? data.players ?? data.data;
  const pagination = { ...object(parent.pagination), ...object(data.pagination), ...object(data.pageInfo) };
  const total = pagination.totalCount ?? pagination.total ?? data.totalCount ?? data.total ?? parent.totalCount ?? parent.total;
  if (!Array.isArray(rows) || total !== rows.length || [parent, data, pagination].some(info =>
    info.hasNextPage === true || info.nextPage != null || info.nextCursor != null)) {
    throw new Error("On3 collection is missing a verified total or is paginated");
  }
  return rows.map(object);
}

function originOfSchool(value: unknown) {
  return text(object(value).slug ?? object(value).url ?? value)?.replace(/\/$/, "").split("/").pop();
}

function headshot(value: unknown) {
  const image = object(value);
  const raw = text(image.url ?? image.src ?? value);
  if (!raw || image.isDefault === true || /silhouette|placeholder|default|no[-_]?photo/i.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.origin !== "https://on3static.com" || url.username || url.password) return null;
    const path = url.pathname.replace(/^\/cdn-cgi\/image\/[^/]+(?=\/uploads\/)/, "");
    return path.startsWith("/uploads/") ? url.origin + path : null;
  } catch {
    return null;
  }
}

function playerEntry(row: ObjectData, status: string, source_url: string): Entry {
  const player = object(row.player ?? row.prospect ?? row.athlete);
  const external_id = text(player.id ?? row.playerId ?? player.slug ?? row.playerSlug ?? row.id ?? row.slug);
  const player_name = label(player.fullName ?? player.name ?? row.playerName ?? row.fullName ?? row.name);
  const position = label(player.position ?? row.position);
  const date = text(row.announcedOn ?? row.commitmentDate ?? row.transferDate ?? row.statusDate ?? row.date);
  const announced_on = date?.match(/^\d{4}-\d{2}-\d{2}(?=$|T)/)?.[0];
  if (!external_id || !player_name || !announced_on || Number.isNaN(Date.parse(announced_on)) ||
    new Date(announced_on).toISOString().slice(0, 10) !== announced_on) {
    throw new Error("On3 row is missing a player identity or valid announcement date");
  }
  const stars = Number(player.stars ?? row.stars);
  const hometown = player.hometown ?? row.hometown;
  const hometownLabel = label(hometown) ?? [text(object(hometown).city), text(object(hometown).state)].filter(Boolean).join(", ");
  const rank = Number(player.nationalRank ?? row.nationalRank);
  const detail = [
    label(player.highSchool ?? row.highSchool), hometownLabel, Number.isInteger(rank) && rank > 0 ? `National #${rank}` : null,
    label(row.previousSchool ?? row.fromTeam), label(row.newSchool ?? row.toTeam),
  ].filter(Boolean).join(" · ") || null;
  return {
    external_id, player_name, position, status, announced_on, detail, source_url,
    stars: Number.isInteger(stars) && stars >= 1 && stars <= 5 ? stars : null,
    headshot_url: headshot(player.headshotUrl ?? player.headshot ?? player.imageUrl ?? row.headshotUrl),
  };
}

export function parseOn3Commits(html: string, source: string) {
  const data = embeddedData(html);
  const rows = collection(data.commits ?? data.commitments ?? data.teamCommits, data);
  return unique(rows.flatMap(row => {
    const status = label(row.commitmentStatus ?? row.status)?.toLowerCase();
    if (status === "decommitted") return [];
    if (status === "signed" || status === "enrolled") return [playerEntry(row, "Signed", source)];
    if (status === "verbal" || status === "committed") return [playerEntry(row, "Verbal", source)];
    throw new Error("Unknown On3 commitment status");
  }));
}

const portalStatuses: Readonly<Record<string, string | undefined>> = {
  expected: "Expected", entered: "Entered", committed: "Committed", signed: "Committed",
  enrolled: "Committed", withdrawn: "Withdrawn",
};

export function parseOn3Transfers(html: string, source: string, team: string) {
  const props = embeddedData(html);
  const feed = props.transfers ?? props.teamTransfers ?? props.portalEntries;
  const data = object(feed);
  const grouped = data.incoming !== undefined || data.outgoing !== undefined;
  const rows = grouped ? [
    ...collection(data.incoming, {}).map(row => ({ ...row, direction: "In" }) as ObjectData),
    ...collection(data.outgoing, {}).map(row => ({ ...row, direction: "Out" }) as ObjectData),
  ] : collection(feed, props);
  const portal: Entry[] = [];
  const transfers: Entry[] = [];
  for (const row of rows) {
    const state = label(row.transferStatus ?? row.portalStatus ?? row.status)?.toLowerCase();
    const status = state && portalStatuses[state];
    if (!status) throw new Error("Unknown On3 portal status");
    const entry = playerEntry(row, status, source);
    const direction = label(row.direction)?.toLowerCase();
    const from = originOfSchool(row.previousSchool ?? row.fromTeam);
    const to = originOfSchool(row.newSchool ?? row.toTeam);
    const movement = direction === "in" || direction === "incoming" || to === team ? "In"
      : direction === "out" || direction === "outgoing" || from === team ? "Out" : null;
    if (!movement) throw new Error("On3 transfer does not identify the team's role");
    portal.push(entry);
    if (status !== "Withdrawn" && status !== "Expected" && (movement === "Out" || status === "Committed")) {
      transfers.push({ ...entry, status: movement });
    }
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
