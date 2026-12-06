interface ParsedResponse {
  content: string;
  finished: boolean;
  failed?: boolean;
}

export interface StreamChunkParseResult extends ParsedResponse {
  buffer: string;
}

/**
 * Parse streaming response for OpenAI Responses API.
 * Event format: { "type": "response.output_text.delta", "delta": "text", ... }
 */
export function parseResponsesApiStreamResponse(obj: any): ParsedResponse {
  const eventType = obj.type || "";
  if (
    eventType === "response.failed" ||
    eventType === "response.incomplete" ||
    eventType === "error" ||
    obj.error ||
    obj.response?.error ||
    ["failed", "incomplete", "cancelled"].includes(obj.response?.status)
  ) {
    return { content: "", finished: true, failed: true };
  }

  if (eventType === "response.output_text.delta") {
    return {
      content: typeof obj.delta === "string" ? obj.delta : "",
      finished: false,
    };
  }

  if (eventType === "response.completed" || eventType === "response.done") {
    return {
      content: "",
      finished: true,
    };
  }

  return { content: "", finished: false };
}

export function parseStreamResponse(obj: any): ParsedResponse {
  if (obj.error) return { content: "", finished: true, failed: true };
  if (obj.choices && obj.choices[0]) {
    const choice = obj.choices[0];
    if (["length", "content_filter"].includes(choice.finish_reason)) {
      return { content: "", finished: true, failed: true };
    }
    return {
      content:
        typeof choice.delta?.content === "string" ? choice.delta.content : "",
      finished:
        choice.finish_reason !== undefined && choice.finish_reason !== null,
    };
  } else if (obj.message) {
    if (obj.done_reason === "length") {
      return { content: "", finished: true, failed: true };
    }
    return {
      content:
        typeof obj.message.content === "string" ? obj.message.content : "",
      finished: obj.done === true,
    };
  }
  return { content: "", finished: false };
}

function isSseDataLine(line: string): boolean {
  return line.trimStart().startsWith("data:");
}

function parsePayload(
  payload: string,
  useResponsesApi: boolean,
): ParsedResponse | null {
  const trimmed = payload.trim();
  if (!trimmed) return null;
  if (trimmed === "[DONE]") return { content: "", finished: true };

  try {
    const obj = JSON.parse(trimmed);
    return useResponsesApi
      ? parseResponsesApiStreamResponse(obj)
      : parseStreamResponse(obj);
  } catch {
    return null;
  }
}

export function parseStreamChunk(
  chunk: string,
  useResponsesApi: boolean,
  flush = false,
): StreamChunkParseResult {
  if (!chunk) return { content: "", finished: false, buffer: "" };

  const lines = chunk.split(/\r?\n/g);
  const completeLines = flush ? lines : lines.slice(0, -1);
  const buffer = flush ? "" : (lines[lines.length - 1] ?? "");
  const isSse = completeLines.some(isSseDataLine);
  let content = "";
  let finished = false;
  let failed = false;

  for (const rawLine of completeLines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (isSse && !isSseDataLine(line)) {
      continue;
    }

    const payload = isSse ? line.replace(/^data:\s*/i, "") : line;
    const parsed = parsePayload(payload, useResponsesApi);
    if (!parsed) continue;

    content += parsed.content;
    if (parsed.finished) {
      finished = true;
      failed = parsed.failed === true;
      break;
    }
  }

  return {
    content,
    finished,
    ...(failed && { failed }),
    buffer: finished ? "" : buffer,
  };
}

export function extractStreamedResultFromRaw(
  raw: string,
  useResponsesApi: boolean,
): string {
  return parseStreamChunk(raw, useResponsesApi, true).content;
}

function ensureTranslation(text: string): string {
  const result = text.replace(/^\n\n/, "");
  if (!result.trim())
    throw new Error("GPT response contained no translation text.");
  return result;
}

export function parseGptNonStreamResult(
  raw: string,
  useResponsesApi: boolean,
): string {
  let response: any;
  try {
    response = JSON.parse(raw);
  } catch {
    throw new Error("GPT response was not valid JSON.");
  }
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    throw new Error("GPT response had an invalid format.");
  }
  if (
    response.error ||
    ["failed", "incomplete", "cancelled"].includes(response.status)
  ) {
    throw new Error("GPT did not complete the translation.");
  }

  if (useResponsesApi) {
    const output: string[] = [];
    for (const item of Array.isArray(response.output) ? response.output : []) {
      if (item?.type !== "message" || !Array.isArray(item.content)) continue;
      for (const part of item.content) {
        if (part?.type === "output_text" && typeof part.text === "string") {
          output.push(part.text);
        }
      }
    }
    return ensureTranslation(output.join(""));
  }

  const choice = response.choices?.[0];
  if (
    ["length", "content_filter"].includes(choice?.finish_reason) ||
    response.done_reason === "length"
  ) {
    throw new Error("GPT did not complete the translation.");
  }
  const content = choice?.message?.content ?? response.message?.content;
  return ensureTranslation(typeof content === "string" ? content : "");
}

export function createGptStreamCollector(useResponsesApi: boolean) {
  let parsedLength = 0;
  let result = "";
  let buffer = "";
  let finished = false;
  let failed = false;

  function consume(responseText: string, flush = false): string {
    if (!finished) {
      const parsed = parseStreamChunk(
        buffer + responseText.slice(parsedLength),
        useResponsesApi,
        flush,
      );
      buffer = parsed.buffer;
      result += parsed.content;
      finished = parsed.finished;
      failed = parsed.failed === true;
      parsedLength = responseText.length;
    }
    return result.replace(/^\n\n/, "");
  }

  return {
    consume,
    finish(responseText: string): string {
      consume(responseText, true);
      if (failed || (useResponsesApi && !finished)) {
        throw new Error("GPT did not complete the translation.");
      }
      return ensureTranslation(result);
    },
  };
}

// Some compatible gateways return one ordinary JSON object despite stream:true.
// Only accept a complete standalone JSON response, never part of an SSE stream.
export function completeLlmResponse(
  raw: string,
  useResponsesApi: boolean,
  collector: ReturnType<typeof createGptStreamCollector> | null,
): string {
  if (!collector) return parseGptNonStreamResult(raw, useResponsesApi);
  try {
    JSON.parse(raw);
  } catch {
    return collector.finish(raw);
  }
  // A single JSON delta or bare done event will still be rejected by this parser.
  return parseGptNonStreamResult(raw, useResponsesApi);
}
