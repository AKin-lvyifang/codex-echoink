import type { getDesktopHttp } from "../platform/desktop-network";
import type { PersonalMemoryRepository } from "../harness/memory/personal-memory-repository";
import { USER_PROFILE_SLOTS } from "../harness/memory/user-profile-core";
import { getDesktopCrypto } from "../platform/desktop-crypto";
import { getDesktopBuffer } from "../platform/desktop-runtime";
import { getDesktopOs, getDesktopPath } from "../platform/desktop-paths";
import { redactDecisionText, redactExternalText } from "../security/local-secrets";
import { readDeviceSettings, writeDeviceSettings, type DeviceSettingsPort } from "../sync/device-settings";
import { buildStandingMemory, STANDING_BYTES } from "./standing-memory";
import type { AgentBinding } from "./settings";
import type { McpReadAccess, McpToolEnvelope } from "./tools";
import { inspectTarget, prepareChange, type FilePreview } from "./dashboard-files";
import { errors, fail, failure, type Failure } from "./dashboard-errors";
import { dashboardPage } from "./dashboard-page";

type HttpModule = ReturnType<typeof getDesktopHttp>;
type IncomingMessage = InstanceType<HttpModule["IncomingMessage"]>;
type ServerResponse = InstanceType<HttpModule["ServerResponse"]>;
const { Buffer } = getDesktopBuffer();
const { randomBytes, randomInt, randomUUID } = getDesktopCrypto();
const path = getDesktopPath();
const generationKey = "echoink-standing-generation-v1";
const ttl = { code: 120_000, session: 900_000, confirm: 90_000 };
type Status = "waiting" | "completed" | "rejected" | "cancelled" | "failed";
type Result = { requestId: string; status: Status; code?: Failure; message?: string };
type AgentRow = { id: string; name: string; target: string; status: "current"|"outdated"|"missing"|"retained"|"blocked";
  installedVersion?: string | null; writtenAt?: number | null; code?: Failure; message?: string };
type Recent = { at: number; agentName: string; tool: string; titles: string[] };
export interface DashboardHost {
  local: DeviceSettingsPort;
  vault: string;
  access(): McpReadAccess;
  token(): string;
  repository(): Promise<PersonalMemoryRepository>;
  bindings(): readonly AgentBinding[];
  saveBindings(next: AgentBinding[]): Promise<void>;
  confirm(preview: FilePreview, signal: AbortSignal): Promise<boolean>;
  now?(): number;
}

function sections(standing: ReturnType<typeof buildStandingMemory> & { generatedAt: number }) {
  const part = (lines: string[]) => {
    const body = lines.join("\n");
    return { body, chars: [...body].length, count: lines.length };
  };
  const { groups, all, includedIds, omittedIds, version, block } = standing;
  const rules = (line: string) => USER_PROFILE_SLOTS.some(slot =>
    slot.section === "collaboration" && line.startsWith("- 【"+slot.labelZh+"】"));
  return { version, generatedAt: standing.generatedAt, limitBytes: STANDING_BYTES, block: block ?? null,
    rule: part(groups.confirmed.filter(rules)),
    profile: part([...groups.confirmed.filter(line => !rules(line)), ...groups.observed, ...groups.legacy]),
    pinned: part(all.filter(p => includedIds.includes(p.id)).map(p => p.title+"\n"+p.content)),
    omitted: all.filter(p=>omittedIds.includes(p.id)).map(({id,title})=>({id,title})) };
}

// Only copy title fields from a successful return. Never retain the envelope,
// arguments, profile, quotations, source paths or proposal evidence.
function returnedTitles(tool: string, data: Record<string, unknown>) {
  if (tool === "get_standing_memory") return data.block ? ["常驻内容"] : [];
  if (tool === "get_user_profile") return ["画像"];
  const titles = new Set<string>();
  function visit(value: unknown) {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== "object") return;
    for (const [key,v] of Object.entries(value)) {
      if (key === "title" && typeof v === "string") titles.add(v);
      else if (typeof v === "object") visit(v);
    }
  }
  visit(data);
  return [...titles];
}

export class EchoInkDashboard {
  private code?: { digits: string; until: number; attempts: number; scope: string };
  private session?: { key: string; until: number; scope: string };
  private readonly recent: Recent[] = [];
  private readonly requests = new Map<string,Result>();
  private pending?: { result: Result; abort: AbortController; until: number; committing: boolean };
  private editing = false;
  private generation?: { version: string; at: number };
  private readonly home = getDesktopOs().homedir();
  constructor(private readonly host: DashboardHost) {}
  private now() { return this.host.now?.() ?? Date.now(); }
  private safe(value: string) { return redactDecisionText(redactExternalText(value,this.host.token())); }
  private scope() { return JSON.stringify([this.host.access(),this.host.token()]); }
  private enabled() {
    const {enabled,pro} = this.host.access();
    if (!enabled || !pro || !this.host.token()) fail("unavailable",403);
  }
  issueCode() {
    this.enabled();
    const digits = randomInt(1_000_000).toString().padStart(6,"0");
    this.code = { digits, until: this.now()+ttl.code, attempts: 0, scope: this.scope() };
    return { code: digits, expiresAt: this.code.until };
  }
  private pair(digits: string) {
    const code = this.code;
    if (!code || code.until <= this.now() || code.scope !== this.scope()) fail("code_invalid",401);
    if (code.attempts >= 5) fail("locked",429);
    if (digits !== code.digits) {
      if (++code.attempts >= 5) fail("locked",429);
      fail("code_invalid",401);
    }
    this.clearSession();
    this.session = { key: randomBytes(32).toString("base64url"), until: this.now()+ttl.session, scope: code.scope };
    return { session: this.session.key, expiresAt: this.session.until };
  }
  private authorize(key?: string) {
    this.enabled();
    if (!this.session || key !== this.session.key || this.session.until <= this.now() || this.session.scope !== this.scope())
      fail("unauthorized",401);
  }
  private clearSession() {
    this.code = undefined;
    this.session = undefined;
    if (this.pending && !this.pending.committing) this.cancel(this.pending);
    this.requests.clear();
  }
  revoke() {
    this.clearSession();
    this.recent.length = 0;
  }
  record(agent: unknown, tool: string, envelope: McpToolEnvelope) {
    if (!this.host.access().memory || !envelope.ok || !envelope.data || tool === "propose_memory") return;
    const agentName = typeof agent === "string" ? this.safe(agent).trim().slice(0,64) : "";
    const titles = returnedTitles(tool,envelope.data).map(t=>this.safe(t).split(/\r?\n/u)[0].slice(0,160));
    this.recent.unshift({ at:this.now(), tool, agentName:agentName || "未自报", titles });
    this.recent.splice(20);
  }
  bindings() {
    return this.host.bindings().map(({id,name,path})=>({id,name,path}));
  }
  async editBinding(id: string | null, input: { name: string; path: string } | null) {
    if (this.editing || this.pending) fail("busy");
    this.editing = true;
    try {
      const current = this.host.bindings(), previous = current.find(row=>row.id === id);
      if (id !== null && !previous) fail("not_bound",404);
      const next = current.filter(row=>row.id !== id);
      let saved: AgentBinding | undefined;
      if (input) {
        const name = input.name.trim(), file = input.path;
        if (!name || name.length>64 || /[\r\n\0]/u.test(name)) fail("invalid",400);
        if (next.some(x=>x.name.toLowerCase()===name.toLowerCase() || x.path===file)) fail("duplicate");
        saved = { id: id ?? randomUUID(), name, path:file, installed:previous?.path === file ? previous.installed : undefined };
        const checked = await inspectTarget(this.host.vault,saved,async () => {
          if (!this.host.access().memory || !this.host.access().pro) return undefined;
          return (await this.standing(await this.host.repository())).block;
        });
        saved.installed = checked.verified;
        next.push(saved);
      } else if (!previous) fail("invalid",400);
      await this.host.saveBindings(next);
      return saved?.id;
    } finally { this.editing = false; }
  }

  private async standing(repo: PersonalMemoryRepository) {
    const standing = buildStandingMemory(await repo.loadStandingSnapshot(),this.host.token());
    // A device-local stamp survives restarts without saving the block or changing MCP grants.
    if (!this.generation) {
      const saved = readDeviceSettings(this.host.local, generationKey);
      if (saved?.version === standing.version && typeof saved.at === "number" && Number.isSafeInteger(saved.at) && saved.at > 0) {
        this.generation = { version: standing.version, at: saved.at };
      }
    }
    if (this.generation?.version !== standing.version) {
      this.generation = { version: standing.version, at: this.now() };
      writeDeviceSettings(this.host.local, this.generation, generationKey);
    }
    return { ...standing, generatedAt: this.generation.at };
  }
  displayTarget(file: string) {
    const relative = path.relative(this.home, file);
    if (path.isAbsolute(file) && relative && !path.isAbsolute(relative) &&
        relative !== ".." && !relative.startsWith(".." + path.sep)) {
      // Only a locally bound target gets the home alias. Keep the global
      // absolute-path mask intact for user content, including tilde paths.
      return "~/" + this.safe(relative.split(path.sep).join("/"));
    }
    return this.safe(file) === file ? file : "…/" + this.safe(path.basename(file));
  }
  private async state() {
    const { memory,knowledge,writeback } = this.host.access();
    const repo = memory ? await this.host.repository() : undefined;
    const snapshot = repo ? await this.standing(repo) : undefined;
    const agents: AgentRow[] = [];
    for (const agent of this.host.bindings()) {
      const row = { id:agent.id, name:this.safe(agent.name),
        target:this.displayTarget(agent.path) };
      try {
        const {found} = await inspectTarget(this.host.vault,agent,snapshot?.block);
        if (!memory && !found) continue;
        agents.push({ ...row, installedVersion:found?.version ?? null, writtenAt:found ? agent.installed?.at || null : null,
          status: !found ? "missing" : !memory ? "retained" : found.version === snapshot?.version ? "current" : "outdated" });
      } catch (error) {
        const {code,message} = failure(error);
        agents.push({...row,status:"blocked",code,message});
      }
    }
    if (!repo || !snapshot) return { memory:false,agents };
    const proposals = (await repo.listExternalMemoryProposals()).map(({receiptId,status,createdAt,agentName,content,memoryId})=>
      ({receiptId,status,createdAt,agentName:this.safe(agentName),content:this.safe(content),memoryId}));
    return { service:"running", memory, knowledge, writeback:!!writeback, agents, standing:sections(snapshot),
      proposals, recent:this.recent };
  }

  private cancel(job: NonNullable<EchoInkDashboard["pending"]>, timeout = false) {
    if (job.committing || job !== this.pending) fail("not_waiting");
    job.result.status = "cancelled";
    if (timeout) Object.assign(job.result,{code:"timeout",message:errors.timeout});
    this.pending = undefined;
    job.abort.abort();
  }
  private start(agentId: string, remove: boolean, key: string) {
    if (this.pending || this.editing) fail("busy");
    const selected = this.host.bindings().find(a=>a.id===agentId);
    if (!selected) fail("not_bound",404);
    const agent = { ...selected };
    const result: Result = {requestId:randomUUID(),status:"waiting"};
    const job = {result, abort:new AbortController(), until:this.now()+ttl.confirm, committing:false};
    this.pending = job;
    this.requests.set(result.requestId,result);
    if (this.requests.size>32) {
      const oldest = this.requests.keys().next();
      if (!oldest.done) this.requests.delete(oldest.value);
    }
    const timer = window.setTimeout(()=>{ if (this.pending===job && !job.committing) this.cancel(job,true); },ttl.confirm);
    job.abort.signal.addEventListener("abort",()=>window.clearTimeout(timer),{once:true});
    const check = () => {
      if (this.pending !== job || job.abort.signal.aborted) fail("not_waiting");
      if (this.now() >= job.until) fail("timeout");
      this.authorize(key);
      const binding = this.host.bindings().find(a=>a.id===agent.id);
      if (!binding || binding.path!==agent.path || binding.name!==agent.name) fail("changed");
      if (!remove && !this.host.access().memory) fail("sharing_off",403);
    };
    void (async () => {
      try {
        const current = !remove ? await this.standing(await this.host.repository()) : undefined;
        if (!remove && !current?.block) fail("too_large");
        const change = await prepareChange(this.host.vault,agent,current?.block ?? null,current?.block);
        check();
        const approved = await this.host.confirm({ ...change.preview, generatedAt: current?.generatedAt },job.abort.signal);
        check();
        if (!approved) { result.status = "rejected"; return; }
        job.committing = true;
        if (current && (await this.standing(await this.host.repository())).block !== current.block) fail("changed");
        check();
        await change.commit(check,stamp=>this.host.saveBindings(this.host.bindings().map(a=>a.id===agent.id ? {...a,installed:stamp} : a)));
        result.status = "completed";
      } catch (error) {
        if (this.pending !== job) return;
        const {code,message} = failure(error);
        Object.assign(result,{status:code==="timeout"?"cancelled":"failed",code,message});
      } finally {
        window.clearTimeout(timer);
        if (this.pending === job) this.pending = undefined;
      }
    })();
    return result;
  }

  private async action(route: string, body: Record<string,unknown>, key: string) {
    const field = (name?: string) => {
      if (!name && Object.keys(body).length===0) return "";
      if (!name || Object.keys(body).length!==1 || typeof body[name]!=="string" || !body[name] || body[name].length>128) fail("invalid",400);
      return body[name];
    };
    if (route==="pair") return this.pair(field("code"));
    this.authorize(key);
    if (route==="logout") { field(); this.clearSession(); return {ok:true}; }
    if (route==="state") { field(); return this.state(); }
    if (route==="request" || route==="cancel") {
      const result = this.requests.get(field("requestId"));
      if (!result) fail("not_found",404);
      const job = this.pending;
      if (job?.result===result && this.now()>=job.until && !job.committing) this.cancel(job,true);
      if (route==="cancel") {
        if (!job || job.result!==result) fail("not_waiting");
        this.cancel(job);
      }
      return result;
    }
    if (route==="remove") return this.start(field("bindingId"),true,key);
    if (!this.host.access().memory) fail("sharing_off",403);
    if (route==="install") return this.start(field("bindingId"),false,key);
    if (route==="revoke") {
      const receipt = field("receiptId"), repo = await this.host.repository();
      this.authorize(key);
      if (!await repo.revokeExternalMemoryProposal(receipt,()=>this.authorize(key))) fail("not_pending");
      return {receiptId:receipt,status:"revoked"};
    }
    return fail("not_found",404);
  }

  async handle(req: IncomingMessage,res: ServerResponse) {
    const nonce = randomBytes(16).toString("hex");
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("X-Frame-Options","DENY");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy","same-origin");
    res.setHeader("Content-Security-Policy",`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
    res.setHeader("Content-Type","application/json; charset=utf-8");
    try {
      this.enabled();
      if (req.method==="GET" && req.url==="/dashboard") {
        res.setHeader("Content-Type","text/html; charset=utf-8");
        res.end(dashboardPage(nonce)); return;
      }
      if (req.method!=="POST" || req.headers.origin !== "http://"+req.headers.host ||
          req.headers.authorization || !/^application\/json(?:;|$)/iu.test(req.headers["content-type"]??"")) fail("forbidden",403);
      const route = /^\/dashboard\/api\/([a-z]+)$/u.exec(req.url??"")?.[1] ?? "";
      const key = String(req.headers["x-echoink-page"]??"");
      if (route!=="pair") this.authorize(key);
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const input of req) {
        const chunk = Buffer.isBuffer(input) ? input : Buffer.from(input as string);
        size += chunk.length;
        if (size>1024) fail("invalid",413);
        chunks.push(chunk);
      }
      let input: unknown;
      try { input = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { fail("invalid",400); }
      if (!input || typeof input!=="object" || Array.isArray(input)) fail("invalid",400);
      const value = await this.action(route,input as Record<string, unknown>,key);
      if (route!=="pair" && route!=="logout") this.authorize(key);
      res.end(JSON.stringify(value));
    } catch (error) {
      const {status,code,message} = failure(error);
      res.writeHead(status).end(JSON.stringify({code,message}));
    }
  }
}
