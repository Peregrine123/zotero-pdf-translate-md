import assert from "node:assert/strict";
import test from "node:test";

import { renderMarkdownWithMath } from "../src/utils/markdownRenderer";

function mathNodeCount(html: string): number {
  return html.match(/class="md-math /g)?.length ?? 0;
}

function assertRendersMath(markdown: string, expectedCount = 1): void {
  const html = renderMarkdownWithMath(markdown);
  assert.equal(mathNodeCount(html), expectedCount);
}

function assertDoesNotRenderMath(markdown: string): void {
  const html = renderMarkdownWithMath(markdown);
  assert.equal(mathNodeCount(html), 0);
}

test("renderMarkdownWithMath: renders basic markdown", () => {
  const html = renderMarkdownWithMath("# Title\n\nHello");
  assert.match(html, /<h1[^>]*>Title<\/h1>/);
  assert.match(html, /<p[^>]*>Hello<\/p>/);
});

test("renderMarkdownWithMath: renders inline math ($...$) via MathJax", () => {
  const html = renderMarkdownWithMath("Inline $a^2+b^2=c^2$ test");
  assert.ok(html.includes("md-math"), "expected MathJax markup in output");
  assert.ok(!html.includes("$a^2"), "expected raw $...$ to be consumed");
});

test("renderMarkdownWithMath: renders short inline math ($k$)", () => {
  const html = renderMarkdownWithMath("Short $k$ ok");
  assert.ok(html.includes("md-math"), "expected MathJax markup in output");
});

test("renderMarkdownWithMath: renders inline dollar math with math signals", () => {
  assertRendersMath("Inline $a^2+b^2=c^2$ test");
  assertRendersMath("Inline $\\frac{1}{2}$ test");
  assertRendersMath("Inline $x_i$ test");
});

test("renderMarkdownWithMath: renders short variable inline math", () => {
  assertRendersMath("Short $k$ ok");
});

test("renderMarkdownWithMath: rejects spaced inline dollar math", () => {
  assertDoesNotRenderMath("Inline $ a^2 $ should stay raw");
});

test("renderMarkdownWithMath: rejects multiline inline dollar math", () => {
  assertDoesNotRenderMath("Inline $a\nb$ should stay raw");
});

test("renderMarkdownWithMath: rejects natural language inside dollar delimiters", () => {
  assertDoesNotRenderMath("This is $important$ text");
});

test("renderMarkdownWithMath: rejects numeric-only dollar content", () => {
  assertDoesNotRenderMath("The price is $5$ today");
});

test("renderMarkdownWithMath: keeps escaped dollars as text", () => {
  assertDoesNotRenderMath("Escaped \\$a^2$ should stay text");
});

test("renderMarkdownWithMath: renders adjacent inline math blocks", () => {
  const html = renderMarkdownWithMath("$a$$b$");
  const count = html.match(/md-math/g)?.length ?? 0;
  assert.equal(count, 2);
});

test("renderMarkdownWithMath: renders block math ($$...$$) via MathJax", () => {
  const html = renderMarkdownWithMath(
    "$$\n\\int_0^1 x^2\\,dx = \\\\frac{1}{3}\n$$",
  );
  assert.ok(
    html.includes('class="md-math md-math-display"'),
    "expected MathJax display markup in output",
  );
});

test("renderMarkdownWithMath: renders whole-line single-line display math", () => {
  assertRendersMath("$$ a^2+b^2=c^2 $$");
});

test("renderMarkdownWithMath: rejects display math with trailing prose", () => {
  assertDoesNotRenderMath("$$ a^2 $$ trailing");
});

test("renderMarkdownWithMath: rejects empty display math", () => {
  assertDoesNotRenderMath("$$$$");
  assertDoesNotRenderMath("$$\n$$");
});

test("renderMarkdownWithMath: rejects multiline display math with trailing prose", () => {
  assertDoesNotRenderMath("$$\na^2\n$$ trailing");
});

test("renderMarkdownWithMath: rejects inline text around display math delimiters", () => {
  assertDoesNotRenderMath("before $$ a^2 $$ after");
});

test("renderMarkdownWithMath: renders explicit TeX delimiters without relaxing dollar heuristics", () => {
  assertRendersMath(String.raw`中文行内 \( \frac{1}{2} \) 后续`);
  assertRendersMath(String.raw`\[ a^2 \]`);
  assertRendersMath(String.raw`\[
\begin{aligned}a &= 1 \\ b &= 2\end{aligned}
\]`);
  assertRendersMath("$$\na^2+b^2 $$");
  assertDoesNotRenderMath(String.raw`Inline \\(a^2\\) is escaped`);
  assertDoesNotRenderMath(String.raw`\\[a^2\\] is escaped`);
  assertDoesNotRenderMath("Code `" + String.raw`\(a^2\)` + "` stays code");
  assertDoesNotRenderMath(String.raw`\[a^2\] trailing prose`);
});

test("renderMarkdownWithMath: does not render math inside code spans or blocks", () => {
  assertDoesNotRenderMath("Code `$a^2$` should stay code");
  assertDoesNotRenderMath("```tex\n$a^2$\n```");
  assertDoesNotRenderMath("    $$\n    a^2\n    $$");
});

test("renderMarkdownWithMath: blocks javascript: links", () => {
  const html = renderMarkdownWithMath("[x](javascript:alert(1))");
  assert.ok(
    !html.toLowerCase().includes("javascript:"),
    "unsafe protocol leaked",
  );
});

test("renderMarkdownWithMath: blocks relative links (chrome base safety)", () => {
  const html = renderMarkdownWithMath("[x](foo/bar)");
  assert.ok(
    !html.includes('href="foo/bar"'),
    "relative href should not be emitted",
  );
});

test("renderMarkdownWithMath: escapes raw HTML input", () => {
  const html = renderMarkdownWithMath('<img src=x onerror="alert(1)">');
  assert.ok(html.includes("&lt;img"), "expected HTML to be escaped");
  assert.ok(!html.includes("<img"), "raw HTML should not render");
});

test("renderMarkdownWithMath: strips unsafe MathJax href output", () => {
  const html = renderMarkdownWithMath(
    "Formula $\\href{javascript:alert(document.cookie)}{click}$",
  );
  assert.ok(!/<a\b/i.test(html), "MathJax must not emit clickable anchors");
  assert.ok(
    !/\b(?:href|xlink:href)=["']?javascript:/i.test(html),
    "unsafe MathJax href leaked",
  );
});

test("renderMarkdownWithMath: strips unsafe MathJax data href output", () => {
  const html = renderMarkdownWithMath(
    "Formula $\\href{data:text/html,<script>alert(1)</script>}{click}$",
  );
  assert.ok(!/<a\b/i.test(html), "MathJax must not emit clickable anchors");
  assert.ok(
    !/\b(?:href|xlink:href)=["']?data:/i.test(html),
    "unsafe MathJax data href leaked",
  );
});

test("renderMarkdownWithMath: does not load remote image assets by default", () => {
  const html = renderMarkdownWithMath("![alt](https://example.com/a.png)");
  assert.ok(!html.includes("<img"), "image tag should be stripped");
  assert.ok(html.includes("alt"), "alt text should be preserved");
});

test("renderMarkdownWithMath: renders marked function notation and variables in academic prose", () => {
  assertRendersMath(
    "其中 $u(p)$ 是按评估协议衡量的效用。在研究步骤 $t$，智能体使用研究状态。",
    2,
  );
  assertRendersMath("$f(x,y)$ 和 $R(1)$", 2);
  assertRendersMath(
    String.raw`其中 \(u(p)\) 表示效用，在研究步骤 \(t\) 使用研究状态。`,
    2,
  );
  assertDoesNotRenderMath("其中 u(p) 表示效用，在研究步骤 t 使用研究状态。");
  assertDoesNotRenderMath(
    "普通代码 `$u(p)$`，以及 $important(abc)$ 和 $f(notes)$",
  );
});

test("Markdown preview renders embedded PNG but leaves remote and unsafe image URLs unloaded", () => {
  const base64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
  const inline = renderMarkdownWithMath(
    `![local raster](data:image/png;base64,${base64})`,
  );
  assert.match(inline, /<img class="md-inline-image" alt="local raster"/);
  const external = renderMarkdownWithMath(
    "![figure](https://example.invalid/fig.png)",
  );
  assert.match(
    external,
    /class="md-image-alt" href="https:\/\/example\.invalid\/fig\.png"/,
  );
  assert.doesNotMatch(external, /<img/);
  for (const image of [
    "![](file:///image.png)",
    "![](relative.png)",
    `![spoof](data:image/svg+xml;base64,${base64})`,
    `![spoof](data:image/jpeg;base64,${base64})`,
  ]) {
    const html = renderMarkdownWithMath(image);
    assert.doesNotMatch(html, /<img|href=/);
    assert.match(html, /md-image-alt/);
  }
});

test("line breaks and rules are XML-safe for the Zotero sidebar", () => {
  const html = renderMarkdownWithMath("line one\nline two\n\n---\n\ntail");
  assert.match(html, /<br \/>/);
  assert.match(html, /<hr \/>/);
});
