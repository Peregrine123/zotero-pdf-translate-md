import { getPref } from "./prefs";

const reserved = new Set([
  "model",
  "messages",
  "input",
  "temperature",
  "stream",
]);
const outputLimits = [
  "max_tokens",
  "max_completion_tokens",
  "max_output_tokens",
];

export function readLlmRequestPrefs(prefix: string) {
  const raw = getPref(`${prefix}.temperature`);
  const temperature =
    raw == null || String(raw).trim() === "" ? undefined : Number(raw);
  let customParams: Record<string, unknown> = {};
  try {
    const stored = JSON.parse(
      String(getPref(`${prefix}.customParams`) || "{}"),
    );
    if (stored && typeof stored === "object" && !Array.isArray(stored))
      customParams = Object.fromEntries(
        Object.entries(stored).filter(([key]) => !reserved.has(key)),
      );
  } catch {
    // Ignore malformed optional parameters.
  }
  return {
    stream: getPref(`${prefix}.stream`) !== false,
    temperature: Number.isFinite(temperature) ? temperature : undefined,
    customParams,
  };
}

export function buildLlmRequest(config: {
  endpoint: string;
  model: string;
  secret?: string;
  official: boolean;
  prompt: string;
  frame?: { instructions: string; input: string } | null;
  stream: boolean;
  temperature?: number;
  customParams?: Record<string, unknown>;
  probeLimit?: number;
}) {
  // Endpoint schemes and origins are checked before calling this helper.
  const url = new URL(config.endpoint);
  const responsesApi = url.pathname.endsWith("/responses");
  const messages = [
    ...(config.frame
      ? [{ role: "system", content: config.frame.instructions }]
      : []),
    { role: "user", content: config.frame?.input ?? config.prompt },
  ];
  let custom = config.official ? {} : { ...config.customParams };
  if (config.probeLimit !== undefined) {
    const field = responsesApi
      ? "max_output_tokens"
      : "max_completion_tokens" in custom || url.hostname === "api.openai.com"
        ? "max_completion_tokens"
        : "max_tokens";
    const preset = custom[field];
    // A diagnostic never forwards custom tool definitions, metadata, or prompts.
    custom = {
      [field]:
        typeof preset === "number" && preset >= 1
          ? Math.min(preset, config.probeLimit)
          : config.probeLimit,
    };
  }
  return {
    responsesApi,
    body: {
      model: config.model,
      ...(responsesApi
        ? { input: config.frame ? messages : config.prompt }
        : { messages }),
      ...(Number.isFinite(config.temperature) && {
        temperature: config.temperature,
      }),
      stream: config.stream,
      ...custom,
      ...(config.official && { thinking: { type: "disabled" } }),
    },
    headers: {
      "Content-Type": "application/json",
      ...(config.secret && {
        Authorization: `Bearer ${config.secret}`,
        ...(!config.official && { "api-key": config.secret }),
      }),
    },
  };
}
