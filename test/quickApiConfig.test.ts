import test from "node:test";
import assert from "node:assert/strict";
import {
  allowedTranslationProviderIds,
  defaultTranslationProvider,
  getDeepSeekModel,
  normalizeQuickEndpoint,
  prepareQuickApiConfig,
  quickApiPrefix,
} from "../src/utils/quickApiConfig";

test("quick setup exposes DeepSeek and the existing first custom namespace only", () => {
  assert.deepEqual(allowedTranslationProviderIds, ["deepseek", "customgpt1"]);
  assert.equal(defaultTranslationProvider, "deepseek");
  assert.equal(quickApiPrefix("deepseek"), "deepSeek");
  assert.equal(quickApiPrefix("customgpt1"), "customGPT1");
  for (const removed of [
    "chatgpt",
    "azuregpt",
    "customgpt2",
    "google",
    "constructor",
  ]) {
    assert.equal(quickApiPrefix(removed), undefined);
  }
  assert.equal(getDeepSeekModel(undefined), "deepseek-flash");
  assert.equal(getDeepSeekModel("deepseek-v4-pro"), "deepseek-v4-pro");
  assert.equal(getDeepSeekModel("not-an-official-model"), "deepseek-flash");
});

test("quick setup expands plain base URLs and preserves full API paths", () => {
  assert.equal(
    normalizeQuickEndpoint("https://example.com").href,
    "https://example.com/v1/chat/completions",
  );
  assert.equal(
    normalizeQuickEndpoint("https://example.com/proxy/v1/").href,
    "https://example.com/proxy/v1/chat/completions",
  );
  assert.equal(
    normalizeQuickEndpoint("https://example.com/v1/responses/?q=one").href,
    "https://example.com/v1/responses?q=one",
  );
  assert.equal(
    normalizeQuickEndpoint("https://example.com/custom/translate").href,
    "https://example.com/custom/translate",
  );
  assert.equal(
    normalizeQuickEndpoint("http://127.0.0.1:11434/v1").href,
    "http://127.0.0.1:11434/v1/chat/completions",
  );
});

test("quick setup rejects insecure remote HTTP, embedded credentials and URL fragments", () => {
  for (const url of [
    "http://example.com/v1",
    "https://user:pass@example.com/v1",
    "https://example.com/v1#other",
    "unsupported",
  ])
    assert.throws(() => normalizeQuickEndpoint(url));
});

const saved = {
  endpoint: " https://example.com/v1 ",
  previousEndpoint: "https://example.com/v1/chat/completions",
  model: " model-id ",
  secret: "",
  hasStoredSecret: true,
  requiresSecret: true,
};

test("blank key keeps the existing key on the same origin, but not on another", () => {
  assert.deepEqual(prepareQuickApiConfig(saved), {
    endpoint: "https://example.com/v1/chat/completions",
    model: "model-id",
  });
  assert.deepEqual(
    prepareQuickApiConfig({ ...saved, endpoint: "https://other.example/v1" }),
    {
      error: "key-origin",
    },
  );
  assert.deepEqual(
    prepareQuickApiConfig({
      ...saved,
      endpoint: "https://other.example/v1",
      secret: " replacement ",
    }),
    {
      endpoint: "https://other.example/v1/chat/completions",
      model: "model-id",
      secret: "replacement",
    },
  );
});

test("quick setup validates model and key independently without making a request", () => {
  assert.deepEqual(prepareQuickApiConfig({ ...saved, model: "" }), {
    error: "model",
  });
  assert.deepEqual(
    prepareQuickApiConfig({ ...saved, hasStoredSecret: false }),
    { error: "key-required" },
  );
  assert.deepEqual(
    prepareQuickApiConfig({
      ...saved,
      hasStoredSecret: false,
      requiresSecret: false,
    }),
    {
      endpoint: "https://example.com/v1/chat/completions",
      model: "model-id",
    },
  );
});
