import { pickErrorCopy, rawErrorText, CAUSE } from "../core/error-copy";
import { XIAOECHO_RETRY_DELAY_MS, xiaoechoBusyCode } from "../harness/pi/xiaoecho-retry";
import type { AccountService } from "../membership/account-service";
import { XIAOECHO_REQUEST_REJECTED, xiaoechoFailureCode, xiaoechoFailureText } from "../membership/xiaoecho-catalog";
import { publishXiaoechoModelSignal } from "../membership/xiaoecho-model-signal";
import { XIAOECHO_API_BASE_URL } from "../settings/provider-presets";
import type { MobileRequest } from "./transport";

const CHAT_URL = `${XIAOECHO_API_BASE_URL}/chat/completions`;
const stopped = () => new Error("已停止");

function waitForBusyRetry(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(stopped()); return; }
    const abort = () => { window.clearTimeout(timer); reject(stopped()); };
    const timer = window.setTimeout(() => { signal?.removeEventListener("abort", abort); resolve(); }, XIAOECHO_RETRY_DELAY_MS);
    signal?.addEventListener("abort", abort, { once: true });
  });
}

export function mobileXiaoechoLoginError(language: string): Error {
  return new Error(pickErrorCopy(CAUSE.signInRequired, language));
}

/** A task completion carries the same text as the account notice with the recovery action. */
export function isMobileXiaoechoPointsError(error: unknown): boolean {
  const text = rawErrorText(error);
  return text === xiaoechoFailureText("POINTS_INSUFFICIENT", "zh") || text === xiaoechoFailureText("POINTS_INSUFFICIENT", "en");
}

/** One account request path for chat, tool follow-ups, probes and auxiliary generation. */
export function createMobileXiaoechoRequest(
  request: MobileRequest,
  account: () => Pick<AccountService, "apiToken" | "checkInSession" | "subscribe" | "refresh" | "refreshXiaoechoPoints"> | undefined,
  language: () => string,
  notice: (kind: "login" | "points" | "temporary-fallback") => void
): MobileRequest {
  const runAccounts = new WeakMap<AbortSignal, { token: string; revision: number | null }>();
  let pointsFlight: Promise<void> | undefined;
  let pointsPending = false;
  let lastAccountNotice: { kind: "login" | "points"; at: number } | undefined;
  const show = (kind: "login" | "points" | "temporary-fallback") => {
    if (kind !== "temporary-fallback") {
      if (lastAccountNotice?.kind === kind && Date.now() - lastAccountNotice.at < 1500) return;
      lastAccountNotice = { kind, at: Date.now() };
    }
    notice(kind);
  };
  const refreshPoints = () => {
    pointsPending = true;
    pointsFlight ??= (async () => {
      while (pointsPending) {
        pointsPending = false;
        await account()?.refreshXiaoechoPoints().catch(() => undefined);
      }
    })().finally(() => { pointsFlight = undefined; if (pointsPending) refreshPoints(); });
  };
  return async (params, context) => {
    if (!context) return request(params);
    if (params.url !== CHAT_URL || params.method !== "POST") throw new Error(pickErrorCopy(CAUSE.providerUrlInvalid, language()));
    const { xiaoechoModel, signal, readStream } = context;
    const session = account();
    const currentToken = session?.apiToken();
    const currentRevision = session?.checkInSession() ?? null;
    const locked = (signal && runAccounts.get(signal)) ?? { token: currentToken, revision: currentRevision };
    const { token, revision } = locked;
    if (signal && token) runAccounts.set(signal, { token, revision });
    const accountChanged = () => account() !== session || session?.apiToken() !== token || session?.checkInSession() !== revision;
    const assertCurrent = () => {
      if (signal?.aborted) throw stopped();
      if (!token || accountChanged()) {
        show("login"); throw mobileXiaoechoLoginError(language());
      }
    };
    assertCurrent();
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    const unsubscribe = session?.subscribe(() => { if (accountChanged()) abort(); });
    const authorized = { url: CHAT_URL, method: "POST", body: params.body, contentType: "application/json",
      headers: { Authorization: `Bearer ${token}`, "X-EchoInk-Client": "plugin" }, throw: false };
    const send = async (useStream = true, body = authorized.body) => {
      assertCurrent();
      if (useStream && readStream) return readStream({ ...authorized, body }, controller.signal, assertCurrent);
      let response: Awaited<ReturnType<MobileRequest>>;
      try {
        response = await request({ ...authorized, body });
      } catch {
        assertCurrent();
        throw new Error(pickErrorCopy(CAUSE.providerNetwork, language()));
      }
      let json: unknown;
      try { json = response.json; } catch { /* Use HTTP status for a non-JSON failure. */ }
      return { status: response.status, json, headers: response.headers };
    };
    let response: Awaited<ReturnType<MobileRequest>>;
    try {
      response = await send();
      assertCurrent();
      const code = xiaoechoFailureCode(response.json);
      // An HTTP rejection can be retried. A failure inside an accepted stream cannot.
      if (readStream && response.status === 403 && code === "ORIGIN_DENIED" && typeof params.body === "string") {
        const payload = JSON.parse(params.body) as Record<string, unknown>;
        response = await send(false, JSON.stringify({ ...payload, stream: false }));
      } else if (xiaoechoBusyCode("xiaoecho", response.status, code) === code) {
        await waitForBusyRetry(controller.signal);
        response = await send();
      }
      assertCurrent();
    } catch (error) {
      assertCurrent();
      throw error;
    } finally {
      unsubscribe?.();
      signal?.removeEventListener("abort", abort);
    }
    const data = response.json as { error?: unknown; xiaoecho?: { fallback?: boolean; requestId?: string } } | undefined;
    const code = xiaoechoFailureCode(response.json);
    const signalModel = (kind: "retired" | "fallback") => publishXiaoechoModelSignal({
      kind, requestedModelId: xiaoechoModel, baseUrl: XIAOECHO_API_BASE_URL, requestId: data?.xiaoecho?.requestId ?? crypto.randomUUID()
    });
    if (response.status === 401 || code === "AUTH_REQUIRED") {
      void session?.refresh(true).catch(() => undefined);
      show("login");
      throw mobileXiaoechoLoginError(language());
    }
    if (response.status === 402 || code === "POINTS_INSUFFICIENT") {
      refreshPoints();
      show("points");
      throw new Error(xiaoechoFailureText("POINTS_INSUFFICIENT", language())!);
    }
    if (response.status < 200 || response.status >= 300 || data?.error) {
      if (code === "MODEL_UNKNOWN" || code === "MODEL_UNAVAILABLE") signalModel("retired");
      throw new Error(xiaoechoFailureText(code, language()) ?? xiaoechoFailureText(XIAOECHO_REQUEST_REJECTED, language(), code)!);
    }
    const headers = Object.fromEntries(Object.entries(response.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]));
    if (headers["x-xiaoecho-fallback"] === "auto" && headers["x-xiaoecho-requested-model"] === xiaoechoModel) signalModel("fallback");
    else if (data?.xiaoecho?.fallback) show("temporary-fallback");
    refreshPoints();
    return response;
  };
}
