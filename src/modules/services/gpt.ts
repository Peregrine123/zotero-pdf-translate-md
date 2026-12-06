import { getPref } from "../../utils/prefs";
import { buildLlmRequest, readLlmRequestPrefs } from "../../utils/llmRequest";
import { getString } from "../../utils/locale";
import {
  extractTranslationBody,
  formatTranslationPrompt,
  frameTranslationRequest,
  readPaperReference,
} from "../../utils/llmPrompt";
import {
  deepSeekEndpoint,
  getDeepSeekModel,
  normalizeQuickEndpoint,
} from "../../utils/quickApiConfig";
import type { TranslateService } from "./base";
import {
  createGptStreamCollector,
  completeLlmResponse,
} from "./gptStreamParser";

type ID = "chatgpt" | "customgpt1" | "customgpt2" | "customgpt3" | "azuregpt";

const gptTranslate = async function (
  apiURL: string,
  model: string,
  temperature: number | undefined,
  prefix: string,
  data: Parameters<TranslateService["translate"]>[0],
  stream?: boolean,
  isDeepSeek = false,
) {
  const prompt = formatTranslationPrompt(
    `${prefix}.prompt`,
    data.langfrom,
    data.langto,
    data.raw,
  );
  const reference = readPaperReference(data.itemId);
  const frame = reference
    ? frameTranslationRequest(
        prompt,
        reference,
        Zotero.Utilities.randomString(10),
      )
    : null;
  const streamMode = stream ?? true;
  const request = buildLlmRequest({
    endpoint: apiURL,
    model,
    secret: data.secret,
    official: isDeepSeek,
    prompt,
    frame,
    stream: streamMode,
    temperature,
    customParams: isDeepSeek
      ? undefined
      : readLlmRequestPrefs(prefix).customParams,
  });
  const useResponsesApi = request.responsesApi;

  const refreshHandler = addon.api.getTemporaryRefreshHandler({ task: data });

  //It takes some time to translate, so set the text to "Translating" before the request
  if (!streamMode || frame) {
    data.result = getString("status-translating");
    refreshHandler();
  }

  const collector = streamMode
    ? createGptStreamCollector(useResponsesApi)
    : null;

  function publishResult(result: string) {
    if (data.result !== result) {
      data.result = result;
      refreshHandler();
    }
  }

  const xhr = await Zotero.HTTP.request("POST", apiURL, {
    headers: request.headers,
    body: JSON.stringify(request.body),
    followRedirects: false,
    successCodes: false,
    errorDelayMax: 0,
    logBodyLength: 0,
    responseType: "text",
    ...(collector && {
      requestObserver: (xmlhttp: XMLHttpRequest) => {
        xmlhttp.onprogress = () => {
          if (xmlhttp.timeout) xmlhttp.timeout = 0;
          const preview = collector.consume(xmlhttp.responseText);
          if (preview && !frame) publishResult(preview);
        };
      },
    }),
  });
  if (xhr?.status !== 200) {
    if (!xhr?.status) throw new Error(getString("status-llm-network"));
    throw new Error(
      getString("status-llm-http", {
        args: { code: String(xhr.status) },
      }),
    );
  }
  let output: string;
  try {
    output = completeLlmResponse(xhr.responseText, useResponsesApi, collector);
  } catch {
    throw new Error(
      getString(
        streamMode ? "status-llm-stream-response" : "status-llm-response",
      ),
    );
  }
  if (!frame) {
    publishResult(output);
    return;
  }
  const body = extractTranslationBody(output, frame);
  if (body === null)
    throw new Error(getString("status-paper-context-boundary"));
  publishResult(body);
};

function createGPTService(id: ID): TranslateService {
  const checkSecret = id === "azuregpt" || id === "chatgpt";

  // For compatibility reasons, in older versions, the preference key was `chatGPT`, rather than matching the ID.
  // Additionally, customGPT was not initialized in prefs.js.
  const prefPrefix = id.replace("gpt", "GPT") as
    | "chatGPT"
    // | "customGPT1"
    // | "customGPT2"
    // | "customGPT3"
    | "azureGPT";

  return {
    id,
    type: "sentence",
    helpUrl:
      id === "azuregpt"
        ? "https://learn.microsoft.com/en-us/azure/ai-foundry/openai/reference#chat-completions"
        : "https://gist.github.com/GrayXu/f1b72353b4b0493d51d47f0f7498b67b",

    ...(checkSecret && {
      defaultSecret: "",
      secretValidator(secret: string) {
        if (id === "chatgpt") {
          const status = /^sk-[A-Za-z0-9_-]{32,}$/.test(secret);
          const empty = secret.length === 0;
          return {
            secret,
            status,
            info: empty
              ? "The secret is not set."
              : status
                ? "Click the button to check connectivity."
                : "The secret key format is invalid.",
          };
        }

        if (id === "azuregpt") {
          const flag = Boolean(secret);
          return {
            secret,
            status: flag,
            info: flag ? "" : "The secret is not set.",
          };
        }

        const status = secret.length > 0;
        return {
          secret,
          status,
          info: status
            ? "Click the button to check connectivity."
            : "The secret key format is invalid.",
        };
      },
    }),

    async translate(data) {
      switch (id) {
        case "azuregpt": {
          const endPoint = getPref("azureGPT.endPoint") as string;
          const apiVersion = getPref("azureGPT.apiVersion");
          const model = getPref("azureGPT.model") as string;
          const temperature = parseFloat(
            getPref("azureGPT.temperature") as string,
          );
          const stream = getPref("azureGPT.stream") as boolean;

          const apiURL = new URL(endPoint);
          apiURL.pathname = `/openai/deployments/${model}/chat/completions`;
          apiURL.search = `api-version=${apiVersion}`;

          return await gptTranslate(
            apiURL.href,
            model,
            temperature,
            "azureGPT",
            data,
            stream,
          );
        }

        case "chatgpt":
        case "customgpt1":
        case "customgpt2":
        case "customgpt3": {
          const configuredEndpoint = String(
            getPref(`${prefPrefix}.endPoint`) || "",
          );
          const model = String(getPref(`${prefPrefix}.model`) || "").trim();
          if (!model)
            throw new Error(getString("status-provider-model-required"));
          let apiURL: string;
          try {
            apiURL = normalizeQuickEndpoint(configuredEndpoint).href;
          } catch {
            throw new Error(getString("status-provider-endpoint-required"));
          }
          const { temperature, stream } = readLlmRequestPrefs(prefPrefix);

          return await gptTranslate(
            apiURL,
            model,
            temperature,
            prefPrefix,
            data,
            stream,
          );
        }

        default:
          break;
      }
    },

    config(settings) {
      if (id === "customgpt1") return;

      const servicePrefix = id === "azuregpt" ? "azuregpt" : "chatgpt";

      settings
        .addTextSetting({
          prefKey: `${prefPrefix}.endPoint`,
          nameKey: `service-${servicePrefix}-dialog-endPoint`,
        })
        .addTextSetting({
          prefKey: `${prefPrefix}.model`,
          nameKey: `service-${servicePrefix}-dialog-model`,
        })
        .addNumberSetting({
          prefKey: `${prefPrefix}.temperature`,
          nameKey: `service-${servicePrefix}-dialog-temperature`,
          min: 0,
          max: 2,
          step: 0.1,
        });

      if (
        id === "azuregpt" &&
        prefPrefix === "azureGPT" &&
        servicePrefix === "azuregpt"
      ) {
        settings.addTextSetting({
          prefKey: `${prefPrefix}.apiVersion`,
          nameKey: `service-${servicePrefix}-dialog-apiVersion`,
          hidden: id !== "azuregpt",
        });
      }

      settings
        .addTextAreaSetting({
          prefKey: `${prefPrefix}.prompt`,
          nameKey: `service-${servicePrefix}-dialog-prompt`,
          placeholder: getString(`service-${servicePrefix}-dialog-prompt`),
        })
        .addCheckboxSetting({
          prefKey: `${prefPrefix}.stream`,
          nameKey: `service-${servicePrefix}-dialog-stream`,
        })
        .addCustomParamsSetting({
          prefKey: `${prefPrefix}.customParams`,
          nameKey: `service-${servicePrefix}-dialog-custom-request`,
          desc: getString(
            `service-${servicePrefix}-dialog-custom-request-description`,
          ),
        });
    },
  };
}

export const ChatGPT = createGPTService("chatgpt");
export const customGPT1 = createGPTService("customgpt1");
export const customGPT2 = createGPTService("customgpt2");
export const customGPT3 = createGPTService("customgpt3");
export const azureGPT = createGPTService("azuregpt");

export const DeepSeek: TranslateService = {
  id: "deepseek",
  type: "sentence",
  helpUrl: "https://api-docs.deepseek.com/",
  defaultSecret: "",
  secretValidator(secret) {
    const status = Boolean(secret.trim());
    return {
      secret,
      status,
      info: status ? "" : "The DeepSeek API key is not set.",
    };
  },
  async translate(data) {
    if (!data.secret?.trim())
      throw new Error("The DeepSeek API key is not set.");
    const temperature = Number.parseFloat(
      String(getPref("deepSeek.temperature") ?? "1.0"),
    );
    await gptTranslate(
      deepSeekEndpoint,
      getDeepSeekModel(getPref("deepSeek.model")),
      Number.isFinite(temperature) && temperature >= 0 && temperature <= 2
        ? temperature
        : 1,
      "deepSeek",
      data,
      getPref("deepSeek.stream") as boolean,
      true,
    );
  },
};
