"use client";

import Image from "next/image";
import { useState } from "react";
import { publicStorageHost } from "@/lib/publicStorageHost";

export function SchoolBoardHeadshot({ name, source }: { name: string; source?: string | null }) {
  const [failedSource, setFailedSource] = useState<string>();
  const src = source?.trim();
  const local = src?.startsWith("/") && !/^\/[\/\\]/.test(src);
  const remote = src && URL.canParse(src) ? new URL(src) : undefined;
  const validRemote = remote && ["https:", "http:"].includes(remote.protocol) && !remote.username && !remote.password;
  const optimizedRemote = validRemote && remote.protocol === "https:" && !remote.port &&
    (remote.hostname === publicStorageHost() || remote.hostname === "a.espncdn.com" ||
      (remote.hostname === "on3static.com" && remote.pathname.startsWith("/uploads/")));
  if (!src || (!local && !validRemote) || failedSource === src) {
    const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase();
    return <span className="hub-player-headshot hub-player-initials" aria-hidden="true">{initials}</span>;
  }
  return <Image src={src} alt={name} width={56} height={56} loading="lazy"
    className="hub-player-headshot" unoptimized={!local && !optimizedRemote} onError={() => setFailedSource(src)} />;
}
