"use client";

import { Facebook, Link as LinkIcon } from "lucide-react";
import { useState } from "react";

type ArticleShareProps = {
  title: string;
  url: string;
  xUrl: string;
};

export function ArticleShare({ title, url, xUrl }: ArticleShareProps) {
  const [copied, setCopied] = useState(false);
  const xShareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(xUrl)}`;
  const facebookShareUrl = `https://www.facebook.com/sharer.php?u=${encodeURIComponent(url)}`;
  const facebookMobileShareUrl = `https://m.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const input = document.createElement("textarea");
      input.value = url;
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      input.remove();
    }

    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="article-share" role="group" aria-label="Share article">
      <a
        className="article-share-icon"
        href={xShareUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on X"
        data-tooltip="Share on X"
      >
        {/* This 958-byte asset is already sized for the share button. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="article-share-x-logo" src="/x-share-logo.webp" width={17} height={17} loading="lazy" decoding="async" alt="" aria-hidden />
      </a>
      <a
        className="article-share-icon article-share-facebook-desktop"
        href={facebookShareUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on Facebook"
        data-tooltip="Share on Facebook"
      >
        <Facebook size={17} aria-hidden />
      </a>
      <a
        className="article-share-icon article-share-facebook-mobile"
        href={facebookMobileShareUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on Facebook"
        data-tooltip="Share on Facebook"
      >
        <Facebook size={17} aria-hidden />
      </a>
      <button
        className="article-share-icon"
        type="button"
        onClick={copyLink}
        aria-label="Copy article link"
        data-tooltip="Copy link"
      >
        <LinkIcon size={17} aria-hidden />
      </button>
      <span className={`article-share-confirmation${copied ? " visible" : ""}`} role="status" aria-live="polite">
        {copied ? "Link copied" : ""}
      </span>
    </div>
  );
}
