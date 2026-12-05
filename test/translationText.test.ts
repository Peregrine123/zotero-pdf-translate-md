import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeTranslationWhitespace,
  prepareTranslationSource,
} from "../src/utils/translationText";
import { renderMarkdownWithMath } from "../src/utils/markdownRenderer";

test("PDF text preparation keeps non-BMP letters, superscript, subscript and line breaks", () => {
  assert.equal(
    prepareTranslationSource("𝑝² + x₁\r\nnext\tline\u0000Ω"),
    "𝑝² + x₁\nnext\tline Ω",
  );
});

test("compacting blank lines cannot flatten block formulas, figures or trailing prose in rich preview", () => {
  const text = String.raw`start


\[
\begin{aligned}
  x_1 &= 2 \\
  x_2 &= 3
\end{aligned}
\]

![figure](https://example.invalid/figure.png)

end Ω`;
  const normalized = normalizeTranslationWhitespace(text, true);
  assert.ok(normalized.includes(String.raw`2 \\` + "\n"));
  const html = renderMarkdownWithMath(normalized);
  assert.match(html, /<div class="md-math md-math-display"/);
  assert.match(html, /class="md-image-alt"/);
  assert.match(html, /end Ω/);
  assert.equal(normalizeTranslationWhitespace("a\r\n\r\nb", false), "a b");
});
