"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const visibleRows = 5;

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
    const rows = list.current;
    const fifth = rows?.children[visibleRows - 1];
    if (!element || !rows || !fifth || !scrollable) return;

    const measure = () => {
      const height = fifth.getBoundingClientRect().bottom - rows.getBoundingClientRect().top;
      element.style.maxHeight = `${height}px`;
      checkBottom();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rows);
    for (const row of Array.from(rows.children).slice(0, visibleRows)) observer.observe(row);
    return () => {
      observer.disconnect();
      element.style.removeProperty("max-height");
    };
  }, [children, scrollable]);

  return <div className="hub-board-list-frame" data-more-below={scrollable && moreBelow}>
    <div ref={box} className={`hub-board-list${scrollable ? " hub-board-scroll" : ""}`}
      tabIndex={0} role="region" aria-label={label} onScroll={scrollable ? checkBottom : undefined}>
      <ul ref={list}>{children}</ul>
    </div>
  </div>;
}
