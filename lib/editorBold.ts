import { articleBlockSelector } from "./articleHeadingHtml";
import { preserveRange } from "./editorBlockFormat";

const blocks = articleBlockSelector + ",td,th";
const protectedContent = '[contenteditable="false"],[data-promo-block],.cms-promo,.cms-video,.x-editor-tweet-preview,.x-post-embed,.twitter-tweet,.rank-badge,img,svg,iframe,video,audio,object,embed';
const boldTag = "b,strong";
type TextRun = { block: HTMLElement; nodes: Text[] };

export function isProtectedBoldTarget(node: Node) {
  const element = node instanceof Element ? node : node.parentElement;
  return Boolean(element?.closest(protectedContent));
}

function weight(element: HTMLElement) {
  const value = element.style.fontWeight;
  if (value && !["inherit", "unset", "revert", "revert-layer"].includes(value)) {
    return value === "bold" || value === "bolder" || Number(value) >= 600;
  }
  return element.matches(boldTag) ? true : undefined;
}

function weightSource(root: HTMLElement, node: Text) {
  for (let element = node.parentElement; element && element !== root; element = element.parentElement) {
    if (weight(element) !== undefined) return element;
  }
}

function textRuns(root: HTMLElement, range: Range) {
  const runs: TextRun[] = [];
  let current: TextRun | undefined;
  function visit(parent: Node, block: HTMLElement) {
    for (const child of parent.childNodes) {
      if (!range.intersectsNode(child)) continue;
      if (child instanceof HTMLElement && child.matches(protectedContent) || child instanceof SVGElement) {
        current = undefined;
      } else if (child instanceof HTMLElement && child.matches(blocks)) {
        current = undefined;
        visit(child, child);
        current = undefined;
      } else if (child instanceof Text) {
        const start = child === range.startContainer ? range.startOffset : 0;
        const end = child === range.endContainer ? range.endOffset : child.length;
        if (start === end) continue;
        if (current?.block !== block) {
          current = { block, nodes: [] };
          runs.push(current);
        }
        current.nodes.push(child);
      } else {
        visit(child, block);
      }
    }
  }
  visit(root, root);
  return runs;
}

function clearWeight(element: HTMLElement) {
  element.style.removeProperty("font-weight");
  if (!element.getAttribute("style")?.trim()) element.removeAttribute("style");
}

function unwrap(element: HTMLElement) {
  element.replaceWith(...element.childNodes);
}

function removeBoldTag(element: HTMLElement, replacementTag = "span") {
  if (!element.attributes.length) {
    unwrap(element);
    return;
  }
  const replacement = element.ownerDocument.createElement(replacementTag);
  for (const { name, value } of element.attributes) replacement.setAttribute(name, value);
  replacement.append(...element.childNodes);
  element.replaceWith(replacement);
}

// Move a block's inline weight to its text so part of a paragraph can be
// unbolded without splitting the paragraph or changing adjacent text.
function splitBlockWeights(root: HTMLElement, selected: TextRun[]) {
  const sources = new Set<HTMLElement>();
  for (const { nodes } of selected) {
    for (const node of nodes) {
      for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
        if (weight(el) && (el.matches(blocks) || el.querySelector(blocks))) sources.add(el);
      }
    }
  }
  for (const source of sources) {
    const range = root.ownerDocument.createRange();
    range.selectNodeContents(source);
    const affected = textRuns(source, range).flatMap(run => run.nodes)
      .filter(node => weightSource(root, node) === source);
    const value = source.style.fontWeight;
    const priority = source.style.getPropertyPriority("font-weight");
    for (const node of affected) {
      const wrapper = root.ownerDocument.createElement(value ? "span" : "strong");
      if (value) wrapper.style.setProperty("font-weight", value, priority);
      node.before(wrapper);
      wrapper.append(node);
    }
    clearWeight(source);
    if (source.matches(boldTag)) removeBoldTag(source, "div");
  }
}

function liftBoundary(marker: Comment, container: HTMLElement, split: Set<HTMLElement>) {
  while (marker.parentElement !== container) {
    const left = marker.parentElement!;
    const right = left.cloneNode(false) as HTMLElement;
    while (marker.nextSibling) right.append(marker.nextSibling);
    left.after(marker);
    if (right.firstChild) {
      if (left.firstChild) right.removeAttribute("id");
      marker.after(right);
      split.add(right);
    }
    split.add(left);
  }
}

function formatRun(run: TextRun, makeBold: boolean, split: Set<HTMLElement>) {
  const doc = run.block.ownerDocument;
  const range = doc.createRange();
  const last = run.nodes.at(-1)!;
  range.setStart(run.nodes[0], 0);
  range.setEnd(last, last.length);
  let container = (range.commonAncestorContainer instanceof HTMLElement
    ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)!;
  for (let el = container; el !== run.block; el = el.parentElement!) {
    if (el.matches(boldTag) || el.style.fontWeight) container = el.parentElement!;
  }
  const start = doc.createComment("");
  const end = doc.createComment("");
  const endRange = range.cloneRange();
  endRange.collapse(false);
  endRange.insertNode(end);
  range.collapse(true);
  range.insertNode(start);
  liftBoundary(start, container, split);
  liftBoundary(end, container, split);
  range.setStartAfter(start);
  range.setEndBefore(end);
  const selected = range.extractContents();
  for (const element of selected.querySelectorAll<HTMLElement>("*")) {
    clearWeight(element);
    if (element.matches(boldTag)) removeBoldTag(element);
  }
  for (const span of selected.querySelectorAll("span")) {
    if (!span.attributes.length) unwrap(span);
    // The editor's pasted-span reset otherwise wins over inherited bold.
    else if (makeBold) span.style.setProperty("font-weight", "inherit", "important");
  }
  if (makeBold) {
    const strong = doc.createElement("strong");
    strong.append(selected);
    end.before(strong);
  } else {
    end.before(selected);
  }
  start.remove();
  end.remove();
}

export function toggleSelectedEditorBold(root: HTMLElement, range: Range): Range | null {
  if (range.collapsed || !root.contains(range.commonAncestorContainer) ||
      isProtectedBoldTarget(range.startContainer) || isProtectedBoldTarget(range.endContainer)) return null;
  const split = new Set<HTMLElement>();
  const restored = preserveRange(range, root.ownerDocument, (start, end) => {
    const contents = root.ownerDocument.createRange();
    contents.setStartAfter(start);
    contents.setEndBefore(end);
    const runs = textRuns(root, contents);
    const words = runs.flatMap(run => run.nodes).filter(node => node.data.trim());
    if (!words.length) return;
    const makeBold = !words.every(node => {
      const source = weightSource(root, node);
      return source && weight(source);
    });
    if (!makeBold) {
      splitBlockWeights(root, runs);
      contents.setStartAfter(start);
      contents.setEndBefore(end);
    }
    for (const run of textRuns(root, contents).reverse()) {
      if (run.nodes.some(node => node.data.trim())) formatRun(run, makeBold, split);
    }
  });
  for (const element of split) {
    if ([...element.childNodes].every(node => node instanceof Text && !node.length)) element.remove();
  }
  return restored;
}
