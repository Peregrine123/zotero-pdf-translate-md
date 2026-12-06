import {
  completeLlmResponse,
  createGptStreamCollector,
} from "../modules/services/gptStreamParser";
import { buildLlmRequest } from "./llmRequest";
import { deepSeekEndpoint } from "./quickApiConfig";

export type ConnectionResult =
  | "success"
  | "limited"
  | "auth"
  | "forbidden"
  | "billing"
  | "rate"
  | "endpoint"
  | "request"
  | "server"
  | "redirect"
  | "timeout"
  | "network"
  | "response";

const probePrompt = "Reply with OK.";
const outputLimit = 32;

function probeRequest(config: {
  endpoint: string;
  model: string;
  secret: string;
  official: boolean;
  stream?: boolean;
  temperature?: number;
  customParams?: Record<string, unknown>;
}) {
  const endpoint = config.official ? deepSeekEndpoint : config.endpoint;
  const request = buildLlmRequest({
    ...config,
    endpoint,
    stream: config.stream ?? false,
    prompt: probePrompt,
    probeLimit: outputLimit,
  });
  return {
    endpoint,
    responsesApi: request.responsesApi,
    stream: request.body.stream,
    options: {
      headers: request.headers,
      body: JSON.stringify(request.body),
      // Match translation's redirect policy: never forward a credential.
      followRedirects: false,
      successCodes: false as const,
      responseType: "text" as const,
      timeout: 15000,
      errorDelayMax: 0,
      noCache: true,
      anon: true,
      foreground: false,
      // Neither prompts nor response bodies are needed in Zotero debug output.
      logBodyLength: 0,
    },
  };
}

type HTTPRequest = (
  method: "POST",
  endpoint: string,
  options: ReturnType<typeof probeRequest>["options"],
) => Promise<{ status: number; responseText: string }>;

function failureForStatus(status: number): ConnectionResult {
  if (status >= 300 && status < 400) return "redirect";
  if (status === 401) return "auth";
  if (status === 403) return "forbidden";
  if (status === 402) return "billing";
  if (status === 429) return "rate";
  if (status === 404 || status === 405) return "endpoint";
  if (status === 408 || status === 504) return "timeout";
  if (status >= 400 && status < 500) return "request";
  if (status >= 500) return "server";
  return "network";
}

function reachedOutputLimit(text: string, responsesApi: boolean): boolean {
  try {
    let values;
    try {
      values = [JSON.parse(text)];
    } catch {
      values = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(
          (line) =>
            line.startsWith("data:") && line.slice(5).trim() !== "[DONE]",
        )
        .map((line) => JSON.parse(line.slice(5)));
    }
    if (values.some((value) => value?.error || value?.response?.error))
      return false;
    return values.some((value) => {
      if (responsesApi) {
        const response = value?.response ?? value;
        return (
          response?.status === "incomplete" &&
          response.incomplete_details?.reason === "max_output_tokens"
        );
      }
      const choice = value?.choices?.[0];
      return (
        choice?.finish_reason === "length" &&
        (!!choice.message || !!choice.delta)
      );
    });
  } catch {
    return false;
  }
}

export async function testProviderConnection(
  config: Parameters<typeof probeRequest>[0],
  request: HTTPRequest,
  isTimeout: (error: unknown) => boolean = () => false,
): Promise<ConnectionResult> {
  try {
    const { endpoint, options, responsesApi, stream } = probeRequest(config);
    const xhr = await request("POST", endpoint, options);
    if (xhr.status !== 200) return failureForStatus(xhr.status);
    try {
      completeLlmResponse(
        xhr.responseText,
        responsesApi,
        stream ? createGptStreamCollector(responsesApi) : null,
      );
      return "success";
    } catch {
      return reachedOutputLimit(xhr.responseText, responsesApi)
        ? "limited"
        : "response";
    }
  } catch (error) {
    if (isTimeout(error)) return "timeout";
    const response = error as {
      status?: number;
      xmlhttp?: { status?: number };
    } | null;
    return failureForStatus(response?.status ?? response?.xmlhttp?.status ?? 0);
  }
}
