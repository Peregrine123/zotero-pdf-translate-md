import assert from "node:assert/strict";
import test from "node:test";
import { updateMarkdownPreview } from "../src/utils/markdownPreviewStyle";

function preview(nativeFont: number) {
  let html = "";
  let writes = 0;
  const styles = new Map<string, string>();
  const classes = new Set<string>();
  const element = {
    ownerDocument: {
      defaultView: {
        getComputedStyle: () => ({
          fontSize: `${nativeFont}px`,
          lineHeight: `${nativeFont}px`,
          color: "rgb(0,0,0)",
        }),
      },
    },
    style: {
      setProperty: (name: string, value: string) => styles.set(name, value),
      removeProperty: (name: string) => styles.delete(name),
    },
    classList: {
      add: (name: string) => classes.add(name),
      remove: (...names: string[]) =>
        names.forEach((name) => classes.delete(name)),
    },
    get innerHTML() {
      return html;
    },
    set innerHTML(value: string) {
      html = value;
      writes++;
    },
  };
  return {
    element: element as unknown as HTMLElement,
    styles,
    classes,
    writes: () => writes,
  };
}

test("popup and side pane share preview output without dropping the tail", () => {
  const globals = globalThis as unknown as Record<string, unknown>;
  const oldZotero = globals.Zotero;
  globals.Zotero = {
    Prefs: {
      get: (key: string) =>
        key.endsWith(".fontSize")
          ? 15
          : key.endsWith(".lineHeight")
            ? 1.6
            : "paper",
    },
  };
  try {
    const popup = preview(12);
    const side = preview(18);
    const text = `**Start**\n\n${"long".repeat(5000)}\n\n$$x^2$$\n\nLastCharacter Ω`;
    const source = {} as Element;
    updateMarkdownPreview(source, popup.element, text);
    updateMarkdownPreview(source, side.element, text);
    assert.equal(popup.element.innerHTML, side.element.innerHTML);
    assert.match(popup.element.innerHTML, /<strong>Start<\/strong>/);
    assert.match(popup.element.innerHTML, /md-math/);
    assert.match(popup.element.innerHTML, /LastCharacter Ω/);
    assert.equal(popup.element.style.fontSize, "15px");
    assert.equal(side.element.style.fontSize, "15px");
    assert.equal(popup.styles.get("--md-source-line-height"), "24px");
    assert.equal(side.styles.get("--md-source-line-height"), "24px");
    assert(popup.classes.has("md-style-paper"));
    updateMarkdownPreview(source, popup.element, text);
    assert.equal(
      popup.writes(),
      1,
      "unchanged output should not reset the preview",
    );
  } finally {
    if (oldZotero === undefined) delete globals.Zotero;
    else globals.Zotero = oldZotero;
  }
});
