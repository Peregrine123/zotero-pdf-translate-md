import assert from "node:assert/strict";
import test from "node:test";

import { testProviderConnection } from "../src/utils/providerConnection";

const config = {
  endpoint: "https://example.invalid/v1/chat/completions",
  model: "translation-model",
  secret: "dummy-key",
  official: false,
};
const successfulChat = JSON.stringify({
  choices: [{ message: { content: "OK" }, finish_reason: "stop" }],
});
const successfulResponses = JSON.stringify({
  status: "completed",
  output: [{ type: "message", content: [{ type: "output_text", text: "OK" }] }],
});

test("tests the explicit custom model once with a bounded, document-free request", async () => {
  let calls = 0;
  const result = await testProviderConnection(
    config,
    async (method, endpoint, options) => {
      ++calls;
      assert.equal(method, "POST");
      assert.equal(endpoint, config.endpoint);
      assert.deepEqual(options.headers, {
        "Content-Type": "application/json",
        Authorization: "Bearer dummy-key",
        "api-key": "dummy-key",
      });
      assert.equal(options.followRedirects, false);
      assert.equal(options.anon, true);
      assert.equal(options.successCodes, false);
      assert.equal(options.errorDelayMax, 0);
      assert.equal(options.logBodyLength, 0);
      assert.equal(options.timeout, 15000);
      assert.deepEqual(JSON.parse(options.body), {
        model: config.model,
        stream: false,
        messages: [{ role: "user", content: "Reply with OK." }],
        max_tokens: 32,
      });
      return { status: 200, responseText: successfulChat };
    },
  );
  assert.equal(result, "success");
  assert.equal(calls, 1);
});

test("uses the fixed official URL and disables DeepSeek thinking", async () => {
  assert.equal(
    await testProviderConnection(
      { ...config, official: true },
      async (_, endpoint, { headers, body }) => {
        assert.equal(endpoint, "https://api.deepseek.com/chat/completions");
        assert.equal(headers.Authorization, "Bearer dummy-key");
        assert.equal("api-key" in headers, false);
        assert.deepEqual(JSON.parse(body).thinking, { type: "disabled" });
        return { status: 200, responseText: successfulChat };
      },
    ),
    "success",
  );
});

test("supports the Responses API and endpoints that do not require a key", async () => {
  assert.equal(
    await testProviderConnection(
      {
        ...config,
        endpoint: "https://example.invalid/v1/responses?foo=1",
        secret: "",
      },
      async (_, _endpoint, options) => {
        assert.deepEqual(options.headers, {
          "Content-Type": "application/json",
        });
        assert.deepEqual(JSON.parse(options.body), {
          model: config.model,
          stream: false,
          input: "Reply with OK.",
          max_output_tokens: 32,
        });
        return { status: 200, responseText: successfulResponses };
      },
    ),
    "success",
  );
});

test("classifies authentication, permission, billing, URL, throttling and server statuses", async () => {
  const examples = [
    [302, "redirect"],
    [400, "request"],
    [401, "auth"],
    [402, "billing"],
    [403, "forbidden"],
    [404, "endpoint"],
    [405, "endpoint"],
    [408, "timeout"],
    [429, "rate"],
    [500, "server"],
    [504, "timeout"],
    [0, "network"],
  ] as const;
  for (const [status, expected] of examples) {
    assert.equal(
      await testProviderConnection(config, async () => ({
        status,
        responseText: "do not show raw provider text",
      })),
      expected,
    );
  }
});

test("does not treat a login page, a JSON error, or an empty response as success", async () => {
  for (const responseText of [
    "<html>Sign in</html>",
    '{"error":{"message":"do not expose provider text"}}',
    '{"choices":[]}',
    '{"choices":[{"message":{"content":""}}]}',
  ]) {
    assert.equal(
      await testProviderConnection(config, async () => ({
        status: 200,
        responseText,
      })),
      "response",
    );
  }
});

test("distinguishes reached model budget from connection failure", async () => {
  assert.equal(
    await testProviderConnection(config, async () => ({
      status: 200,
      responseText:
        '{"choices":[{"message":{"content":""},"finish_reason":"length"}]}',
    })),
    "limited",
  );
  assert.equal(
    await testProviderConnection(
      { ...config, endpoint: "https://example.invalid/v1/responses" },
      async () => ({
        status: 200,
        responseText:
          '{"status":"incomplete","incomplete_details":{"reason":"max_output_tokens"},"output":[]}',
      }),
    ),
    "limited",
  );
});

test("sanitizes transport failures and supports Zotero timeout detection", async () => {
  const req = async () => {
    throw new Error("raw remote body or secret");
  };
  assert.equal(await testProviderConnection(config, req), "network");
  assert.equal(
    await testProviderConnection(config, req, () => true),
    "timeout",
  );
  assert.equal(
    await testProviderConnection(config, async () => {
      throw { xmlhttp: { status: 401 } };
    }),
    "auth",
  );
});

test("tests the selected streaming mode without forwarding custom tool definitions", async () => {
  const body = [
    'data: {"choices":[{"delta":{"content":"OK"}}]}',
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}',
    "data: [DONE]",
  ].join("\n\n");
  const outcome = await testProviderConnection(
    {
      ...config,
      stream: true,
      temperature: 0.2,
      customParams: {
        tools: ["private fixture"],
        metadata: { private: "fixture" },
      },
    },
    async (_, __, options) => {
      const sent = JSON.parse(options.body);
      assert.equal(sent.stream, true);
      assert.equal(sent.temperature, 0.2);
      assert.equal(sent.tools, undefined);
      assert.equal(sent.metadata, undefined);
      return { status: 200, responseText: body };
    },
  );
  assert.equal(outcome, "success");
  assert.equal(
    await testProviderConnection({ ...config, stream: true }, async () => ({
      status: 200,
      responseText:
        'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
    })),
    "limited",
  );
});
