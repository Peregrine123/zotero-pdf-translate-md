import assert from "node:assert/strict";
import test from "node:test";
import { copyTranslationSource } from "../src/utils/copySource";

test("copy uses the full current editor source as plain text without reformatting", () => {
  const source =
    "\n  **已编辑译文**\n\n" +
    String.raw`\[
\begin{aligned}
  x &= \frac{1}{2} \\
  y &= \sum_{i=0}^n i
\end{aligned}
\]` +
    "\n\n![图](https://example.invalid/fig.png)\n" +
    "长文本𝑝²".repeat(2000) +
    "\n";
  const flavors: [string, string][] = [];
  let copies = 0;
  class Clipboard {
    addText(text: string, flavor: string) {
      flavors.push([text, flavor]);
      return this;
    }
    copy() {
      copies++;
    }
  }
  const editor = { value: source, textContent: "rendered preview" };
  assert.equal(copyTranslationSource(editor, Clipboard), true);
  assert.deepEqual(flavors, [[source, "text/plain"]]);
  assert.equal(copies, 1);
  assert.equal(copyTranslationSource(null, Clipboard), false);
  assert.equal(copyTranslationSource({ value: " \n" }, Clipboard), false);
  assert.equal(copies, 1);
});
