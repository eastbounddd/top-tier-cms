import { articleBlockSelector } from "./articleHeadingHtml";

const headings = "h1,h2,h3";
const textBlocks = "p,h1,h2,h3,h4,h5,h6,div,blockquote,pre";
export type EditorBlockFormat = "p" | "h2" | "h3";

function containingElement(node: Node) {
  return node instanceof Element ? node : node.parentElement;
}

export function selectedHeading(root: HTMLElement, range: Range): "h2" | "h3" | null {
  const start = containingElement(range.startContainer)?.closest("h2,h3");
  if (!start || !root.contains(start) || start.closest("[contenteditable=false]")) return null;
  const end = containingElement(range.endContainer)?.closest("h2,h3");
  if (start === end) return start.localName as "h2" | "h3";
  if (end?.localName !== start.localName) return null;
  const blocks = [...root.querySelectorAll("p,h1,h2,h3")].filter(block => range.intersectsNode(block));
  return blocks.every(block => block.localName === start.localName) ? start.localName as "h2" | "h3" : null;
}

export function preserveRange(range: Range, doc: Document, change: (start: Comment, end: Comment) => void) {
  const start = doc.createComment("");
  const end = range.collapsed ? start : doc.createComment("");
  if (end !== start) {
    const boundary = range.cloneRange();
    boundary.collapse(false);
    boundary.insertNode(end);
  }
  const boundary = range.cloneRange();
  boundary.collapse(true);
  boundary.insertNode(start);

  change(start, end);

  const restored = doc.createRange();
  restored.setStartBefore(start);
  if (end === start) restored.collapse(true);
  else restored.setEndBefore(end);
  start.remove();
  if (end !== start) end.remove();
  return restored;
}

function unwrapSelectedHeadingBlocks(root: HTMLElement, range: Range) {
  const wrapped = [...root.querySelectorAll(headings)].filter(heading =>
    !heading.closest("[contenteditable=false]") && range.intersectsNode(heading) && heading.querySelector(articleBlockSelector));
  if (!wrapped.length) return range;
  const doc = root.ownerDocument;
  return preserveRange(range, doc, (start, end) => {
    for (const heading of wrapped.reverse()) {
      const fragment = doc.createDocumentFragment();
      let paragraph: HTMLParagraphElement | undefined;
      for (const child of [...heading.childNodes]) {
        if (child instanceof Element && (child.matches(articleBlockSelector) || child.querySelector(articleBlockSelector))) {
          fragment.append(child);
          paragraph = undefined;
        } else if (child === start || child === end || child.nodeType === Node.COMMENT_NODE ||
            (child.nodeType === Node.TEXT_NODE && !child.textContent?.trim() && !paragraph)) {
          (paragraph ?? fragment).append(child);
        } else {
          if (!paragraph) {
            paragraph = doc.createElement("p");
            fragment.append(paragraph);
          }
          paragraph.append(child);
        }
      }
      heading.replaceWith(fragment);
    }
  });
}

export function formatSelectedEditorBlocks(root: HTMLElement, range: Range, target: EditorBlockFormat): Range | null {
  const selection = unwrapSelectedHeadingBlocks(root, range);
  const blocks = [...root.querySelectorAll(textBlocks)].filter(block => selection.intersectsNode(block) &&
    !block.closest("[contenteditable=false]") && !block.querySelector(articleBlockSelector));
  if (!blocks.length) return selection === range ? null : selection;
  if (blocks.every(block => block.localName === target)) return selection;
  const doc = root.ownerDocument;
  return preserveRange(selection, doc, () => {
    for (const block of blocks) {
      if (block.localName === target) continue;
      const replacement = doc.createElement(target);
      for (const { name, value } of Array.from(block.attributes)) replacement.setAttribute(name, value);
      replacement.append(...block.childNodes);
      block.replaceWith(replacement);
    }
  });
}
