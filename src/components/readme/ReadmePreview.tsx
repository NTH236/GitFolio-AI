"use client";

import React, { useState } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";

export interface ReadmePreviewProps {
  markdown: string;
}

/**
 * Strict URL sanitizer for Markdown links and images.
 * Permits only `http:`, `https:`, `mailto:`, fragment anchors (`#...`), and
 * single-slash relative paths (`/path`), blocking `javascript:`, `data:`,
 * `vbscript:`, `file:`, and protocol-relative `//` redirects.
 */
export function sanitizeMarkdownUrl(rawUrl: string): string {
  // Strip ASCII control characters (tabs, newlines, null bytes) used in XSS bypasses
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]+/g, "").trim();
  if (!cleaned) {
    return "";
  }

  if (cleaned.startsWith("#")) {
    return cleaned;
  }

  if (cleaned.startsWith("/") && !cleaned.startsWith("//")) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    if (
      parsed.protocol === "http:" ||
      parsed.protocol === "https:" ||
      parsed.protocol === "mailto:"
    ) {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

function extractTextFromNode(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractTextFromNode).join("");
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractTextFromNode(node.props.children);
  }
  return "";
}

function CodeBlockPre({ children }: { children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const codeText = extractTextFromNode(children).replace(/\n$/, "");
    if (!codeText || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div className="bg-light-secondary text-light-on-secondary rounded p-md flex items-start justify-between gap-md my-sm">
      <pre className="font-code text-code-sm leading-relaxed overflow-x-auto flex-1 min-w-0">
        {children}
      </pre>
      <button
        type="button"
        aria-label={copied ? "Code copied" : "Copy code block"}
        title={copied ? "Copied" : "Copy code"}
        onClick={handleCopy}
        className="p-xs rounded-xs text-dark-on-surface-muted hover:text-light-on-secondary shrink-0 transition-colors duration-state-change"
      >
        {copied ? (
          <Check className="w-4 h-4 text-emerald-success" aria-hidden="true" />
        ) : (
          <Copy className="w-4 h-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

const MARKDOWN_COMPONENTS: Components = {
  h1: ({ children }) => (
    <h1 className="font-headline text-headline-lg text-light-on-surface border-b border-light-outline pb-sm mb-sm break-words">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="font-title text-title-md text-light-on-surface border-b border-light-outline pb-xs mt-lg mb-sm break-words">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="font-label text-label-lg font-semibold text-light-on-surface mt-md mb-xs break-words">
      {children}
    </h3>
  ),
  p: ({ children }) => (
    <p className="font-body text-body-md text-light-on-surface leading-relaxed my-sm break-words">
      {children}
    </p>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-lg font-body text-body-md text-light-on-surface flex flex-col gap-xs my-sm">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-lg font-body text-body-md text-light-on-surface flex flex-col gap-xs my-sm">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="leading-relaxed break-words">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-light-outline-strong pl-md py-xs my-sm text-light-on-surface-muted italic">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="border-light-outline my-md" />,
  a: ({ href, children }) => {
    const safeHref = typeof href === "string" ? sanitizeMarkdownUrl(href) : "";
    if (!safeHref) {
      return <span className="text-light-on-surface-muted">{children}</span>;
    }
    const isExternal = safeHref.startsWith("http://") || safeHref.startsWith("https://");
    return (
      <a
        href={safeHref}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noopener noreferrer" : undefined}
        className="text-light-primary underline hover:text-indigo-hover break-words"
      >
        {children}
      </a>
    );
  },
  img: ({ src, alt }) => {
    const rawSrc = typeof src === "string" ? sanitizeMarkdownUrl(src) : "";
    if (!rawSrc || (!rawSrc.startsWith("https://") && !rawSrc.startsWith("http://"))) {
      return null;
    }
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={rawSrc}
        alt={alt ?? ""}
        loading="lazy"
        className="inline-block max-w-full h-auto align-middle mr-1 my-0.5 rounded-xs"
      />
    );
  },
  pre: ({ children }) => <CodeBlockPre>{children}</CodeBlockPre>,
  code: ({ className, children }) => {
    const isBlock = Boolean(className?.startsWith("language-"));
    if (isBlock) {
      return <code className="font-code text-code-sm">{children}</code>;
    }
    return (
      <code className="font-code text-code-sm bg-light-surface-subtle text-light-on-surface px-xs py-0.5 rounded-xs break-words">
        {children}
      </code>
    );
  },
  table: ({ children }) => (
    <div className="w-full overflow-x-auto my-sm">
      <table className="w-full border border-light-outline text-left font-body text-body-md border-collapse">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-light-background border-b border-light-outline">{children}</thead>
  ),
  tbody: ({ children }) => <tbody className="divide-y divide-light-outline">{children}</tbody>,
  tr: ({ children }) => <tr>{children}</tr>,
  th: ({ children }) => (
    <th className="px-md py-sm font-label text-label-sm text-light-on-surface">{children}</th>
  ),
  td: ({ children }) => (
    <td className="px-md py-sm font-code text-code-sm text-light-on-surface break-words">
      {children}
    </td>
  ),
};

export function ReadmePreview({ markdown }: ReadmePreviewProps) {
  if (markdown.trim().length === 0) {
    return (
      <div className="p-xl text-center">
        <p className="font-body text-body-md text-light-on-surface-muted">
          Start typing Markdown on the left or click Regenerate to render a live GitHub preview.
        </p>
      </div>
    );
  }

  return (
    <article
      aria-label="Rendered GitHub README Preview"
      className="p-lg sm:p-2xl flex flex-col gap-xs min-w-0"
    >
      <Markdown
        remarkPlugins={[remarkGfm]}
        urlTransform={sanitizeMarkdownUrl}
        components={MARKDOWN_COMPONENTS}
      >
        {markdown}
      </Markdown>
    </article>
  );
}

