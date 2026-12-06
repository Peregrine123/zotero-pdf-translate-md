import assert from "node:assert/strict";
import test from "node:test";
import { customGPT1 } from "../src/modules/services/gpt";
import { testProviderConnection } from "../src/utils/providerConnection";
import type { TranslateTask } from "../src/utils/task";

test("fresh Custom Provider translates on a gateway that rejects null temperature", async () => {
  const requests: Record<string, unknown>[] = [];
  const prefs: Record<string, unknown> = {
    "customGPT1.endPoint": "https://strict.example/v1",
    "customGPT1.model": "model",
    "customGPT1.stream": false,
  };
  const posted = async (
    _method: string,
    _url: string,
    options: { body: string },
  ) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    return body.temperature === null
      ? { status: 400, responseText: "{}" }
      : {
          status: 200,
          responseText: '{"choices":[{"message":{"content":"译文"}}]}',
        };
  };
  const old = Object.getOwnPropertyDescriptors(globalThis);
  Object.defineProperty(globalThis, "Zotero", {
    configurable: true,
    value: {
      Prefs: {
        get: (k: string) =>
          prefs[k.replace("extensions.zotero.ZoteroPDFTranslate.", "")],
      },
      HTTP: { request: posted },
    },
  });
  Object.defineProperty(globalThis, "addon", {
    configurable: true,
    value: { data: {}, api: { getTemporaryRefreshHandler: () => () => {} } },
  });
  try {
    const connection = {
      endpoint: "https://strict.example/v1/chat/completions",
      model: "model",
      official: false,
      secret: "test-key",
      stream: false,
    };
    assert.equal(await testProviderConnection(connection, posted), "success");
    const task = {
      raw: "Source sentence.",
      langfrom: "en",
      langto: "zh-CN",
      secret: "test-key",
    } as Required<TranslateTask>;
    await customGPT1.translate(task);
    assert.equal(task.result, "译文");
    assert.ok(requests.every((request) => !("temperature" in request)));
  } finally {
    for (const key of ["Zotero", "addon"]) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
