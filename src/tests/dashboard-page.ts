import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { dashboardPage } from "../mcp-server/dashboard-page";

type Json = Record<string, any>;
const V12 = "a".repeat(64), V14 = "b".repeat(64);
const SECRET_TITLE = "合成固定记忆标题", SECRET_BODY = "合成画像正文";
const XSS = "<script>window.__pwned=1</script><img src=x onerror=\"window.__pwned=2\">";

/** Synthetic API with the backend's response shapes. Only state() exposes memory text. */
function mockApi() {
  const s = {
    session: "", code: "123456", memory: true, attempts: 0, ttl: 900000, down: false,
    agents: [
      { id: "codex", name: "Codex", target: "~/.codex/AGENTS.md", status: "outdated", installedVersion: V12, writtenAt: Date.now() - 86400000 },
      { id: "claude", name: "Claude Code", target: "~/.claude/CLAUDE.md", status: "current", installedVersion: V14, writtenAt: Date.now() },
      { id: "xss", name: XSS, target: "/tmp/" + XSS, status: "missing", installedVersion: null, writtenAt: null }
    ] as Json[],
    proposals: [
      { receiptId: "r1", agentName: "Codex", createdAt: Date.now(), status: "pending", content: "发版前先跑回归\n用户要求先在测试库跑一遍。" },
      { receiptId: "r2", agentName: "", createdAt: Date.now() - 1000, status: "forgotten", content: "已忘记的一条" },
      { receiptId: "r3", agentName: "Cursor", createdAt: Date.now() - 2000, status: "revoked", content: "已撤销的一条" },
      { receiptId: "r4", agentName: "Hermes", createdAt: Date.now() - 3000, status: "needs_review", content: XSS }
    ] as Json[],
    job: null as Json | null, polls: 0, confirmAfter: 2, calls: [] as string[]
  };
  const state = () => s.memory
    ? { service: "running", memory: true, knowledge: true, writeback: true, agents: s.agents, proposals: s.proposals,
        standing: { version: V14, generatedAt: new Date(2025, 0, 3, 8, 5).getTime(), limitBytes: 12500, block: "<!-- echoink:standing -->\n> " + SECRET_BODY + "\n<!-- /echoink:standing -->",
          rule: { body: "- 【确认边界】先征得同意", chars: 12, count: 1 }, profile: { body: SECRET_BODY, chars: 6, count: 1 },
          pinned: { body: SECRET_TITLE + "\n正文", chars: 11, count: 1 }, omitted: [{ id: "p2", title: "超长条目" }, { id: "p3", title: "Long" + "x".repeat(100) + "Title" }] },
        recent: [{ at: Date.now(), agentName: "Codex", tool: "get_context", titles: ["发版流程"] }, { at: Date.now() - 1, agentName: "未自报", tool: "read_note", titles: [] }] }
    : { memory: false, agents: s.agents.filter(a => a.installedVersion).map(a => ({ ...a, status: "retained" })) };
  async function handle(route: string, body: Json, key: string): Promise<[number, Json]> {
    s.calls.push(route);
    const err = (status: number, code: string, message: string): [number, Json] => [status, { code, message }];
    if (route === "pair") {
      if (s.attempts >= 5) return err(429, "locked", "尝试次数过多，本次配对已锁定。请在 Obsidian 中重新获取配对码。");
      if (body.code !== s.code) { s.attempts++; return err(401, "code_invalid", "配对码无效或已过期，请在 Obsidian 中重新获取。"); }
      s.session = "sess-" + Math.random(); return [200, { session: s.session, expiresAt: Date.now() + s.ttl }];
    }
    if (!key || key !== s.session) return err(401, "unauthorized", "页面尚未配对或会话已过期，请重新配对。");
    if (route === "state") return [200, state()];
    if (route === "install" || route === "remove") {
      if (!s.memory && route === "install") return err(403, "sharing_off", "记忆共享已关闭，仅可移除已写入的内容。");
      s.job = { requestId: "q" + s.calls.length, status: "waiting", agent: body.bindingId, route }; s.polls = 0;
      return [200, { requestId: s.job.requestId, status: "waiting" }];
    }
    if (route === "request") {
      const job = s.job!;
      if (job.status === "waiting" && ++s.polls >= s.confirmAfter && s.confirmAfter > 0) {
        job.status = "completed";
        const a = s.agents.find(x => x.id === job.agent)!;
        if (job.route === "remove") Object.assign(a, { installedVersion: null, status: "missing" });
        else Object.assign(a, { installedVersion: V14, status: "current", writtenAt: Date.now() });
      }
      return [200, { requestId: job.requestId, status: job.status }];
    }
    if (route === "cancel") { s.job!.status = "cancelled"; return [200, { requestId: s.job!.requestId, status: "cancelled" }]; }
    if (route === "revoke") {
      const p = s.proposals.find(x => x.receiptId === body.receiptId);
      if (p?.status !== "pending") return err(409, "not_pending", "该条目已处理或不存在，无法撤销。");
      p.status = "revoked"; return [200, { receiptId: p.receiptId, status: "revoked" }];
    }
    if (route === "logout") { s.session = ""; return [200, { ok: true }]; }
    return err(404, "not_found", "未找到此请求，请刷新页面。");
  }
  return { s, handle };
}

export async function runDashboardPageTests(): Promise<void> {
  const html = dashboardPage("testnonce");
  assert.doesNotMatch(html, /__echoinkDashboardSnapshot|__ECHOINK_CHECK_MS/u, "test hooks must not ship");
  assert.ok(!/https?:\/\/(?!www\.w3\.org\/2000\/svg)/u.test(html), "no external resources");
  assert.ok(!/ style="/u.test(html), "no inline style attributes under the nonce CSP");
  const { s, handle } = mockApi();
  const dom = new JSDOM(html, { url: "http://127.0.0.1:27184/dashboard", runScripts: "outside-only", pretendToBeVisual: true });
  const win = dom.window as unknown as Window & typeof globalThis & { __pwned?: number; eval(code: string): unknown };
  const doc = win.document;
  (win as any).fetch = async (url: string, init: RequestInit) => {
    const route = url.replace("/dashboard/api/", "");
    const headers = init.headers as Record<string, string>;
    const [status, body] = await handle(route, JSON.parse(String(init.body)), headers["X-EchoInk-Page"] ?? "");
    return { ok: status === 200, status, json: async () => body };
  };
  (win as any).TextEncoder = TextEncoder;
  win.eval(doc.querySelector("script")!.textContent!);
  const wait = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (check: () => boolean, label: string) => {
    for (let i = 0; i < 300; i++) { if (check()) return; await wait(10); }
    assert.fail("timed out: " + label);
  };
  const text = () => doc.getElementById("app")!.textContent ?? "";
  const button = (label: string, scope: ParentNode = doc) =>
    [...scope.querySelectorAll("button")].find(b => b.textContent?.trim() === label) as HTMLButtonElement | undefined;
  const click = (label: string, scope?: ParentNode) => { const b = button(label, scope); assert.ok(b, "button " + label); b!.click(); };
  const tab = (id: string) => (doc.querySelector(`[data-tab="${id}"]`) as HTMLButtonElement).click();
  const pair = async (code: string) => {
    (doc.getElementById("code") as HTMLInputElement).value = code; click("配对");
  };
  try {
    // 1. Unpaired shell: no memory content in the DOM.
    assert.ok(doc.getElementById("code"));
    assert.ok(!doc.body.innerHTML.includes(SECRET_TITLE) && !doc.body.innerHTML.includes(SECRET_BODY));
    assert.deepEqual(s.calls, [], "unpaired page makes no data request");
    await pair("12a"); assert.match(text(), /配对码为 6 位数字/u);
    await pair("000000"); await until(() => /配对码无效或已过期/u.test(text()), "wrong code");
    assert.ok(!s.calls.includes("state"));
    // 2. Pair.
    await pair("123456"); await until(() => text().includes("已接入的 Agent"), "paired");
    assert.match(text(), /服务运行中.*记忆共享已开启.*写回已开启/u);
    const noVersion = () => assert.doesNotMatch(text() + doc.getElementById("toast")!.textContent, /aaaaaaa|bbbbbbb/u);
    assert.equal(doc.querySelector(".ver")?.textContent,"常驻内容 · 01-03 08:05 更新");
    assert.equal(doc.querySelector('[data-agent="codex"] .st-w')?.textContent,"落后");
    noVersion();
    const toggle = () => doc.querySelector<HTMLButtonElement>('[data-agent="codex"] .toggle')!;
    toggle().click(); await wait(5);
    assert.equal(doc.querySelector('[data-agent="codex"] .detail dt:nth-of-type(2) + dd.mono')?.textContent,"vaaaaaaa");
    toggle().click();
    noVersion();
    const rows = [...doc.querySelectorAll("[data-agent]")].map(el => el.getAttribute("data-agent"));
    assert.equal(rows[0], "codex", "outdated agent first");
    assert.equal(rows.at(-1), "claude", "current agent last");
    for (const row of doc.querySelectorAll("[data-agent]")) {
      const acts = row.querySelector(".row-h > .acts")!;
      assert.equal(acts, row.querySelector(".row-h")!.lastElementChild, "action column is the last cell of each row");
    }
    // 8. Interface strings are inserted as text.
    assert.equal(win.__pwned, undefined);
    assert.equal(doc.querySelectorAll("#app script, #app img").length, 0);
    assert.ok(text().includes("<script>window.__pwned=1</script>"));
    // 3. Update flow: waiting → completed.
    s.confirmAfter = 3;
    click("更新", doc.querySelector('[data-agent="codex"]')!);
    await until(() => text().includes("请在 Obsidian 中确认"), "waiting");
    assert.ok(text().includes("将替换 ~/.codex/AGENTS.md 中 EchoInk 的内容块为最新版本。文件中的其他内容不会改动。"));
    noVersion();
    await until(() => !text().includes("请在 Obsidian 中确认"), "completed");
    await until(() => doc.getElementById("toast")!.textContent === "Codex 已更新为最新版本。", "completed toast");
    await until(() => !doc.querySelector('[data-agent="codex"] .acts button'), "refreshed to current");
    noVersion();
    // 4. Cancel waiting.
    s.confirmAfter = 0;
    click("导入本机");
    await until(() => !!button("取消") && !button("取消")!.disabled, "cancel enabled");
    noVersion();
    click("取消");
    await until(() => doc.getElementById("toast")!.textContent === "已取消，文件未改动。", "cancelled");
    assert.ok(!text().includes("请在 Obsidian 中确认"));
    // 5. Revoke a proposal with inline confirmation; "已忘记" is filed under 已撤销.
    tab("subs"); await wait();
    assert.match(text(), /已撤销 2/u, "forgotten counts as revoked");
    assert.match(text(), /外部 Agent · 未自报 · /u);
    assert.match(text(), /外部 Agent · Codex（自报） · /u);
    click("已撤销 2"); await wait();
    assert.ok(text().includes("已忘记") && text().includes("已撤销的一条"));
    click("全部 4"); await wait();
    (doc.querySelector('[data-receipt="r1"] .toggle') as HTMLButtonElement).click(); await wait();
    assert.ok(text().includes("用户要求先在测试库跑一遍。"));
    click("撤销"); await wait();
    assert.match(text(), /撤销后，这一条不会进入整理。/u);
    const confirm = [...doc.querySelectorAll(".inline-confirm button")];
    assert.equal(confirm.at(-1)!.textContent, "撤销", "primary action last");
    (confirm.at(-1) as HTMLButtonElement).click();
    await until(() => s.proposals[0].status === "revoked" && text().includes("已撤销 3"), "revoked");
    assert.equal(win.__pwned, undefined);
    // Standing and log tabs render real fields.
    tab("standing"); await wait();
    noVersion(); assert.match(text(), /上限 12\.5 KB/u); assert.ok(text().includes("超长条目"));
    tab("logs"); await wait();
    assert.ok(text().includes("取上下文") && text().includes("未取到相关内容"));
    // 6. Sharing off: notice, only removal, other tabs hidden.
    s.memory = false;
    tab("agents"); win.dispatchEvent(new win.Event("focus"));
    await until(() => text().includes("记忆共享已关闭。"), "sharing off");
    assert.ok(text().includes("已写入下列文件的内容不会自动移除"));
    assert.ok(!doc.querySelector('[data-tab="subs"]'));
    assert.match(text(), /2 个文件仍保留内容/u);
    assert.equal(doc.querySelectorAll("[data-agent] .st").length,0);
    const labels = [...doc.querySelectorAll(".acts button")].map(b => b.textContent);
    assert.ok(labels.length > 0 && labels.every(l => l === "移除这一块"));
    assert.ok(!doc.body.innerHTML.includes(SECRET_BODY));
    noVersion();
    click("移除这一块");
    await until(() => !!button("取消") && !button("取消")!.disabled, "remove waiting");
    assert.ok(text().includes("将移除 ~/.codex/AGENTS.md 中 EchoInk 的内容块。"));
    noVersion();
    click("取消");
    await until(() => !text().includes("请在 Obsidian 中确认"), "remove cancelled");
    // No internal field names anywhere in the visible text.
    assert.ok(!/receiptId|pending|revision|requestId|bindingId|undefined|null/u.test(text()));
    // Session expiry returns to the empty shell.
    s.session = "expired"; win.dispatchEvent(new win.Event("focus"));
    await until(() => !!doc.getElementById("code"), "expired");
    assert.match(text(), /会话已过期/u);
    assert.ok(!doc.body.innerHTML.includes(SECRET_BODY) && !doc.body.innerHTML.includes("Claude Code"));
    console.log("状态页：空壳无数据、配对、更新等待到完成、取消等待、撤销行内确认、已忘记归类、共享关闭、文本插入防脚本、会话过期 PASS");
  } finally { dom.window.close(); }
}

const KEYWORDS = [SECRET_TITLE, SECRET_BODY, "用户要求先在测试库跑一遍", "发版流程", "超长条目", "已撤销的一条", "先征得同意"];
const PRIVATE = [...KEYWORDS, "~/.codex/AGENTS.md", "~/.claude/CLAUDE.md", "Claude Code"];

/** Expiry, sharing off and a stopped service each wipe page memory and DOM, on every tab. */
export async function runDashboardInvalidationTests(): Promise<void> {
  const html = dashboardPage("testnonce");
  let checked = 0;
  for (const trigger of ["expired", "sharing-off", "stopped"] as const) {
    for (const tab of ["agents", "subs", "standing", "logs"] as const) {
      const { s, handle } = mockApi();
      const dom = new JSDOM(html, { url: "http://127.0.0.1:27184/dashboard", runScripts: "outside-only", pretendToBeVisual: true });
      const win = dom.window as any, doc: Document = win.document;
      win.fetch = async (url: string, init: RequestInit) => {
        if (s.down) throw new TypeError("Failed to fetch");
        const [status, body] = await handle(url.replace("/dashboard/api/", ""), JSON.parse(String(init.body)), (init.headers as Record<string, string>)["X-EchoInk-Page"] ?? "");
        return { ok: status === 200, status, json: async () => body };
      };
      win.TextEncoder = TextEncoder;
      // Only this JSDOM instance gets a faster clock and a read-only view
      // of the script's private state. No global exposes it to the page.
      const interval = win.setInterval.bind(win);
      win.setInterval = (fn: () => void, ms: number) => interval(fn, ms === 15000 ? 40 : ms);
      const source = doc.querySelector("script")!.textContent!;
      const snapshot: () => string = win.eval(source.replace(/\}\)\(\);\s*$/u, "return () => JSON.stringify(S);\n})();"));
      assert.equal(typeof snapshot, "function", "test must inspect the actual dashboard state");
      const wait = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
      const until = async (check: () => boolean, label: string) => {
        for (let i = 0; i < 300; i++) { if (check()) return; await wait(10); }
        assert.fail(`timed out: ${trigger}/${tab}: ${label}`);
      };
      const everything = () => doc.documentElement.outerHTML + "\n" + snapshot();
      try {
        if (trigger === "expired") s.ttl = 600;
        (doc.getElementById("code") as HTMLInputElement).value = "123456";
        doc.querySelector<HTMLButtonElement>(".pair button")!.click();
        await until(() => !!doc.querySelector(`[data-tab="${tab}"]`), "paired");
        doc.querySelector<HTMLButtonElement>(`[data-tab="${tab}"]`)!.click();
        await until(() => !!doc.querySelector(`[data-tab="${tab}"].on`), "tab active");
        const expand = { agents: '[data-agent="codex"] .toggle', subs: '[data-receipt="r1"] .toggle', standing: ".rows .toggle", logs: "" }[tab];
        if (expand) { await until(() => !!doc.querySelector(expand), "expandable"); doc.querySelector<HTMLButtonElement>(expand)!.click(); }
        const visible = { agents: "~/.codex/AGENTS.md", subs: "用户要求先在测试库跑一遍", standing: "先征得同意", logs: "发版流程" }[tab];
        await until(() => doc.getElementById("app")!.textContent!.includes(visible), "content shown");
        // Page memory is inspectable and holds the data before the trigger.
        assert.ok(snapshot().includes(visible), "memory check must observe content before invalidation");
        if (trigger === "sharing-off") s.memory = false;
        if (trigger === "stopped") s.down = true;
        // No user action: the foreground check or the session clock must notice.
        const settled = { expired: () => !!doc.getElementById("code"), "sharing-off": () => doc.getElementById("app")!.textContent!.includes("记忆共享已关闭。"), stopped: () => doc.getElementById("app")!.textContent!.includes("服务未运行") }[trigger];
        await until(settled, "invalidated");
        const leaks = (trigger === "sharing-off" ? KEYWORDS : PRIVATE).filter(word => everything().includes(word));
        assert.deepEqual(leaks, [], `${trigger}/${tab} still holds memory content`);
        if (trigger === "expired") assert.match(doc.getElementById("app")!.textContent!, /会话已过期/u);
        if (trigger === "sharing-off") {
          assert.deepEqual([...doc.querySelectorAll("[data-tab]")].map(el => el.getAttribute("data-tab")), ["agents"]);
          assert.ok([...doc.querySelectorAll(".acts button")].every(b => b.textContent === "移除这一块"));
        }
        // Clicking whatever is left must not bring anything back.
        for (const b of [...doc.querySelectorAll<HTMLButtonElement>("#app button")]) if (!b.closest(".acts")) b.click();
        await wait(60);
        assert.deepEqual((trigger === "sharing-off" ? KEYWORDS : PRIVATE).filter(word => everything().includes(word)), [], `${trigger}/${tab} after clicks`);
        if (trigger === "stopped") {
          s.down = false;
          await until(() => doc.getElementById("app")!.textContent!.includes("已接入的 Agent"), "reconnects after the service returns");
        }
        checked++;
      } finally { win.close(); }
    }
  }
  console.log(`状态页失效清理：会话过期、共享关闭、服务停止 × 四个标签页 ${checked} 组，DOM 与页面内存无记忆内容 PASS`);
}

/** Long unbroken omitted titles wrap instead of clipping. */
export async function runDashboardWrapTests(): Promise<void> {
  const dom = new JSDOM(dashboardPage("n"), { runScripts: "outside-only" });
  const win = dom.window, doc = win.document;
  const probe = doc.createElement("div");
  probe.innerHTML = '<div class="rows omitted"><div class="row"><div class="row-h"><span class="grow title">x</span></div></div></div>';
  doc.body.append(probe);
  const title = probe.querySelector(".title")!;
  assert.equal(win.getComputedStyle(title).getPropertyValue("overflow-wrap"), "anywhere", "omitted titles wrap long words");
  win.close();
  console.log("未装入标题：长单词可断行 PASS");
}
