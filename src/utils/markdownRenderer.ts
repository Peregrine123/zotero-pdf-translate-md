import MarkdownIt from "markdown-it";
import { renderLatexWithMathJax } from "./mathjaxRenderer";

const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);
const PROTOCOL_RE = /^[a-z][a-z0-9+.-]*:/i;
const TEX_COMMAND_RE = /\\[a-zA-Z]+/;
const MATH_OPERATOR_RE = /[\\^_=+\-*/<>|{}]/;
const SHORT_VARIABLE_RE =
  /^[A-Za-z\u0370-\u03ff](?:[_^](?:[A-Za-z0-9\u0370-\u03ff]+|\{[^{}\n]+\}))*$/;
// Recognize explicitly delimited function notation such as $u(p)$, without
// interpreting ordinary prose or code as math.
const SHORT_FUNCTION_RE =
  /^[A-Za-z\u0370-\u03ff]\(\s*(?:[A-Za-z\u0370-\u03ff]|\d+(?:\.\d+)?)(?:\s*,\s*(?:[A-Za-z\u0370-\u03ff]|\d+(?:\.\d+)?))*\s*\)$/;
const NUMERIC_ONLY_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return ch;
    }
  });
}

function isSafeLink(href: string): boolean {
  const trimmed = (href ?? "").trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("#")) return true;

  const m = PROTOCOL_RE.exec(trimmed);
  if (!m) return false; // Disallow relative URLs (can resolve to chrome://... base).

  const scheme = m[0].toLowerCase();
  return SAFE_PROTOCOLS.has(scheme);
}

// Only self-contained raster images can load automatically in privileged reader
// previews. Accept neither SVG nor local/chrome/file URLs nor tracking pixels.
const MAX_RASTER_BASE64_LENGTH = Math.ceil((2 * 1024 * 1024) / 3) * 4;
function isEmbeddedRaster(src: string): boolean {
  const match =
    /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(
      src,
    );
  const data = match?.[2];
  if (
    !match ||
    !data ||
    data.length > MAX_RASTER_BASE64_LENGTH ||
    data.length < 16 ||
    data.length % 4 !== 0
  )
    return false;
  let header: string;
  try {
    header = atob(data.slice(0, 16));
  } catch {
    return false;
  }
  switch (match[1].toLowerCase()) {
    case "png":
      return header.startsWith("\x89PNG\r\n\x1a\n");
    case "jpeg":
      return header.startsWith("\xff\xd8\xff");
    case "gif":
      return header.startsWith("GIF87a") || header.startsWith("GIF89a");
    case "webp":
      return header.startsWith("RIFF") && header.slice(8, 12) === "WEBP";
    default:
      return false;
  }
}

function isInlineMathContent(content: string): boolean {
  const trimmed = content.trim();
  if (!trimmed) return false;
  if (trimmed !== content) return false;
  if (trimmed.includes("\n")) return false;
  if (NUMERIC_ONLY_RE.test(trimmed)) return false;
  if (TEX_COMMAND_RE.test(trimmed)) return true;
  if (MATH_OPERATOR_RE.test(trimmed)) return true;
  return SHORT_VARIABLE_RE.test(trimmed) || SHORT_FUNCTION_RE.test(trimmed);
}

function isEscapedAt(src: string, pos: number): boolean {
  let cursor = pos - 1;
  while (cursor >= 0 && src[cursor] === "\\") cursor--;
  return (pos - cursor - 1) % 2 === 1;
}

function mathInlineRule(state: any, silent: boolean): boolean {
  const src: string = state.src;
  const start: number = state.pos;
  const paren = src.startsWith("\\(", start);
  const open = paren ? "\\(" : "$";
  const close = paren ? "\\)" : "$";
  if (!src.startsWith(open, start) || isEscapedAt(src, start)) return false;
  if (!paren && src[start + 1] === "$") return false;

  let matchPos = start + open.length;
  while ((matchPos = src.indexOf(close, matchPos)) !== -1) {
    if (matchPos + close.length > state.posMax) return false;
    if (isEscapedAt(src, matchPos)) {
      matchPos += close.length;
      continue;
    }
    if (!paren && src[matchPos + 1] === "$") {
      matchPos++;
      continue;
    }
    const content = src.slice(start + open.length, matchPos);
    if (
      paren
        ? !content.trim() || /[\r\n]/.test(content)
        : !isInlineMathContent(content)
    ) {
      return false;
    }

    if (!silent) {
      const token = state.push("math_inline", "math", 0);
      token.content = content.trim();
      token.markup = open;
    }
    state.pos = matchPos + close.length;
    return true;
  }
  return false;
}

function mathBlockRule(
  state: any,
  startLine: number,
  endLine: number,
  silent: boolean,
): boolean {
  const startPos = state.bMarks[startLine] + state.tShift[startLine];
  if (state.sCount[startLine] - state.blkIndent >= 4) return false;
  const open = state.src.slice(startPos, startPos + 2);
  if (open !== "$$" && open !== "\\[") return false;
  const close = open === "$$" ? "$$" : "\\]";
  const parts: string[] = [];
  for (let line = startLine; line < endLine; line++) {
    if (
      line > startLine &&
      state.sCount[line] < state.blkIndent &&
      !state.isEmpty(line)
    )
      return false;
    const offset =
      state.bMarks[line] +
      state.tShift[line] +
      (line === startLine ? open.length : 0);
    const text = state.src.slice(offset, state.eMarks[line]);
    const tail = text.trimEnd();
    const closingPos = tail.length - close.length;
    if (tail.endsWith(close) && !isEscapedAt(tail, closingPos)) {
      parts.push(tail.slice(0, closingPos));
      const content = parts.join("\n").trim();
      if (!content) return false;
      if (silent) return true;
      state.line = line + 1;
      const token = state.push("math_block", "math", 0);
      token.block = true;
      token.content = content;
      token.markup = open;
      token.map = [startLine, state.line];
      return true;
    }
    if (line > startLine && text.trimStart().startsWith(open)) return false;
    // Closing delimiter followed by prose is not a display block.
    // Stop looking instead of swallowing following paragraphs into the equation.
    if (text.includes(close)) return false;
    parts.push(text);
  }
  return false;
}

let md: MarkdownIt | null = null;

function getMarkdownIt(): MarkdownIt {
  if (md) return md;

  md = new MarkdownIt({
    html: false,
    breaks: true,
    // The sidebar lives in a XUL/XML document; void tags must be self-closing.
    xhtmlOut: true,
    linkify: false,
  });

  // Force Markdown-it to parse links, then sanitize them at render-time.
  // (Markdown-it's default validateLink rejects some protocols and leaves raw
  // markdown in the output, which is safe but harms readability.)
  md.validateLink = () => true;

  // Strip/neutralize unsafe links; also apply safe defaults for external navigation.
  const defaultLinkOpen = md.renderer.rules.link_open;
  md.renderer.rules.link_open = (
    tokens: any[],
    idx: number,
    options: any,
    env: any,
    self: any,
  ) => {
    const token = tokens[idx];
    const href = token.attrGet("href") ?? "";

    if (!isSafeLink(href)) {
      token.attrSet("href", "#");
    }
    token.attrSet("rel", "noopener noreferrer nofollow");
    token.attrSet("target", "_blank");

    return defaultLinkOpen
      ? defaultLinkOpen(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options);
  };

  // Keep image positions visible without making background network requests.
  md.renderer.rules.image = (tokens: any[], idx: number) => {
    const token = tokens[idx];
    const alt = escapeHtml(token?.content ?? "");
    const src = String(token?.attrGet("src") ?? "");
    if (isEmbeddedRaster(src)) {
      return `<img class="md-inline-image" alt="${alt}" src="${escapeHtml(src)}" decoding="async" />`;
    }
    const placeholder = alt ? `▧ ${alt}` : "▧";
    if (/^https:\/\//i.test(src)) {
      return `<a class="md-image-alt" href="${escapeHtml(src)}" target="_blank" rel="noopener noreferrer nofollow">${placeholder}</a>`;
    }
    return `<span class="md-image-alt">${placeholder}</span>`;
  };

  // TeX math ($...$/$$...$$) support via MathJax.
  md.inline.ruler.before("escape", "math_inline", mathInlineRule);
  md.block.ruler.after("blockquote", "math_block", mathBlockRule, {
    alt: ["paragraph", "reference", "blockquote", "list"],
  });
  md.renderer.rules.math_inline = (tokens: any[], idx: number) => {
    const latex = tokens[idx]?.content ?? "";
    try {
      return renderLatexWithMathJax(latex, {
        displayMode: false,
      });
    } catch {
      return escapeHtml(
        tokens[idx]?.markup === "\\(" ? `\\(${latex}\\)` : `$${latex}$`,
      );
    }
  };
  md.renderer.rules.math_block = (tokens: any[], idx: number) => {
    const latex = tokens[idx]?.content ?? "";
    try {
      return `${renderLatexWithMathJax(latex, {
        displayMode: true,
      })}\n`;
    } catch {
      const bracket = tokens[idx]?.markup === "\\[";
      const opening = bracket ? "\\[" : "$$";
      const closing = bracket ? "\\]" : "$$";
      return `<pre class="math-fallback"><code>${escapeHtml(`${opening}\n${latex}\n${closing}`)}</code></pre>\n`;
    }
  };

  return md;
}

export function renderMarkdownWithMath(text: string): string {
  if (!text) return "";

  try {
    return getMarkdownIt().render(text);
  } catch {
    // Worst-case fallback: render as plain text with preserved line breaks.
    return escapeHtml(text).replace(/\n/g, "<br />");
  }
}
