/**
 * Server-side sanitization utilities for user-submitted & admin blog articles.
 * Removes executable markup, dangerous event handlers, and unsafe URI schemes to prevent XSS.
 */

const SAFE_URL_PATTERN = /^(https?:\/\/|\/)/i;

export function sanitizeHttpUrl(raw?: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!SAFE_URL_PATTERN.test(trimmed)) return null;
  if (/[\x00-\x1F\x7F<>"'`]/.test(trimmed)) return null;
  return trimmed.slice(0, 2000);
}

export function sanitizePlainText(raw?: unknown, maxLen = 5000): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function sanitizeArticleHtml(rawHtml?: unknown): string {
  if (typeof rawHtml !== "string") return "";
  let clean = rawHtml.trim();
  if (!clean) return "";

  // Strip dangerous block tags completely with their inner content
  clean = clean
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[\s\S]*?>/gi, "")
    .replace(/<form[\s\S]*?<\/form>/gi, "")
    .replace(/<svg[\s\S]*?<\/svg>/gi, "")
    .replace(/<(meta|link|base|input|button|textarea|select|option)[^>]*>/gi, "");

  // Remove inline event handlers (onload=, onclick=, onerror=, etc.) and javascript:/data: URIs
  clean = clean
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s(href|src|action|formaction|xlink:href)\s*=\s*(["'])\s*(?:javascript:|vbscript:|data:(?!image\/(?:png|jpe?g|webp|gif|avif);base64,))[^"']*\2/gi, "")
    .replace(/\s(href|src)\s*=\s*(?:javascript:|vbscript:)[^\s>]+/gi, "");

  // Enforce safe rel attributes on external links
  clean = clean.replace(/<a\b([^>]*)>/gi, (_m, attrs: string) => {
    let nextAttrs = attrs;
    if (!/\brel\s*=/i.test(nextAttrs)) {
      nextAttrs += ' rel="noopener noreferrer nofollow"';
    }
    return `<a${nextAttrs}>`;
  });

  return clean.slice(0, 200_000);
}

/**
 * Convert serialized Lexical editor JSON into clean HTML when no raw content_html was passed,
 * or extract plain text word count for reading time estimation.
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderLexicalNode(node: any): string {
  if (!node || typeof node !== "object") return "";
  if (node.type === "text") {
    let txt = escapeHtml(String(node.text || ""));
    const fmt = Number(node.format || 0);
    if (fmt & 1) txt = `<strong>${txt}</strong>`;
    if (fmt & 2) txt = `<em>${txt}</em>`;
    if (fmt & 4) txt = `<s>${txt}</s>`;
    if (fmt & 8) txt = `<u>${txt}</u>`;
    if (fmt & 16) txt = `<code>${txt}</code>`;
    return txt;
  }
  if (node.type === "linebreak") return "<br />";

  const childrenHtml = Array.isArray(node.children)
    ? node.children.map(renderLexicalNode).join("")
    : "";

  switch (node.type) {
    case "root":
      return childrenHtml;
    case "paragraph":
      return `<p>${childrenHtml || "<br />"}</p>`;
    case "heading": {
      const tag = /^h[1-6]$/i.test(String(node.tag || "")) ? String(node.tag).toLowerCase() : "h2";
      return `<${tag}>${childrenHtml}</${tag}>`;
    }
    case "quote":
      return `<blockquote>${childrenHtml}</blockquote>`;
    case "list": {
      const tag = node.listType === "number" ? "ol" : "ul";
      return `<${tag}>${childrenHtml}</${tag}>`;
    }
    case "listitem":
      return `<li>${childrenHtml}</li>`;
    case "link":
    case "autolink": {
      const safeHref = sanitizeHttpUrl(node.url);
      if (!safeHref) return childrenHtml;
      return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer nofollow">${childrenHtml}</a>`;
    }
    case "image": {
      const safeSrc = sanitizeHttpUrl(node.src);
      if (!safeSrc) return "";
      const alt = escapeHtml(String(node.altText || "Article image"));
      return `<p><img src="${escapeHtml(safeSrc)}" alt="${alt}" /></p>`;
    }
    case "code":
      return `<pre><code>${childrenHtml}</code></pre>`;
    case "horizontalrule":
      return "<hr />";
    default:
      return childrenHtml;
  }
}

export function lexicalStateToSafeHtml(state: unknown): string {
  if (!state || typeof state !== "object") return "";
  const root = (state as any).root;
  if (!root) return "";
  return sanitizeArticleHtml(renderLexicalNode(root));
}

export function estimateReadTimeMinutes(htmlOrText: string): number {
  const words = htmlOrText
    .replace(/<[^>]*>/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}
