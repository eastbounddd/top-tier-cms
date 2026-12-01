import { parseFragment, type DefaultTreeAdapterTypes as Tree } from "parse5";

const headingTags = new Set(["h1", "h2", "h3"]);
const blockTags = new Set([
  "address", "article", "aside", "blockquote", "details", "dialog", "div", "dl", "dt", "dd",
  "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6",
  "header", "hgroup", "hr", "li", "main", "menu", "nav", "ol", "p", "pre", "section", "summary", "table", "ul",
]);
export const articleBlockSelector = [...blockTags].join(",");
const editLimit = 120;
const publicLimit = 150;

type Edit = { start: number; end: number; text: string };
type Location = { startOffset: number; endOffset: number };

function elements(html: string) {
  const nodes: Tree.Element[] = [];
  function visit(node: Tree.ParentNode) {
    for (const child of node.childNodes) {
      if (!("tagName" in child)) continue;
      nodes.push(child);
      visit(child);
    }
  }
  visit(parseFragment(html, { sourceCodeLocationInfo: true }));
  return nodes;
}

function text(node: Tree.Node): string {
  if (node.nodeName === "#text" && "value" in node) return node.value;
  if ("tagName" in node && node.tagName === "br") return " ";
  return "childNodes" in node ? node.childNodes.map(text).join("") : "";
}

function textLength(node: Tree.Node) {
  return Array.from(text(node).replace(/\s+/g, " ").trim()).length;
}

function wrapsBlocks(node: Tree.Element): boolean {
  return node.childNodes.some(child => "tagName" in child && (blockTags.has(child.tagName) || wrapsBlocks(child)));
}

export function articleHeadingIssues(html: string) {
  const nodes = elements(html);
  const headings = nodes.filter(node => headingTags.has(node.tagName));
  const paragraphs = nodes.filter(node => node.tagName === "p" && textLength(node) > 0);
  return {
    long: headings.some(node => textLength(node) > editLimit),
    wrapped: headings.some(wrapsBlocks),
    outnumber: headings.filter(node => textLength(node) > 0).length > paragraphs.length,
  };
}

function applyEdits(html: string, edits: Edit[]) {
  let result = "";
  let offset = 0;
  for (const { start, end, text } of edits.sort((a, b) => a.start - b.start || a.end - b.end)) {
    // The HTML parser may reconstruct an inline element using the same source location.
    if (start < offset) continue;
    result += html.slice(offset, start) + text;
    offset = end;
  }
  return result + html.slice(offset);
}

function attributeValue(value: string) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function normalizeArticleHeadings(html: string, mode: "paste" | "public" = "public") {
  const edits: Edit[] = [];
  const replace = (location: Location, value = "") => {
    edits.push({ start: location.startOffset, end: location.endOffset, text: value });
  };

  for (const node of elements(html)) {
    const location = node.sourceCodeLocation;
    if (!location?.startTag) continue;
    const heading = headingTags.has(node.tagName);
    if ((heading && wrapsBlocks(node)) || (mode === "paste" && node.tagName === "o:p")) {
      replace(location.startTag);
      if (location.endTag) replace(location.endTag);
      continue;
    }
    if (heading && textLength(node) > (mode === "paste" ? editLimit : publicLimit)) {
      const start = location.startTag.startOffset;
      edits.push({ start: start + 1, end: start + node.tagName.length + 1, text: "p" });
      if (location.endTag) replace(location.endTag, "</p>");
      else edits.push({ start: location.endOffset, end: location.endOffset, text: "</p>" });
    }

    for (const { name, value } of node.attrs) {
      const attribute = location.attrs?.[name];
      if (!attribute) continue;
      if (name === "data-pm-slice" || name === "paraid" || name === "paraeid") {
        replace(attribute);
      } else if (name === "class" && /\b(?:SCXW|Mso)/i.test(value)) {
        const clean = value.split(/\s+/).filter(token => !/^(?:SCXW|Mso)/i.test(token)).join(" ");
        replace(attribute, clean ? 'class="' + attributeValue(clean) + '"' : "");
      } else if (name === "style") {
        const clean = value.replace(/(^|;)\s*(?:mso-[\w-]+\s*:[^;]*|font(?:-family)?\s*:[^;]*(?:Aptos|Segoe|Barlow\s+Condensed)[^;]*)/gi, "$1")
          .split(";").map(part => part.trim()).filter(Boolean).join("; ");
        const original = value.split(";").map(part => part.trim()).filter(Boolean).join("; ");
        if (clean !== original) replace(attribute, clean ? 'style="' + attributeValue(clean) + '"' : "");
      } else if (name === "face" && /Aptos|Segoe|Barlow\s+Condensed/i.test(value)) {
        replace(attribute);
      }
    }
  }
  return applyEdits(html, edits);
}
