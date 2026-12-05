import { renderMarkdownWithMath } from "./markdownRenderer";
import { getPref } from "./prefs";

export type MarkdownStyle = "paper" | "ui" | "compact";

const MARKDOWN_STYLE_CLASSES = [
  "md-style-paper",
  "md-style-ui",
  "md-style-compact",
] as const;

export function getMarkdownStyle(): MarkdownStyle {
  const raw = String(getPref("mathRenderingStyle") ?? "");
  if (raw === "ui" || raw === "compact") return raw;
  return "paper";
}

export function applyMarkdownStyle(target: Element): MarkdownStyle {
  const style = getMarkdownStyle();
  target.classList.remove(...MARKDOWN_STYLE_CLASSES);
  target.classList.add(`md-style-${style}`);
  return style;
}

export function syncMarkdownPreviewTypography(
  source: Element | null | undefined,
  target: HTMLElement,
): void {
  const win = target.ownerDocument.defaultView;
  if (!source || !win) return;
  const computed = win.getComputedStyle(source);
  if (!computed) return;
  // The popup's preference-driven font metrics are the reference for both
  // previews; native HTML textarea and XUL textbox defaults can differ.
  const fontSize = Number(getPref("fontSize"));
  const ratio = Number(getPref("lineHeight"));
  const validFontSize = Number.isFinite(fontSize) && fontSize > 0;
  target.style.fontSize = validFontSize ? `${fontSize}px` : computed.fontSize;
  const lineHeight =
    validFontSize && Number.isFinite(ratio) && ratio > 0
      ? `${fontSize * ratio}px`
      : computed.lineHeight;
  if (lineHeight && lineHeight !== "normal") {
    target.style.setProperty("--md-source-line-height", lineHeight);
  } else {
    target.style.removeProperty("--md-source-line-height");
  }
  target.style.color = computed.color;
}

const renderedValues = new WeakMap<HTMLElement, string>();

/** Keep the popup and side pane on the exact same Markdown preview path. */
export function updateMarkdownPreview(
  source: Element,
  target: HTMLElement,
  text: string,
): void {
  applyMarkdownStyle(target);
  syncMarkdownPreviewTypography(source, target);
  if (renderedValues.get(target) === text) return;
  target.innerHTML = renderMarkdownWithMath(text);
  renderedValues.set(target, text);
}
