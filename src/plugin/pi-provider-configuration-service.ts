import { withXiaoechoTurn } from "../membership/xiaoecho-turn";
import type {
  AssistantMessage,
  Context,
  ProviderResponse,
  ProviderStreams
} from "@earendil-works/pi-ai";
import { observeUsageStream, type UsageRequestEvent } from "../harness/usage/usage-stream";
import { countTextTokensAsync } from "../harness/usage/token-estimator";
import { xiaoechoBusyCode } from "../harness/pi/xiaoecho-retry";
import { requestUrl } from "obsidian";
import {
  PiProviderProtocolDispatcher,
  classifyPiProviderConnectionFailure,
  type PiProviderConnectionFailureKind
} from "../harness/pi/pi-provider-protocol-adapter";
import {
  isProviderQuotaExhausted,
  openCodeGoPlanFailureCode,
  providerFailureHttpStatus,
  sanitizeProviderFailureDetail,
  type AssistantProviderFailure,
  type ProviderFailureDetail,
  type ProviderPlanFailureCode,
  providerFailureCodeFromError
} from "../harness/pi/provider-failure";
import {
  createPiNativeModelFromConfiguration
} from "../harness/pi-native/pi-native-controlled-provider";
import {
  isValidApiProviderModelId,
  type CodexForObsidianSettings
} from "../settings/settings";
import {
  resolveEchoInkPiCatalogModel,
  resolveEchoInkPiModelReasoningCapabilities
} from "../settings/pi-model-catalog";
import {
  apiProviderAuthMode,
  apiProviderApiKeyRequired,
  apiProviderModelsUrl,
  isLocalNetworkApiProviderUrl,
  normalizeApiProviderBaseUrl,
  getApiProviderPreset,
  type ApiProviderAuthMode,
  type ApiProviderId,
  type ApiProviderProtocol
} from "../settings/provider-presets";
import {
  loopbackProviderFetch
} from "./loopback-openai-provider-adapter";
import {
  createConfiguredPiProviderProtocolDispatcher
} from "./configured-pi-provider-dispatcher";

const PROVIDER_REQUEST_TIMEOUT_MS = 10_000;
const CODEX_CONNECTION_TIMEOUT_MS = 60_000;
import { parseProviderModelResponse, type DiscoveredProviderModel } from "../settings/provider-model-discovery";
import { listXiaoechoModels, xiaoechoFailureCode } from "../membership/xiaoecho-catalog";

// Keep the public error and its opt-in rate-limit code unchanged for other callers.
function generationFailureCode(provider: string, status: number | null, message: string, detail?: ProviderFailureDetail): string | undefined {
  const http = status ?? providerFailureHttpStatus(message);
  const own = [detail?.code, detail?.message, xiaoechoFailureCode(message)];
  if (own.includes("POINTS_INSUFFICIENT") || (provider === "xiaoecho" && http === 402)) return "POINTS_INSUFFICIENT";
  if (own.includes("AUTH_REQUIRED")) return "provider_account_login_required";
  if (own.includes("XIAOECHO_TIMEOUT")) return "provider_request_timeout";
  if (http === 402 || isProviderQuotaExhausted(message)) return "provider_quota_exhausted";
  if (xiaoechoBusyCode(provider, http, message)) return "provider_rate_limited";
  switch (classifyPiProviderConnectionFailure(http, providerFailureCodeFromError(detail) ?? message)) {
    case "auth": return "provider_auth_failed";
    case "network": case "proxy": case "certificate": return "provider_network_error";
    case "rate_limit": return "provider_rate_limited";
    case "timeout": return "provider_request_timeout";
    default: return undefined;
  }
}

export interface PiProviderConfigurationDraft {
  readonly providerSettingsId: string;
  readonly providerId: ApiProviderId;
  readonly runtimeProviderId: string;
  readonly apiProtocol: ApiProviderProtocol;
  readonly authMode: ApiProviderAuthMode;
  readonly baseUrl: string;
  readonly modelId: string;
  readonly apiKey: string;
  readonly toolCalling: boolean;
  readonly imageInput: boolean;
  readonly reasoning: boolean;
  readonly discovery?: DiscoveredProviderModel;
  readonly contextWindow: number;
  readonly modelMaxTokens: number;
  readonly maxOutputTokens: number;
}

export type PiProviderModelListStatus =
  | "available"
  | "incomplete"
  | "unsupported"
  | "api_key_error"
  | "rate_or_service_error"
  | "network_error"
  | "response_format_error"
  | "temporary_failure";

export interface PiProviderModelListResult {
  readonly status: PiProviderModelListStatus;
  readonly models: readonly DiscoveredProviderModel[];
  readonly source?: "remote" | "catalog";
}

export type PiProviderConnectionFailure =
  PiProviderConnectionFailureKind | ProviderPlanFailureCode;

export type PiProviderConnectionTestResult =
  | { readonly status: "available" }
  | {
    readonly status: "failed";
    readonly failure: PiProviderConnectionFailure;
    readonly detail?: ProviderFailureDetail;
  };

export interface PiProviderTextGenerationInput {
  readonly turn?: import("../membership/xiaoecho-turn").XiaoechoTurn;
  readonly requestId?: string;
  readonly runId?: string;
  readonly stepId?: string;
  readonly onUsage?: (usage: { inputTokens: number; outputTokens: number; tokenSource: "server" | "estimated"; usageRequestId?: string }) => void;
  readonly reportRateLimit?: boolean;
  readonly draft: PiProviderConfigurationDraft;
  readonly systemPrompt: string;
  readonly userPrompt: string;
  readonly timeoutMs: number;
  readonly maxTokens?: number;
  readonly signal?: AbortSignal;
}

export interface PiProviderConfigurationHost {
  readonly settings: CodexForObsidianSettings;
}

export type PiProviderFetch = (
  input: string,
  init: RequestInit
) => Promise<Pick<Response, "status" | "json">>;

export class PiProviderConfigurationService {
  constructor(
    private readonly host: PiProviderConfigurationHost,
    private readonly options: {
      fetchImpl?: PiProviderFetch;
      adapters?: Readonly<Partial<Record<ApiProviderProtocol, ProviderStreams>>>;
      textGenerationDispatcher?: Pick<PiProviderProtocolDispatcher, "stream">;
      resolveOAuthAccessToken?: () => Promise<string>;
      /** EchoInk membership token for the 小echo provider. */
      resolveAccountToken?: () => Promise<string>;
      recordUsage?(event: UsageRequestEvent): void | Promise<void>;
      timeoutMs?: number;
    } = {}
  ) {}

  async listModels(
    draft: PiProviderConfigurationDraft
  ): Promise<PiProviderModelListResult> {
    const normalized = normalizeDraft(draft, false);
    if (normalized.providerId === "xiaoecho") {
      let token: string;
      try { token = await this.resolveAuthToken(normalized); }
      catch { return { status: "api_key_error", models: [] }; }
      return await listXiaoechoModels({
        baseUrl: normalized.baseUrl, token,
        fetchImpl: this.options.fetchImpl ?? providerModelFetchForUrl(normalized.baseUrl),
        timeoutMs: this.options.timeoutMs ?? PROVIDER_REQUEST_TIMEOUT_MS
      });
    }
    if (normalized.providerId === "openai-codex") {
      return {
        status: "available",
        source: "catalog",
        models: getApiProviderPreset("openai-codex")
          .models.map((model) => ({ id: model.id }))
      };
    }
    let apiKey: string;
    try {
      apiKey = await this.resolveAuthToken(normalized);
    } catch {
      return { status: "api_key_error", models: [] };
    }
    return await requestProviderModels({
      draft: normalized,
      apiKey,
      fetchImpl: this.options.fetchImpl
        ?? providerModelFetchForUrl(normalized.baseUrl),
      timeoutMs: this.options.timeoutMs ?? PROVIDER_REQUEST_TIMEOUT_MS
    });
  }

  async testConnection(
    draft: PiProviderConfigurationDraft
  ): Promise<PiProviderConnectionTestResult> {
    const normalized = normalizeDraft(draft, true);
    let apiKey: string;
    try {
      apiKey = await this.resolveAuthToken(normalized);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      return {
        status: "failed",
        failure: message === "provider_api_key_missing"
          || message === "provider_oauth_missing"
          ? "auth"
          : classifyPiProviderConnectionFailure(
            null,
            providerFailureCodeFromError(error) ?? message
          )
      };
    }
    return await testProviderConnection({
      draft: normalized,
      apiKey,
      dispatcher: this.options.adapters
        ? new PiProviderProtocolDispatcher(this.options.adapters)
        : createConfiguredPiProviderProtocolDispatcher(normalized),
      timeoutMs: this.options.timeoutMs,
      recordUsage: this.options.recordUsage
        ? (event) => this.options.recordUsage?.(event)
        : undefined
    });
  }

  async generateText(
    input: PiProviderTextGenerationInput
  ): Promise<string> {
    if (input.signal?.aborted) {
      throw new Error("provider_text_generation_aborted");
    }
    const normalized = normalizeDraft(input.draft, true);
    const apiKey = await this.resolveAuthToken(normalized);
    if (input.signal?.aborted) {
      throw new Error("provider_text_generation_aborted");
    }
    const controller = new AbortController();
    const timeoutMs = Math.max(1_000, Math.min(120_000, input.timeoutMs));
    let abortKind: "external" | "timeout" | null = null;
    const abort = (kind: "external" | "timeout") => {
      if (abortKind) return;
      abortKind = kind;
      controller.abort();
    };
    const abortFromExternal = () => abort("external");
    input.signal?.addEventListener("abort", abortFromExternal, { once: true });
    const timer = window.setTimeout(() => abort("timeout"), timeoutMs);
    let responseStatus: number | null = null;
    try {
      const dispatcher = this.options.textGenerationDispatcher
        ?? (this.options.adapters
          ? new PiProviderProtocolDispatcher(this.options.adapters)
          : createConfiguredPiProviderProtocolDispatcher(normalized));
      const model = createProviderModelFromDraft(normalized);
      const context: Context = {
        systemPrompt: input.systemPrompt,
        messages: [{
          role: "user",
          content: input.userPrompt,
          timestamp: Date.now()
        }],
        tools: []
      };
      const upstream = dispatcher.stream({
        model,
        context,
        apiKey,
        options: {
          signal: controller.signal,
          maxTokens: Math.max(1, Math.min(
            normalized.maxOutputTokens,
            input.maxTokens ?? 4_096
          )),
          temperature: 0,
          ...(input.turn ? { onPayload: (payload: unknown) => withXiaoechoTurn(payload, model.provider, input.turn) } : {}),
          cacheRetention: "none",
          maxRetries: 0,
          onResponse: response => { responseStatus = response.status; },
          timeoutMs
        }
      });
      const stream = this.options.recordUsage ? observeUsageStream(upstream, {
        requestId: input.requestId,
        context, provider: model.provider, model: model.id, source: "background",
        recordUsage: (event) => this.options.recordUsage?.({ ...event, ...(input.runId ? { runId: input.runId } : {}), ...(input.stepId ? { stepId: input.stepId } : {}) }),
        onRecordError: () => console.error("EchoInk background usage could not be recorded")
      }) : upstream;
      const message = await stream.result();
      const text = assistantText(message);
      const reportedInput = (message.usage?.input ?? 0) + (message.usage?.cacheRead ?? 0) + (message.usage?.cacheWrite ?? 0);
      if (input.onUsage) {
        const [inputTokens, outputTokens] = await Promise.all([
          reportedInput || countTextTokensAsync(input.systemPrompt + input.userPrompt),
          message.usage?.output || countTextTokensAsync(text)
        ]);
        input.onUsage({ inputTokens, outputTokens, tokenSource: reportedInput ? "server" : "estimated", usageRequestId: input.requestId });
      }
      if (
        abortKind
        || message.stopReason !== "stop"
        || !text.trim()
      ) {
        const failure = new Error(abortKind === "external"
          ? "provider_text_generation_aborted"
          : abortKind === "timeout"
            ? "provider_text_generation_timeout"
          : "provider_text_generation_failed");
        const detail = (message as AssistantProviderFailure).echoInkProviderFailure;
        const failureMessage = [message.errorMessage, detail?.code, detail?.message].filter(Boolean).join(" ");
        const generationCode = message.stopReason === "length" ? "provider_output_limit_reached"
          : generationFailureCode(model.provider, detail?.status ?? responseStatus, failureMessage, detail);
        if (generationCode) Object.assign(failure, { generationCode });
        if (!abortKind && input.reportRateLimit && (classifyPiProviderConnectionFailure(detail?.status ?? null, failureMessage) === "rate_limit"
          || xiaoechoBusyCode(model.provider, detail?.status ?? null, failureMessage))) Object.assign(failure, { code: "provider_rate_limited" });
        throw failure;
      }
      return text;
    } catch (error) {
      if (abortKind === "external") {
        throw new Error("provider_text_generation_aborted");
      }
      if (abortKind === "timeout") {
        throw new Error("provider_text_generation_timeout");
      }
      if (error instanceof Error && error.message !== "provider_text_generation_failed") {
        const code = generationFailureCode(normalized.providerId, responseStatus, providerFailureCodeFromError(error) ?? error.message);
        if (code && Object.isExtensible(error)) Object.assign(error, { generationCode: code });
      }
      throw error;
    } finally {
      window.clearTimeout(timer);
      input.signal?.removeEventListener("abort", abortFromExternal);
    }
  }

  private async resolveAuthToken(
    draft: PiProviderConfigurationDraft
  ): Promise<string> {
    if (draft.authMode === "account") {
      if (!this.options.resolveAccountToken) throw new Error("provider_account_login_required");
      return await this.options.resolveAccountToken();
    }
    if (draft.authMode === "oauth") {
      if (
        draft.providerId !== "openai-codex"
        || !this.options.resolveOAuthAccessToken
      ) throw new Error("provider_oauth_missing");
      return await this.options.resolveOAuthAccessToken();
    }
    if (draft.apiKey.trim()) return draft.apiKey.trim();
    if (!apiProviderApiKeyRequired(draft.providerId)) return "";
    const provider = this.host.settings.apiProviders.find(
      (candidate) => candidate.id === draft.providerSettingsId
    );
    const apiKey = provider?.apiKey.trim() ?? "";
    if (!apiKey) throw new Error("provider_api_key_missing");
    return apiKey;
  }
}

export async function requestProviderModels(input: {
  draft: PiProviderConfigurationDraft;
  apiKey: string;
  fetchImpl: PiProviderFetch;
  timeoutMs?: number;
}): Promise<PiProviderModelListResult> {
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(),
    input.timeoutMs ?? PROVIDER_REQUEST_TIMEOUT_MS
  );
  try {
    const headers: Record<string, string> = input.draft.apiProtocol
      === "anthropic-messages"
      ? {
        ...(input.apiKey ? { "x-api-key": input.apiKey } : {}),
        "anthropic-version": "2023-06-01"
      }
      : input.apiKey
        ? { authorization: `Bearer ${input.apiKey}` }
        : {};
    const response = await abortableProviderRequest(
      input.fetchImpl(
        apiProviderModelsUrl(
          input.draft.baseUrl,
          input.draft.apiProtocol
        ),
        {
          method: "GET",
          headers,
          signal: controller.signal,
          redirect: "error"
        }
      ),
      controller.signal
    );
    if (response.status === 401 || response.status === 403) {
      return { status: "api_key_error", models: [] };
    }
    if ([404, 405, 501].includes(response.status)) {
      return { status: "unsupported", models: [] };
    }
    if (response.status === 429 || response.status >= 500) {
      return { status: "rate_or_service_error", models: [] };
    }
    if (response.status < 200 || response.status >= 300) {
      return { status: "unsupported", models: [] };
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { status: "response_format_error", models: [] };
    }
    const parsed = parseProviderModelResponse(body);
    return parsed === null
      ? { status: "response_format_error", models: [] }
      : { status: parsed.incomplete ? "incomplete" : "available", models: parsed.models, source: "remote" };
  } catch {
    return { status: "network_error", models: [] };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function createObsidianProviderFetch(
  requestImpl: typeof requestUrl = requestUrl
): PiProviderFetch {
  return async (input, init) => {
    const response = await requestImpl({
      url: input,
      method: init.method ?? "GET",
      headers: init.headers as Record<string, string> | undefined,
      throw: false
    });
    return {
      status: response.status,
      json: async (): Promise<unknown> => response.json as unknown
    };
  };
}

export const obsidianProviderFetch = createObsidianProviderFetch();

export function providerModelFetchForUrl(
  baseUrl: string,
  cloudFetch: PiProviderFetch = obsidianProviderFetch,
  localFetch: PiProviderFetch = loopbackProviderFetch
): PiProviderFetch {
  return isLocalNetworkApiProviderUrl(baseUrl) ? localFetch : cloudFetch;
}

function abortableProviderRequest<T>(
  request: Promise<T>,
  signal: AbortSignal
): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new Error("provider_model_list_aborted"));
  }
  return new Promise<T>((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort);
      reject(new Error("provider_model_list_aborted"));
    };
    signal.addEventListener("abort", abort, { once: true });
    void request.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (error: Error) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      }
    );
  });
}

export async function testProviderConnection(input: {
  draft: PiProviderConfigurationDraft;
  apiKey: string;
  dispatcher: PiProviderProtocolDispatcher;
  timeoutMs?: number;
  recordUsage?(event: UsageRequestEvent): void | Promise<void>;
}): Promise<PiProviderConnectionTestResult> {
  const controller = new AbortController();
  const codex = input.draft.providerId === "openai-codex";
  const timeoutMs = input.timeoutMs ?? (codex
    ? CODEX_CONNECTION_TIMEOUT_MS
    : PROVIDER_REQUEST_TIMEOUT_MS);
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let responseStatus: number | null = null;
  try {
    const model = createProviderModelFromDraft(input.draft);
    const reasoning = codex
      ? resolveEchoInkPiModelReasoningCapabilities(model)
        .enabledOptions[0]?.piLevel
      : undefined;
    const context: Context = {
      systemPrompt: "Connection check. Reply with OK only.",
      messages: [{
        role: "user",
        content: "只回复 OK",
        timestamp: Date.now()
      }],
      tools: []
    };
    const upstream = input.dispatcher.stream({
      model,
      context,
      apiKey: input.apiKey,
      options: {
        signal: controller.signal,
        ...(reasoning && reasoning !== "off" ? { reasoning } : {}),
        maxTokens: 32,
        temperature: 0,
        cacheRetention: "none",
        maxRetries: 0,
        timeoutMs,
        onResponse: (response: ProviderResponse) => {
          responseStatus = response.status;
        }
      }
    });
    const stream = input.recordUsage ? observeUsageStream(upstream, {
      context, provider: model.provider, model: model.id, source: "connection-test",
      recordUsage: (event) => input.recordUsage?.(event),
      onRecordError: () => console.error("EchoInk connection check usage could not be recorded")
    }) : upstream;
    const message = await stream.result();
    if (controller.signal.aborted) {
      return { status: "failed", failure: "timeout" };
    }
    if (
      message.stopReason === "stop"
      && assistantText(message).trim().length > 0
    ) {
      return { status: "available" };
    }
    const errorMessage = message.errorMessage ?? "";
    const detail = sanitizeProviderFailureDetail(responseStatus,
      (message as AssistantProviderFailure).echoInkProviderFailure ?? errorMessage, [input.apiKey]);
    return {
      status: "failed",
      ...(detail ? { detail } : {}),
      failure: openCodeGoPlanFailureCode(input.draft.baseUrl, responseStatus ?? detail?.status ?? null, errorMessage)
        ?? classifyPiProviderConnectionFailure(responseStatus, errorMessage)
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "";
    const detail = sanitizeProviderFailureDetail(responseStatus, errorMessage, [input.apiKey]);
    return {
      status: "failed",
      ...(detail ? { detail } : {}),
      failure: controller.signal.aborted
        ? "timeout"
        : openCodeGoPlanFailureCode(input.draft.baseUrl, responseStatus, errorMessage)
          ?? classifyPiProviderConnectionFailure(responseStatus, errorMessage)
    };
  } finally {
    window.clearTimeout(timer);
  }
}

function createProviderModelFromDraft(
  draft: PiProviderConfigurationDraft
) {
  return createPiNativeModelFromConfiguration({
    catalogModel: resolveEchoInkPiCatalogModel(
      draft.runtimeProviderId,
      draft.modelId
    ) ?? undefined,
    provider: {
      providerId: draft.runtimeProviderId,
      apiProtocol: draft.apiProtocol,
      authMode: draft.authMode,
      baseUrl: draft.baseUrl,
      modelRef: draft.modelId
    },
    configured: {
      apiProtocol: draft.apiProtocol,
      contextWindow: draft.contextWindow,
      maxOutputTokens: draft.modelMaxTokens,
      reasoning: draft.reasoning,
      imageInput: draft.imageInput,
      discovery: draft.discovery
    }
  });
}

function normalizeDraft(
  draft: PiProviderConfigurationDraft,
  requireModel: boolean
): PiProviderConfigurationDraft {
  const modelId = draft.modelId.trim();
  if (requireModel && !isValidApiProviderModelId(modelId)) {
    throw new Error("provider_model_invalid");
  }
  if (
    draft.authMode !== apiProviderAuthMode(draft.providerId)
    || (
      draft.providerId === "openai-codex"
      && draft.apiProtocol !== "openai-codex-responses"
    )
    ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/u.test(
      draft.runtimeProviderId.trim()
    )
    || !Number.isSafeInteger(draft.contextWindow)
    || draft.contextWindow < 1_024
    || draft.contextWindow > 2_000_000
    || !Number.isSafeInteger(draft.modelMaxTokens)
    || draft.modelMaxTokens < 1
    || draft.modelMaxTokens > 1_000_000
    || !Number.isSafeInteger(draft.maxOutputTokens)
    || draft.maxOutputTokens < 1
    || draft.maxOutputTokens > Math.min(
      draft.contextWindow,
      draft.modelMaxTokens,
      1_000_000
    )
  ) {
    throw new Error("provider_model_metadata_invalid");
  }
  return Object.freeze({
    providerSettingsId: draft.providerSettingsId,
    providerId: draft.providerId,
    runtimeProviderId: draft.runtimeProviderId.trim(),
    apiProtocol: draft.apiProtocol,
    authMode: draft.authMode,
    baseUrl: normalizeApiProviderBaseUrl(
      draft.baseUrl,
      draft.apiProtocol,
      draft.providerId
    ),
    modelId,
    apiKey: draft.apiKey.trim(),
    toolCalling: draft.toolCalling,
    imageInput: draft.imageInput,
    reasoning: draft.reasoning,
    discovery: draft.discovery,
    contextWindow: draft.contextWindow,
    modelMaxTokens: draft.modelMaxTokens,
    maxOutputTokens: draft.maxOutputTokens
  });
}

function assistantText(message: AssistantMessage): string {
  return message.content
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
}
