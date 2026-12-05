import assert from "node:assert/strict";
import test from "node:test";
import { PreviewEditState } from "../src/utils/previewEditState";
import { canReuseTranslation } from "../src/utils/translationCache";

test("preview uses the final background value when focus ends without an edit", () => {
  const state = new PreviewEditState();
  state.begin();
  state.update("partial");
  state.update(String.raw`\(x^2 + 1\)`);
  assert.equal(state.finish(), String.raw`\(x^2 + 1\)`);
  assert.equal(state.finish(), undefined);
});

test("preview does not overwrite explicit edits and can apply an empty update", () => {
  const state = new PreviewEditState();
  state.begin();
  state.update("partial");
  state.markEdited();
  state.update("final");
  assert.equal(state.finish(), undefined);
  state.begin();
  state.update("");
  assert.equal(state.finish(), "");
});

const cached = {
  type: "text",
  raw: "A selection",
  service: "chatgpt",
  langfrom: "en",
  langto: "zh",
  status: "success",
  cacheContextFree: true,
  itemId: 17,
};

test("cache only reuses success with matching languages, type, item and provider", () => {
  assert.equal(canReuseTranslation(cached, { ...cached }, false), true);
  for (const current of [
    { langto: "fr" },
    { langto: undefined },
    { langfrom: undefined },
    { itemId: 18 },
    { service: "google" },
    { type: "annotation" },
  ]) {
    assert.equal(
      canReuseTranslation(cached, { ...cached, ...current }, false),
      false,
    );
  }
  assert.equal(
    canReuseTranslation({ ...cached, status: "fail" }, { ...cached }, false),
    false,
  );
  assert.equal(canReuseTranslation(cached, cached, false), false);
});

test("cache does not reuse an answer generated with potentially changed paper context", () => {
  assert.equal(canReuseTranslation(cached, { ...cached }, true), false);
  assert.equal(
    canReuseTranslation(
      { ...cached, cacheContextFree: false },
      { ...cached },
      false,
    ),
    false,
  );
});

test("changing provider configuration cannot reuse an earlier result", () => {
  assert.equal(
    canReuseTranslation(
      { ...cached, cacheProviderRevision: 3 },
      { ...cached, cacheProviderRevision: 4 },
      false,
    ),
    false,
  );
  assert.equal(
    canReuseTranslation(
      { ...cached, cacheProviderRevision: 4 },
      { ...cached, cacheProviderRevision: 4 },
      false,
    ),
    true,
  );
});
