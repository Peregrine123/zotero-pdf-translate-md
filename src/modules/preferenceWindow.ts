import { config, homepage } from "../../package.json";
import { LANG_CODE } from "../utils/config";
import { copyTranslationSource } from "../utils/copySource";
import { getString } from "../utils/locale";
import { readLlmRequestPrefs } from "../utils/llmRequest";
import { renderMarkdownWithMath } from "../utils/markdownRenderer";
import { getPref, setPref } from "../utils/prefs";
import { testProviderConnection } from "../utils/providerConnection";
import {
  deepSeekEndpoint,
  deepSeekModels,
  defaultTranslationProvider,
  prepareQuickApiConfig,
  quickApiPrefix,
} from "../utils/quickApiConfig";
import { getServiceSecret, setServiceSecret } from "../utils/secret";

const prefsPaneId = `${config.addonRef}-settings`;
let prefsRegistration: Promise<string> | undefined;
const mountedPanes = new WeakSet<Element>();

export function registerPrefsWindow(): Promise<string> {
  prefsRegistration ??= Zotero.PreferencePanes.register({
    id: prefsPaneId,
    pluginID: config.addonID,
    src: rootURI + "chrome/content/preferences.xhtml",
    label: getString("pref-title"),
    image: "chrome/content/icons/favicon.png",
    stylesheets: [
      "chrome/content/styles/preferences.css",
      "chrome/content/styles/markdownPreview.css",
    ],
    helpURL: homepage,
  }).catch((error) => {
    prefsRegistration = undefined;
    throw error;
  });
  return prefsRegistration;
}

export async function openTranslationPreferences(): Promise<void> {
  const paneId = await registerPrefsWindow();
  Zotero.Utilities.Internal.openPreferences(paneId);
}

const ns = "http://www.w3.org/1999/xhtml";
const sampleEquation = String.raw`\[
u(p) = \frac{1}{N}\sum_{i=1}^{N} r_i(p)
\]`;

function selector(pane: Element) {
  return <T extends Element = HTMLElement>(name: string) =>
    pane.querySelector<T>(`#${config.addonRef}-${name}`)!;
}

function setMessage(element: Element, id: string) {
  element.setAttribute("data-l10n-id", `${config.addonRef}-${id}`);
}

function currentService() {
  const active = String(getPref("translateSource"));
  return quickApiPrefix(active) ? active : defaultTranslationProvider;
}

export function registerPrefsScripts(pane: Element) {
  const win = pane.ownerDocument.defaultView;
  if (!win || mountedPanes.has(pane)) return;
  addon.data.prefs.window = win;

  const $ = selector(pane);
  const dialog = $<HTMLDialogElement>("quickApi");
  const provider = $<HTMLSelectElement>("sentenceServices");
  const endpoint = $<HTMLInputElement>("quickEndpoint");
  const customModel = $<HTMLInputElement>("quickModel");
  const officialModel = $<HTMLSelectElement>("deepSeekModel");
  const key = $<HTMLInputElement>("quickKey");
  const status = $("quickStatus");
  const testButton = $<HTMLButtonElement>("quickTest");
  const keyInfo = $("apiKeyInfo");
  const notice = $("saveNotice");
  const stream = $<HTMLInputElement>("providerStream");
  let probeRevision = 0;
  let cancelProbe: (() => void) | undefined;

  function setApiStatus(message: string, state = "") {
    setMessage(status, message);
    status.setAttribute("data-state", state);
  }

  function invalidateProbe() {
    probeRevision++;
    cancelProbe?.();
    cancelProbe = undefined;
    testButton.disabled = false;
  }

  function resetProbe() {
    invalidateProbe();
    setApiStatus("pref-api-local-only");
  }

  const pickOfficialModel = (model: string) =>
    deepSeekModels.find((item) => item === model) ?? deepSeekModels[0];

  function syncActive() {
    const service = currentService();
    const prefix = quickApiPrefix(service)!;
    const stored = String(getPref(`${prefix}.model`) || "");
    setMessage(
      $("currentProvider"),
      service === "deepseek"
        ? "pref-redesign-provider-deepseek"
        : "pref-redesign-provider-custom",
    );
    const modelText = $("currentModel");
    modelText.removeAttribute("data-l10n-id");
    modelText.textContent =
      service === "deepseek" ? pickOfficialModel(stored) : stored;
    if (!modelText.textContent)
      setMessage(modelText, "pref-redesign-unconfigured");
    stream.checked = getPref(`${prefix}.stream`) !== false;
  }

  function loadFields() {
    const service = provider.value;
    const prefix = quickApiPrefix(service);
    if (!prefix) return;
    const official = service === "deepseek";
    $("customEndpoint").hidden = official;
    $("officialEndpoint").hidden = !official;
    $("officialModel").hidden = !official;
    $("customModel").hidden = official;
    endpoint.disabled = official;
    officialModel.disabled = !official;
    customModel.disabled = official;
    endpoint.value = official
      ? deepSeekEndpoint
      : String(getPref(`${prefix}.endPoint`) || "");
    const model = String(getPref(`${prefix}.model`) || "");
    officialModel.value = pickOfficialModel(model);
    customModel.value = official ? "" : model;
    key.value = "";
    const hasKey = Boolean(getServiceSecret(service));
    setMessage(
      key,
      hasKey
        ? "pref-api-key-keep"
        : official
          ? "pref-redesign-official-key"
          : "pref-api-key-empty",
    );
    keyInfo.hidden = !hasKey;
    if (hasKey)
      setMessage(
        keyInfo,
        official ? "pref-redesign-keep-key" : "pref-api-key-saved",
      );
    resetProbe();
  }

  $("openApi").addEventListener("click", () => {
    if (dialog.open) return;
    notice.hidden = true;
    provider.value = currentService();
    loadFields();
    dialog.showModal();
    provider.focus();
  });
  for (const id of ["apiClose", "apiCancel"]) {
    $(id).addEventListener("click", () => dialog.close());
  }
  dialog.addEventListener("close", () => {
    resetProbe();
    key.value = "";
    $("openApi").focus();
  });
  provider.addEventListener("change", loadFields);

  for (const input of [endpoint, customModel, key]) {
    input.addEventListener("input", resetProbe);
  }
  officialModel.addEventListener("change", resetProbe);

  function readApiForm() {
    const service = provider.value;
    const prefix = quickApiPrefix(service);
    if (!dialog.open || !prefix) return;
    const official = service === "deepseek";
    const storedKey = getServiceSecret(service);
    const result = prepareQuickApiConfig({
      endpoint: official ? deepSeekEndpoint : endpoint.value,
      previousEndpoint: official
        ? deepSeekEndpoint
        : String(getPref(`${prefix}.endPoint`) || ""),
      model: official
        ? pickOfficialModel(officialModel.value)
        : customModel.value,
      secret: key.value,
      hasStoredSecret: Boolean(storedKey),
      requiresSecret: official,
    });
    if ("error" in result) {
      setApiStatus(`pref-api-error-${result.error}`, "error");
      (result.error === "endpoint"
        ? endpoint
        : result.error === "model"
          ? customModel
          : key
      ).focus();
      return;
    }
    return { service, prefix, official, result, storedKey };
  }

  testButton.addEventListener("click", async () => {
    if (testButton.disabled) return;
    const settings = readApiForm();
    if (!settings) return;

    const revision = ++probeRevision;
    testButton.disabled = true;
    setApiStatus("pref-api-test-running");
    const requestPrefs = readLlmRequestPrefs(settings.prefix);
    const officialTemperature = requestPrefs.temperature;
    const outcome = await testProviderConnection(
      {
        ...settings.result,
        ...requestPrefs,
        temperature: settings.official
          ? officialTemperature !== undefined &&
            officialTemperature >= 0 &&
            officialTemperature <= 2
            ? officialTemperature
            : 1
          : requestPrefs.temperature,
        secret: settings.result.secret ?? settings.storedKey,
        official: settings.official,
      },
      (method, url, options) =>
        Zotero.HTTP.request(method, url, {
          ...options,
          cancellerReceiver: (cancel: () => void) => {
            if (revision === probeRevision) cancelProbe = cancel;
            else cancel();
          },
        }),
      (error) => {
        const { TimeoutException } = Zotero.HTTP as typeof Zotero.HTTP & {
          TimeoutException?: new (...args: never[]) => Error;
        };
        return (
          TimeoutException !== undefined && error instanceof TimeoutException
        );
      },
    );
    if (!dialog.open || revision !== probeRevision || !pane.isConnected) return;

    cancelProbe = undefined;
    testButton.disabled = false;
    setApiStatus(
      `pref-api-test-${outcome}`,
      outcome === "success" ? "success" : outcome === "limited" ? "" : "error",
    );
  });

  $("apiForm").addEventListener("submit", (event) => {
    event.preventDefault();
    // Saving is independent from testing and never sends a request.
    invalidateProbe();
    const settings = readApiForm();
    if (!settings) return;
    const { service, prefix, official, result } = settings;

    if (!official) setPref(`${prefix}.endPoint`, result.endpoint);
    setPref(`${prefix}.model`, result.model);
    if (result.secret !== undefined) setServiceSecret(service, result.secret);
    setPref("translateSource", service);
    setPref(
      "providerSettingsRevision",
      Number(getPref("providerSettingsRevision") || 0) + 1,
    );
    syncActive();
    notice.hidden = false;
    setMessage(notice, "pref-api-saved");
    dialog.close();
    addon.hooks.onReaderTabPanelRefresh();
  });

  const tabs = [
    $<HTMLButtonElement>("tabQuick"),
    $<HTMLButtonElement>("tabAdvanced"),
  ];
  function chooseTab(index: number) {
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    $("paneQuick").hidden = index !== 0;
    $("paneAdvanced").hidden = index !== 1;
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => chooseTab(i));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
        return;
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - i;
      chooseTab(next);
      tabs[next].focus();
    });
  });

  for (const [name, pref] of [
    ["langfrom", "sourceLanguage"],
    ["langto", "targetLanguage"],
  ] as const) {
    const select = $<HTMLSelectElement>(name);
    const current = String(getPref(pref) || "");
    if (name === "langfrom") {
      const option = pane.ownerDocument.createElementNS(
        ns,
        "option",
      ) as HTMLOptionElement;
      option.value = "@auto";
      setMessage(option, "pref-redesign-auto-source");
      select.append(option);
    }
    for (const lang of LANG_CODE) {
      const opt = pane.ownerDocument.createElementNS(
        ns,
        "option",
      ) as HTMLOptionElement;
      opt.textContent = Zotero.locale.startsWith("zh")
        ? lang.code === "zh-CN"
          ? "简体中文"
          : lang.code === "zh-TW"
            ? "繁體中文"
            : lang.name
        : lang.name;
      opt.value = lang.code;
      select.append(opt);
    }
    if (
      current &&
      !Array.from(select.options).some(
        (o) => (o as HTMLOptionElement).value === current,
      )
    ) {
      const opt = pane.ownerDocument.createElementNS(
        ns,
        "option",
      ) as HTMLOptionElement;
      opt.textContent = opt.value = current;
      select.append(opt);
    }
    select.value =
      name === "langfrom" && getPref("enableAutoDetectLanguage")
        ? "@auto"
        : current;
    select.addEventListener("change", () => {
      if (name === "langfrom")
        setPref("enableAutoDetectLanguage", select.value === "@auto");
      if (select.value !== "@auto") setPref(pref, select.value);
      addon.hooks.onReaderTabPanelRefresh();
    });
  }

  const sample = `**${getString("pref-preview-sample-title")}**\n\n${getString("pref-preview-sample-body")}\n\n${sampleEquation}`;
  const rendered = $("previewRendered");
  const raw = $("previewRaw");
  const preview = $("formulaSample");
  const math = $<HTMLInputElement>("enableMathRendering");
  const auto = $<HTMLInputElement>("enableAuto");
  function showPreview(useMath: boolean) {
    rendered.setAttribute("aria-pressed", String(useMath));
    raw.setAttribute("aria-pressed", String(!useMath));
    preview.classList.toggle("zpdf-source", !useMath);
    if (!useMath) {
      preview.textContent = sample;
      return;
    }
    // Zotero loads pref panes as XML fragments. Build HTML/SVG nodes in an
    // inert HTML document first, rather than parse against the XUL context.
    const owner = preview.ownerDocument;
    const Parser = (owner.defaultView as Window & typeof globalThis).DOMParser;
    const result = new Parser().parseFromString(
      renderMarkdownWithMath(sample),
      "text/html",
    );
    const fragment = owner.createDocumentFragment();
    for (let node = result.body.firstChild; node; node = node.nextSibling) {
      fragment.appendChild(owner.importNode(node, true));
    }
    preview.replaceChildren(fragment);
  }
  math.checked = Boolean(getPref("enableMathRendering"));
  auto.checked = Boolean(getPref("enableAuto"));
  showPreview(math.checked);
  rendered.addEventListener("click", () => showPreview(true));
  raw.addEventListener("click", () => showPreview(false));
  $("copyPreview").addEventListener("click", () => {
    copyTranslationSource({ value: sample }, ztoolkit.Clipboard);
  });
  math.addEventListener("change", () => {
    setPref("enableMathRendering", math.checked);
    showPreview(math.checked);
    updateDependencies();
    addon.api.getTemporaryRefreshHandler()();
  });
  auto.addEventListener("change", () => {
    setPref("enableAuto", auto.checked);
    addon.hooks.onReaderTabPanelRefresh();
  });
  stream.addEventListener("change", () => {
    const prefix = quickApiPrefix(currentService());
    if (prefix) setPref(`${prefix}.stream`, stream.checked);
  });

  function updateDependencies() {
    const checkbox = (id: string) => Boolean($<XUL.Checkbox>(id)?.checked);
    for (const [name, disabled] of [
      ["enable-popup", !checkbox("enablePopup")],
      [
        "enable-popup-addtonote",
        !checkbox("enablePopup") || !checkbox("enableAddToNote"),
      ],
      ["enable-auto-tag-annotation", !checkbox("enableAutoTagAnnotation")],
      ["enable-math-rendering", !math.checked],
    ] as const) {
      pane.querySelectorAll(`.${name}`).forEach((element) => {
        (element as HTMLInputElement).disabled = disabled;
      });
    }
  }

  for (const id of [
    "enablePopup",
    "enableAddToNote",
    "enableAutoTagAnnotation",
  ]) {
    $(id)?.addEventListener("command", updateDependencies);
  }
  for (const id of ["enableComment", "mathRenderingStyle"]) {
    $(id)?.addEventListener("command", () =>
      addon.api.getTemporaryRefreshHandler()(),
    );
  }
  for (const id of ["fontSize", "lineHeight"]) {
    $(id)?.addEventListener("input", () =>
      addon.api.getTemporaryRefreshHandler()(),
    );
  }
  for (const [id, field] of [
    ["reset-titleTranslation", "titleTranslation"],
    ["reset-abstractTranslation", "abstractTranslation"],
  ]) {
    $(id)?.addEventListener("command", () => {
      ztoolkit
        .getGlobal("ZoteroPane")
        .getSelectedItems()
        .forEach((item) => {
          ztoolkit.ExtraField.setExtraField(item, field, "");
        });
    });
  }
  pane.addEventListener("showing", () => {
    syncActive();
    updateDependencies();
  });
  syncActive();
  updateDependencies();
  mountedPanes.add(pane);
}
