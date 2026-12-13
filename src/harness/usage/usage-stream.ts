import {
  createAssistantMessageEventStream,
  type AssistantMessage,
  type AssistantMessageEventStream,
  type Context
} from "@earendil-works/pi-ai";
import { estimateUsageInputTokensAsync, estimateUsageOutputTokensAsync, USAGE_TOKEN_STANDARD } from "./token-estimator";

export type UsageSource = "conversation" | "background" | "connection-test";
export interface UsageRequestEvent {
  readonly runId?: string;
  readonly stepId?: string;
  readonly requestId: string;
  readonly recordedAt: number;
  readonly provider: string;
  readonly model: string;
  readonly source: UsageSource;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly status: "completed" | "failed" | "cancelled";
  readonly standard: typeof USAGE_TOKEN_STANDARD;
  /** Request-scoped header fallback already owns the user notification. */
  readonly xiaoechoFallback?: boolean;
}

export interface ObserveUsageOptions {
  readonly context: Readonly<Context>;
  readonly provider: string;
  readonly model: string;
  readonly source: UsageSource;
  readonly recordUsage: (event: UsageRequestEvent) => Promise<void> | void;
  readonly requestId?: string;
  readonly now?: () => number;
  /** Native document contents omitted from the text Context, when available. */
  readonly additionalInputTokens?: number | Promise<number>;
  /** Transport-specific visible output kept outside AssistantMessage.content. */
  readonly estimateOutputTokens?: (message: Readonly<AssistantMessage>) => number | Promise<number>;
  readonly onRecordError?: () => void;
}

/** Each actual dispatch owns one wrapper; stream snapshots are not increments. */
export function observeUsageStream(
  upstream: AssistantMessageEventStream,
  options: ObserveUsageOptions
): AssistantMessageEventStream {
  const output = createAssistantMessageEventStream();
  const requestId = options.requestId ?? crypto.randomUUID();
  const now = options.now ?? Date.now;
  const recordedAt = now();
  const additionalInputTokens = Promise.resolve(options.additionalInputTokens).then(count => Number.isSafeInteger(count) ? Math.max(0, count!) : 0);
  const inputTokens = Promise.all([estimateUsageInputTokensAsync(options.context), additionalInputTokens])
    .then(([count, additional]) => count + additional, () => undefined);
  let terminal = false;
  let partial: AssistantMessage | undefined;
  const interrupted = (): AssistantMessage => ({ role: "assistant", api: partial?.api ?? "openai-completions",
    provider: options.provider, model: options.model, timestamp: now(), content: partial?.content ?? [],
    usage: partial?.usage ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    stopReason: "error", errorMessage: "provider_stream_interrupted" });
  const record = async (message: AssistantMessage, status: UsageRequestEvent["status"]) => {
    try {
      let outputTokens = await (options.estimateOutputTokens?.(message) ?? estimateUsageOutputTokensAsync(message));
      if (status !== "completed" && outputTokens === 0 && partial && partial.content !== message.content) {
        message = partial;
        outputTokens = await (options.estimateOutputTokens?.(message) ?? estimateUsageOutputTokensAsync(message));
      }
      // A local admission error or rejected request is not evidence of inference.
      if (status !== "completed" && outputTokens === 0) return;
      const measuredInput = await inputTokens;
      if (measuredInput === undefined) throw new Error("usage_input_count_failed");
      await options.recordUsage({ requestId, recordedAt, provider: options.provider, model: options.model,
        source: options.source, inputTokens: measuredInput, outputTokens, status, standard: USAGE_TOKEN_STANDARD,
        ...(options.provider === "xiaoecho" && options.model !== "auto" && message.model === "auto" ? { xiaoechoFallback: true } : {}) });
    } catch {
      try { options.onRecordError?.(); } catch { /* Statistics never fail inference. */ }
    }
  };
  void (async () => {
    try {
      for await (const event of upstream) {
        if ("partial" in event) partial = event.partial;
        if (event.type === "done" || event.type === "error") {
          terminal = true;
          if (event.type === "done") await record(event.message, "completed");
          else await record(event.error, event.reason === "aborted" ? "cancelled" : "failed");
        }
        output.push(event);
        if (terminal) break;
      }
    } catch {
      // A transport can throw or close without sending a terminal event.
    } finally {
      if (!terminal) {
        const error = interrupted();
        await record(error, "failed");
        output.push({ type: "error", reason: "error", error });
      }
      output.end();
    }
  })();
  return output;
}
