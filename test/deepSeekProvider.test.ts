import assert from "node:assert/strict";
import test from "node:test";
import { DeepSeek, customGPT1 } from "../src/modules/services/gpt";
import { deepSeekEndpoint } from "../src/utils/quickApiConfig";
import type { TranslateTask } from "../src/utils/task";

test("DeepSeek uses its dedicated key on the pinned official host and keeps custom config isolated", async () => {
  const prefs: Record<string, unknown> = {
    "deepSeek.endPoint": "https://ignored.example/api",
    "deepSeek.model": "deepseek-v4-pro",
    "deepSeek.temperature": "0.4",
    "deepSeek.stream": false,
    "deepSeek.customParams": '{"tools":["should-not-be-sent"]}',
    "deepSeek.prompt": "Translate ${sourceText}",
    "customGPT1.endPoint": "https://custom.example/v1/chat/completions",
    "customGPT1.model": "custom-id",
    "customGPT1.temperature": "1.0",
    "customGPT1.stream": false,
    "customGPT1.prompt": "Translate ${sourceText}",
  };
  const requests: Array<{
    method: string;
    url: string;
    headers: Record<string, string>;
    followRedirects?: boolean;
    logBodyLength?: number;
    body: Record<string, unknown>;
  }> = [];
  const originalZotero = Object.getOwnPropertyDescriptor(globalThis, "Zotero");
  const originalAddon = Object.getOwnPropertyDescriptor(globalThis, "addon");
  Object.defineProperty(globalThis, "Zotero", {
    configurable: true,
    value: {
      Prefs: {
        get: (key: string) =>
          Object.entries(prefs).find(([name]) => key.endsWith(`.${name}`))?.[1],
      },
      HTTP: {
        request: async (method: string, url: string, options: any) => {
          requests.push({
            method,
            url,
            ...options,
            body: JSON.parse(options.body),
          });
          return {
            status: 200,
            responseText: '{"choices":[{"message":{"content":"译文"}}]}',
          };
        },
      },
    },
  });
  Object.defineProperty(globalThis, "addon", {
    configurable: true,
    value: { api: { getTemporaryRefreshHandler: () => () => {} }, data: {} },
  });
  const task = (secret: string) =>
    ({
      raw: "mock input",
      langfrom: "en",
      langto: "zh",
      secret,
    }) as Required<TranslateTask>;
  try {
    await assert.rejects(DeepSeek.translate(task("")), /not set/);
    assert.deepEqual(requests, []);

    const deepSeekTask = task("mock-deepseek-key");
    await DeepSeek.translate(deepSeekTask);
    assert.equal(deepSeekTask.result, "译文");
    const deepSeekRequest = requests[0];
    assert.equal(deepSeekRequest.method, "POST");
    assert.equal(deepSeekRequest.url, deepSeekEndpoint);
    assert.equal(deepSeekRequest.followRedirects, false);
    assert.deepEqual(deepSeekRequest.headers, {
      "Content-Type": "application/json",
      Authorization: "Bearer mock-deepseek-key",
    });
    assert.equal(deepSeekRequest.body.model, "deepseek-v4-pro");
    assert.equal(deepSeekRequest.body.stream, false);
    assert.equal(deepSeekRequest.body.temperature, 0.4);
    assert.deepEqual(deepSeekRequest.body.thinking, { type: "disabled" });
    assert.equal(deepSeekRequest.body.tools, undefined);
    assert.equal(deepSeekRequest.body.input, undefined);
    assert.match(JSON.stringify(deepSeekRequest.body.messages), /mock input/);

    await customGPT1.translate(task("mock-custom-key"));
    const customRequest = requests[1];
    assert.equal(customRequest.url, prefs["customGPT1.endPoint"]);
    assert.equal(customRequest.followRedirects, false);
    assert.equal(customRequest.logBodyLength, 0);
    assert.equal(customRequest.body.model, "custom-id");
    assert.equal(customRequest.body.thinking, undefined);
    assert.equal(customRequest.headers.Authorization, "Bearer mock-custom-key");
    prefs["customGPT1.endPoint"] = "http://remote.invalid";
    await assert.rejects(
      customGPT1.translate(task("mock-custom-key")),
      /status-provider-endpoint-required/,
    );
    assert.equal(requests.length, 2);
  } finally {
    if (originalZotero)
      Object.defineProperty(globalThis, "Zotero", originalZotero);
    else Reflect.deleteProperty(globalThis, "Zotero");
    if (originalAddon)
      Object.defineProperty(globalThis, "addon", originalAddon);
    else Reflect.deleteProperty(globalThis, "addon");
  }
});
