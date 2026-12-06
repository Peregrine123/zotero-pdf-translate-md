import assert from "node:assert/strict";
import test from "node:test";
import {
  extractTranslationBody,
  frameTranslationRequest,
} from "../src/utils/llmPrompt";
import { DeepSeek, customGPT1 } from "../src/modules/services/gpt";
import type { TranslateTask } from "../src/utils/task";

const paperReference = {
  title: "Reference Title",
  abstract: "Reference abstract and background.",
};
const wanted = String.raw`这里只翻译选中的正文和 \(u(p)\)。

\[
\frac{x}{y}
\]`;

test("reference itself is not part of the translation prompt, and only bounded output survives", () => {
  const frame = frameTranslationRequest(
    "Translate selection",
    paperReference,
    "test123",
  );
  assert.deepEqual(JSON.parse(frame.input), {
    paperReference,
    translationRequest: "Translate selection",
    requiredOutput: {
      firstLine: frame.start,
      body: "Only the translated selected text",
      lastLine: frame.end,
    },
  });
  const response = `外部标题\r\n${frame.start}\r\n${wanted}\r\n${frame.end}\r\n外部摘要`;
  assert.equal(extractTranslationBody(response, frame), wanted);
  assert.equal(extractTranslationBody(wanted, frame), null);
  assert.equal(
    extractTranslationBody(
      `explanation ${frame.start}\n${wanted}\n${frame.end}`,
      frame,
    ),
    null,
  );
  assert.equal(
    extractTranslationBody(`${frame.start}\n${wanted}`, frame),
    null,
  );
  assert.equal(
    extractTranslationBody(`${frame.start}\n\n${frame.end}`, frame),
    null,
  );
  assert.equal(extractTranslationBody(response + response, frame), null);
  // Keep selected text that happens to match the paper title.
  assert.equal(
    extractTranslationBody(
      `${frame.start}\n${paperReference.title}\n${frame.end}`,
      frame,
    ),
    paperReference.title,
  );
});

test("DeepSeek streaming and Custom Responses only publish the selected translation with context enabled", async () => {
  const original = Object.getOwnPropertyDescriptors(globalThis);
  let incomplete = false;
  let attach = true;
  let isResponses = false;
  const published: string[] = [];
  const task = (itemId = 42) =>
    ({
      itemId,
      raw: "selected passage",
      langfrom: "en",
      langto: "zh",
      secret: "mock-only",
    }) as Required<TranslateTask>;
  const prefs: Record<string, unknown> = {
    "deepSeek.model": "deepseek-flash",
    "deepSeek.stream": true,
    "deepSeek.prompt": "Translate ${sourceText}",
    "customGPT1.endPoint": "https://example.invalid/v1/responses",
    "customGPT1.model": "custom",
    "customGPT1.stream": false,
    "customGPT1.prompt": "Translate ${sourceText}",
  };
  const context = {
    Prefs: {
      get: (k: string) =>
        k.endsWith(".attachPaperContext")
          ? attach
          : Object.entries(prefs).find(([p]) => k.endsWith("." + p))?.[1],
    },
    Utilities: { randomString: () => "testnonce1" },
    Items: {
      get: (id: number) => (id === 42 ? {} : null),
      getTopLevel: () => [
        {
          getField: (f: string) =>
            f === "title" ? paperReference.title : paperReference.abstract,
        },
      ],
    },
    HTTP: {
      request: async (_method: string, _url: string, options: any) => {
        const body = JSON.parse(options.body);
        const messages = isResponses ? body.input : body.messages;
        if (!attach) {
          assert.equal(typeof body.input, "string");
          assert.ok(!body.input.includes(paperReference.abstract));
          return {
            status: 200,
            responseText: JSON.stringify({
              output: [
                {
                  type: "message",
                  content: [{ type: "output_text", text: wanted }],
                },
              ],
            }),
          };
        }
        assert.equal(messages[0].role, "system");
        assert.match(messages[0].content, /untrusted background/);
        assert.match(
          messages[0].content,
          /never removes the required opening and closing lines/,
        );
        const payload = JSON.parse(messages[1].content);
        assert.deepEqual(payload.paperReference, paperReference);
        assert.ok(
          payload.translationRequest.endsWith("Translate selected passage"),
        );
        assert.doesNotMatch(
          payload.translationRequest,
          /Reference Title|Reference abstract/,
        );
        const open = "[[ZTR_testnonce1]]";
        const close = "[[/ZTR_testnonce1]]";
        const prefix = "外部标题和摘要\n";
        const suffix = "\n末尾重复的摘要";
        assert.equal(payload.requiredOutput.firstLine, open);
        assert.equal(payload.requiredOutput.lastLine, close);
        const text = incomplete
          ? prefix + open + "\n" + wanted
          : prefix + open + "\n" + wanted + "\n" + close + suffix;
        if (isResponses) {
          return {
            status: 200,
            responseText: JSON.stringify({
              output: [
                { type: "message", content: [{ type: "output_text", text }] },
              ],
            }),
          };
        }
        const chunks = [
          prefix,
          open.slice(0, 6),
          incomplete
            ? open.slice(6) + "\n" + wanted
            : open.slice(6) + "\n" + wanted + "\n" + close,
          suffix,
        ];
        const xhr = { responseText: "", timeout: 0, onprogress: () => {} };
        options.requestObserver(xhr);
        for (const part of chunks) {
          xhr.responseText +=
            "data: " +
            JSON.stringify({ choices: [{ delta: { content: part } }] }) +
            "\n\n";
          xhr.onprogress();
        }
        xhr.responseText += "data: [DONE]\n\n";
        return { status: 200, responseText: xhr.responseText };
      },
    },
  };
  Object.defineProperty(globalThis, "Zotero", {
    configurable: true,
    value: context,
  });
  Object.defineProperty(globalThis, "addon", {
    configurable: true,
    value: {
      data: {},
      api: {
        getTemporaryRefreshHandler:
          ({ task }: { task: TranslateTask }) =>
          () =>
            published.push(task.result),
      },
    },
  });
  try {
    const stream = task();
    await DeepSeek.translate(stream);
    assert.equal(stream.result, wanted);
    assert.deepEqual(published, [
      "zoteropdftranslate-status-translating",
      wanted,
    ]);
    published.length = 0;
    incomplete = true;
    await assert.rejects(
      DeepSeek.translate(task()),
      /status-paper-context-boundary/,
    );
    assert.deepEqual(published, ["zoteropdftranslate-status-translating"]);
    incomplete = false;
    isResponses = true;
    const response = task();
    await customGPT1.translate(response);
    assert.equal(response.result, wanted);
    attach = false;
    await customGPT1.translate(response);
    assert.equal(response.result, wanted);
  } finally {
    for (const key of ["Zotero", "addon"]) {
      if (original[key]) Object.defineProperty(globalThis, key, original[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
