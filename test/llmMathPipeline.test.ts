import assert from "node:assert/strict";
import test from "node:test";
import {
  createGptStreamCollector,
  parseGptNonStreamResult,
} from "../src/modules/services/gptStreamParser";
import { renderMarkdownWithMath } from "../src/utils/markdownRenderer";

const translation = String.raw`其中 \(u(p)\) 是根据任务评估协议测得的效用。研究步骤为 \(t\)。

\[
\begin{aligned}
  J(\theta) &= \frac{1}{N} \sum_{i=1}^{N} \mathbb{E}_{x\sim p_i}
     \left[ \log\frac{q_\theta(x)}{p_i(x)} \right] \\
  \nabla_\theta J(\theta) &= \frac{1}{N} \sum_{i=1}^{N}
     \mathbb{E}_{x\sim p_i}\left[\nabla_\theta \log q_\theta(x)\right].
\end{aligned}
\]

这是普通文本，不参与公式渲染。`;

function assertTranslationRenders(output: string) {
  assert.equal(
    output,
    translation,
    "Transport must preserve every TeX backslash and newline",
  );
  const html = renderMarkdownWithMath(output);
  assert.equal(html.match(/class="md-math /g)?.length, 3);
  assert.equal(html.match(/<div class="md-math md-math-display"/g)?.length, 1);
  assert.match(html, /data-mml-node="mtable"/);
  assert.match(html, /data-mml-node="mfrac"/);
  assert.doesNotMatch(html, /data-mml-node="merror"|math-fallback/);
  assert.match(html, /这是普通文本，不参与公式渲染。/);
}

test("GPT JSON: escaped LaTeX decodes once and renders a multiline aligned display", () => {
  assertTranslationRenders(
    parseGptNonStreamResult(
      JSON.stringify({
        choices: [{ message: { content: translation } }],
      }),
      false,
    ),
  );
});

test("GPT SSE: split tokens and SSE chunks retain delimiters and row separators", () => {
  const pieces = translation.split(/(?=\\)/);
  const wire = pieces
    .map(
      (delta) =>
        "data: " +
        JSON.stringify({ type: "response.output_text.delta", delta }),
    )
    .concat('data: {"type":"response.completed"}')
    .join("\r\n");
  const collector = createGptStreamCollector(true);
  const midpoint = Math.floor(wire.length / 2);
  collector.consume(wire.slice(0, midpoint));
  collector.consume(wire.slice(0, midpoint + 23));
  assertTranslationRenders(collector.finish(wire));
});

test("Invalid TeX remains safely escaped and retains line breaks", () => {
  const html = renderMarkdownWithMath(String.raw`\[
\notanactualtexcommand{x < y}
\]`);
  assert.doesNotMatch(html, /class="md-math /);
  assert.match(html, /<pre class="math-fallback"><code>/);
  assert.ok(html.includes(String.raw`\notanactualtexcommand{x &lt; y}`));
});
