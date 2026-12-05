export const allowedTranslationProviderIds = [
  "deepseek",
  "customgpt1",
] as const;
export type TranslationProviderId =
  (typeof allowedTranslationProviderIds)[number];
export const defaultTranslationProvider: TranslationProviderId = "deepseek";
export const deepSeekEndpoint = "https://api.deepseek.com/chat/completions";
export const deepSeekModels = ["deepseek-flash", "deepseek-v4-pro"] as const;

export function isTranslationProviderId(
  value: unknown,
): value is TranslationProviderId {
  return value === "deepseek" || value === "customgpt1";
}

export function getDeepSeekModel(
  value: unknown,
): (typeof deepSeekModels)[number] {
  return value === deepSeekModels[1] ? value : deepSeekModels[0];
}

const QUICK_SERVICES = {
  deepseek: "deepSeek",
  customgpt1: "customGPT1",
} as const;

export function quickApiPrefix(serviceId: string): string | undefined {
  return isTranslationProviderId(serviceId)
    ? QUICK_SERVICES[serviceId]
    : undefined;
}

export function normalizeQuickEndpoint(input: string): URL {
  const url = new URL(input.trim());
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
    url.username ||
    url.password ||
    url.hash
  ) {
    throw new Error("unsupported_endpoint");
  }

  const path = url.pathname.replace(/\/+$/, "");
  if (!path) url.pathname = "/v1/chat/completions";
  else if (path === "/v1" || path.endsWith("/v1")) {
    url.pathname = path + "/chat/completions";
  } else if (
    path.endsWith("/responses") ||
    path.endsWith("/chat/completions")
  ) {
    url.pathname = path;
  }
  return url;
}

type ConfigResult =
  | { endpoint: string; model: string; secret?: string }
  | { error: "endpoint" | "model" | "key-origin" | "key-required" };

export function prepareQuickApiConfig(input: {
  endpoint: string;
  model: string;
  secret: string;
  previousEndpoint: string;
  hasStoredSecret: boolean;
  requiresSecret: boolean;
}): ConfigResult {
  let endpoint: URL;
  try {
    endpoint = normalizeQuickEndpoint(input.endpoint);
  } catch {
    return { error: "endpoint" };
  }

  const model = input.model.trim();
  if (!model) return { error: "model" };

  const secret = input.secret.trim();
  if (!secret && input.hasStoredSecret) {
    let previousOrigin: string | undefined;
    try {
      previousOrigin = new URL(input.previousEndpoint).origin;
    } catch {
      // A previously saved key without a known endpoint must not follow a new host.
    }
    if (endpoint.origin !== previousOrigin) return { error: "key-origin" };
  }
  if (input.requiresSecret && !secret && !input.hasStoredSecret) {
    return { error: "key-required" };
  }
  return { endpoint: endpoint.href, model, ...(secret && { secret }) };
}
