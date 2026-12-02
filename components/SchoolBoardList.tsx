"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const visibleRows = 5;
const maxVisibleRows = 7;

export function SchoolBoardList({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const scrollable = count > visibleRows;

  function checkBottom() {
    const element = box.current;
    setMoreBelow(Boolean(element && element.scrollHeight - element.clientHeight - element.scrollTop > 1));
  }

  useLayoutEffect(() => {
    const element = box.current;
    const frame = element?.parentElement;
    const rows = list.current;
    const fifth = rows?.children[visibleRows - 1];
    if (!element || !frame || !rows || !fifth || !scrollable) return;
    const lastVisible = rows.children[Math.min(count, maxVisibleRows) - 1];

    const measure = () => {
      const top = rows.getBoundingClientRect().top;
      element.style.setProperty("--board-list-height", `${fifth.getBoundingClientRect().bottom - top}px`);
      frame.style.maxHeight = `${lastVisible.getBoundingClientRect().bottom - top}px`;
      checkBottom();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(rows);
    for (const row of Array.from(rows.children).slice(0, maxVisibleRows)) observer.observe(row);
    return () => {
      observer.disconnect();
      element.style.removeProperty("--board-list-height");
      frame.style.removeProperty("max-height");
    };
  }, [children, count, scrollable]);

  return <div className="hub-board-list-frame" data-more-below={scrollable && moreBelow}>
    <div ref={box} className={`hub-board-list${scrollable ? " hub-board-scroll" : ""}`}
      tabIndex={0} role="region" aria-label={label} onScroll={scrollable ? checkBottom : undefined}>
      <ul ref={list}>{children}</ul>
    </div>
  </div>;
}
