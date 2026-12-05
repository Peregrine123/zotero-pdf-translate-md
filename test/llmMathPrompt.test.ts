import assert from "node:assert/strict";
import test from "node:test";
import { formatTranslationPrompt } from "../src/utils/llmPrompt";

test("existing custom prompt receives PDF math instructions without modifying the source text", () => {
  const existing =
    "Custom instructions: translate from ${langFrom} to ${langTo}.\n${sourceText}";
  const source =
    "where u(p) is the utility measured under the task’s evaluation protocol.  Scientific agent swarm. A scientific agent is a research policy for hypothesis proposal, program development, or evidence analysis. At research step t, the acting agent uses a research state. Literal $$, $&, and ${langTo}.";
  const original = Object.getOwnPropertyDescriptor(globalThis, "Zotero");
  Object.defineProperty(globalThis, "Zotero", {
    configurable: true,
    value: {
      Prefs: {
        get: (key: string) => (key.endsWith(".prompt") ? existing : false),
      },
    },
  });
  try {
    const prompt = formatTranslationPrompt(
      "customGPT1.prompt",
      "English",
      "Chinese",
      source,
    );
    assert.ok(prompt.includes(String.raw`\(u(p)\)`));
    assert.ok(prompt.includes(String.raw`\(t\)`));
    assert.ok(prompt.includes(String.raw`\begin{aligned}`));
    assert.ok(prompt.includes("The source is plain text"));
    assert.ok(
      prompt.endsWith(
        "Custom instructions: translate from English to Chinese.\n" + source,
      ),
    );
  } finally {
    if (original) Object.defineProperty(globalThis, "Zotero", original);
    else Reflect.deleteProperty(globalThis, "Zotero");
  }
});
