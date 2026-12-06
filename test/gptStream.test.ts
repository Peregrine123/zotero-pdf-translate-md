import assert from "node:assert/strict";
import test from "node:test";

import {
  createGptStreamCollector,
  extractStreamedResultFromRaw,
  parseGptNonStreamResult,
  parseStreamChunk,
} from "../src/modules/services/gptStreamParser";

test("extractStreamedResultFromRaw: stops at stream finish marker", () => {
  const raw = [
    'data: {"choices":[{"delta":{"content":"done"},"finish_reason":null}]}',
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}',
    'data: {"choices":[{"delta":{"content":"stale"},"finish_reason":null}]}',
  ].join("\n");

  assert.equal(extractStreamedResultFromRaw(raw, false), "done");
});

test("parseStreamChunk: keeps literal data marker inside JSON content", () => {
  const raw =
    'data: {"choices":[{"delta":{"content":"literal data: text"},"finish_reason":null}]}\n';

  assert.equal(parseStreamChunk(raw, false).content, "literal data: text");
});

test("parseStreamChunk: flushes a final line without full-response reparse", () => {
  const first = parseStreamChunk(
    'data: {"choices":[{"delta":{"content":"hel"},"finish_reason":null}]}\n' +
      'data: {"choices":[{"delta":{"content":"lo"},"finish_reason":null}]}',
    false,
  );
  const second = parseStreamChunk(first.buffer, false, true);

  assert.equal(first.content + second.content, "hello");
});

test("createGptStreamCollector: failed Responses events do not accept partial text", () => {
  const partial = `data: ${JSON.stringify({ type: "response.output_text.delta", delta: "partial" })}\n`;
  for (const type of ["response.failed", "response.incomplete", "error"]) {
    const collector = createGptStreamCollector(true);
    assert.equal(collector.consume(partial), "partial");
    assert.throws(
      () => collector.finish(partial + `data: ${JSON.stringify({ type })}`),
      /did not complete/,
    );
  }
});

test("createGptStreamCollector: reads unread trailing bytes exactly once", () => {
  const collector = createGptStreamCollector(false);
  const first = 'data: {"choices":[{"delta":{"content":"hel"}}]}\n';
  assert.equal(collector.consume(first), "hel");
  assert.equal(
    collector.finish(
      first +
        'data: {"choices":[{"delta":{"content":"lo"},"finish_reason":"stop"}]}',
    ),
    "hello",
  );
});

test("createGptStreamCollector: rejects empty and explicitly truncated results", () => {
  assert.throws(
    () => createGptStreamCollector(false).finish("data: [DONE]"),
    /no translation text/,
  );
  const truncated =
    'data: {"choices":[{"delta":{"content":"partial"},"finish_reason":"length"}]}';
  assert.throws(
    () => createGptStreamCollector(false).finish(truncated),
    /did not complete/,
  );
});

test("parseGptNonStreamResult: rejects malformed, empty and incomplete responses", () => {
  assert.throws(
    () => parseGptNonStreamResult("<html>", false),
    /not valid JSON/,
  );
  assert.throws(
    () => parseGptNonStreamResult('{"choices":[{}]}', false),
    /no translation text/,
  );
  assert.throws(
    () =>
      parseGptNonStreamResult(
        '{"status":"incomplete","output":[{"type":"message","content":[{"type":"output_text","text":"partial"}]}]}',
        true,
      ),
    /did not complete/,
  );
});

test("parseGptNonStreamResult: handles Chat, Responses and Ollama text", () => {
  assert.equal(
    parseGptNonStreamResult(
      '{"choices":[{"message":{"content":"translated"}}]}',
      false,
    ),
    "translated",
  );
  assert.equal(
    parseGptNonStreamResult('{"message":{"content":"translated"}}', false),
    "translated",
  );
  assert.equal(
    parseGptNonStreamResult(
      '{"output":[{"type":"message","content":[{"type":"output_text","text":"trans"},{"type":"output_text","text":"lated"}]}]}',
      true,
    ),
    "translated",
  );
});

test("createGptStreamCollector: Responses needs a terminal event; legacy streams may end at EOF", () => {
  const delta = 'data: {"type":"response.output_text.delta","delta":"partial"}';
  assert.throws(
    () => createGptStreamCollector(true).finish(delta),
    /did not complete/,
  );
  assert.equal(
    createGptStreamCollector(true).finish(
      delta + '\ndata: {"type":"response.completed"}',
    ),
    "partial",
  );
  assert.equal(
    createGptStreamCollector(false).finish(
      '{"message":{"content":"complete"}}',
    ),
    "complete",
  );
});

test("a streaming request accepts a single complete JSON reply but not a truncated stream", async () => {
  const { completeLlmResponse } =
    await import("../src/modules/services/gptStreamParser");
  const raw = JSON.stringify({
    choices: [{ message: { content: "译文" }, finish_reason: "stop" }],
  });
  assert.equal(
    completeLlmResponse(raw, false, createGptStreamCollector(false)),
    "译文",
  );
  const bad =
    'data: {"choices":[{"delta":{"content":"partial"}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n';
  assert.throws(
    () => completeLlmResponse(bad, false, createGptStreamCollector(false)),
    /did not complete/,
  );
});
