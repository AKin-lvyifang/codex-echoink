import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { fstatSync, readFileSync } from "node:fs";
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DecisionClient } from "../../src/membership/decision-client";
import { labels, score, suite, judge } from "./replay.mjs";
import { questions, classes } from "./synthetic.mjs";
import { withHost } from "./host.mjs";

const MAX_CALLS = 160, MAX_CHARGES = 55, MAX_CONTROLS = 5;
const prompts = new Map([
  [6,"咖啡和饼干在哪里买，花了多少钱"], [53,"下次会议要审查哪项政策"],
  [91,"第四章建议每天什么时候练习"], [128,"学生编号来自哪张表"], [187,"重设密码的新流程向谁咨询"],
  [14,"晚上的练琴搭档是谁"], [55,"会议安排在上午还是下午"], [66,"授权正在等谁批准"],
  [93,"词汇里表示感谢的小礼物是什么"], [96,"哪个单词还可以解释为暗号"],
  [127,"每次访问最多几分钟"], [134,"词法分析器输出的单元叫什么"],
  [137,"什么配置从环境变量读取且禁止入库"], [139,"密码最少几个字符"]
]);
const testAccount = a => !!a?.id && (a.id === "test-pro" || a.id === "test-free" ||
  (typeof a.email === "string" && /^echoink-test-(?:pro|free)@acceptance\.echoink\.invalid$/i.test(a.email)));
function sessionFromPipe() {
  // The isolated test host supplies {account:{id,email},token} from its already
  // unlocked plugin over an anonymous pipe. Never load another profile or argv.
  if (!fstatSync(0).isFIFO() && !fstatSync(0).isSocket()) return null;
  return JSON.parse(readFileSync(0,"utf8"));
}
async function materials(root) {
  const json = async name => JSON.parse(await readFile(path.join(root,name+".json"),"utf8"));
  const b = await json("labels-b"), fake = await json("ab-t5");
  assert.ok(fake.suite === suite && fake.judge === judge && fake.expandRelations && questions.length === 50,
    "请在新验收目录用当前评分器重新生成 ab-t5");
  const { key, conflicts, missing } = labels(b);
  assert.equal(missing,0);
  assert.equal(score(fake.rows,key,questions).hit,60);
  const lines = await readFile(path.join(root,"false-positives.tsv"),"utf8");
  assert.equal(createHash("sha256").update(lines).digest("hex"),"41161e535ef557b3e8aecddccee43b04a9d36760f9cb9486ba8ab3e1b87d5fc9");
  const source = new Map(lines.trim().split(/\r?\n/u).slice(1).map(l => {
    const [n,,,text] = l.split("\t");
    return [Number(n),text];
  }));
  // Only a missing checkpoint starts a fresh budget. A malformed one must stop the run.
  const resume = await json("live-resume").catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (resume !== undefined) {
    assert.equal(resume.suite, suite);
    assert.equal(resume.judge, judge);
    for (const [rows, ids] of [[resume.rows, questions.map(q => q.id)], [resume.controls ?? [], [...prompts.keys()].slice(0,MAX_CONTROLS)]]) {
      assert.ok(Array.isArray(rows) && rows.every(row => ids.includes(row.id)));
      assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
    }
  }
  return { key, conflicts, fake, source, resume };
}

class Budget {
  calls = 0; requests = 0; chars = 0; turns = new Set(); used = 0;
  priorTurns = 0; priorUsed = 0; chargesKnown = true;
  get reserved() { return this.priorTurns + this.turns.size; }
  restore(saved) {
    // Older single-segment checkpoints only stored scored rows. Reserve both
    // judgments per main question plus login and the two status checks.
    const rows = [...saved.rows, ...(saved.controls ?? [])];
    const attempted = rows.filter(row => row.score || row.order || row.calls?.length);
    const traces = attempted.reduce((n,row) => n + (row.calls?.length || (row.score ? 2 : 1)),0);
    const reserved = saved.reserved ?? attempted.length;
    const requests = saved.requests ?? traces;
    const calls = saved.calls ?? requests + 3;
    const used = saved.charges ?? 0;
    assert.ok([reserved,requests,calls,used].every(Number.isSafeInteger));
    assert.ok(reserved >= attempted.length && reserved <= MAX_CHARGES && used >= 0 && used <= reserved);
    assert.ok(requests >= traces && requests >= reserved && calls >= requests && calls <= MAX_CALLS);
    this.priorTurns = reserved;
    this.calls = calls;
    this.requests = requests;
    this.used = this.priorUsed = used;
    this.chargesKnown = saved.charges != null || !requests;
    this.chars = (saved.estimatedTokens ?? 0) * 2;
  }
  count(input) {
    // Reserve the closing quota check. Memory and knowledge share a billed turn.
    if (this.calls >= MAX_CALLS || (input && (this.calls >= MAX_CALLS-1 || !input.turnId ||
        (!this.turns.has(input.turnId) && this.reserved >= MAX_CHARGES)))) throw Error();
    this.calls++;
    if (input) { this.turns.add(input.turnId); this.requests++; this.chars += JSON.stringify(input).length; }
  }
  available(judgments = 2) { return this.calls + judgments + 1 <= MAX_CALLS && this.reserved < MAX_CHARGES; }
  counts(complete) {
    return { calls:this.calls, requests:this.requests, reserved:this.reserved,
      charges:this.chargesKnown && (complete || !this.requests) ? this.used : null, estimatedTokens:Math.ceil(this.chars/2) };
  }
}

async function measure(session, send, fixture, budget, result) {
  if (!testAccount(session?.account) || !session.token) throw Error();
  const {key, fake, source, resume} = fixture, rows = {};
  if (resume) {
    budget.restore(resume);
    result.rows = resume.rows.filter(row => row.score).map(row => ({...row,resumed:true}));
    result.controls = (resume.controls ?? []).filter(row => row.order).map(row => ({...row,resumed:true}));
  }
  const remaining = questions.length - result.rows.length;
  if (budget.reserved + remaining > MAX_CHARGES || budget.calls + 3 + 2 * remaining > MAX_CALLS) throw Error();
  let active, stopped = false, initial, failures = 0;
  async function request(endpoint, method, input, token, signal) {
    if (stopped || !(method === "GET" ? ["/api/account","/api/decisions/status"].includes(endpoint)
      : method === "POST" && /^\/api\/decisions\/(memory|knowledge)$/u.test(endpoint) && input.turnId === active.turn)) throw Error();
    budget.count(input);
    const candidates = input && (input.memories ?? input.notes);
    const trace = input && { kind: input.memories ? "memory" : "knowledge", ids: candidates.map(c=>c.id) };
    if (trace) active.calls.push(trace);
    // A judgment that times out or is refused is a result: the product falls back, and the row records why.
    let response;
    try { response = await send(endpoint,method,input,token,signal,active?.scoreItem); }
    catch (error) {
      if (!trace || !signal?.aborted || ++failures > 5) { stopped = true; throw Error(); }
      trace.failed = "timeout";
      throw error;
    }
    if (trace && response.status !== 200) {
      trace.failed = response.status;
      if (++failures > 5) { stopped = true; throw Error(); }
      return response;
    }
    try {
      if (response.status !== 200 || signal?.aborted) throw Error();
      const {json} = response;
      if (endpoint !== "/api/account") {
        const q = json.quota;
        if (q) {
          initial ??= q;
          if (!Number.isSafeInteger(q.used) || q.resetAt !== initial.resetAt || q.used < initial.used) throw Error();
          budget.used = Math.max(budget.used,budget.priorUsed + q.used-initial.used);
          if (budget.used - budget.priorUsed > budget.turns.size) throw Error();
        } else if (!input) throw Error();
      }
      if (trace) {
        trace.threshold = Number.isFinite(json.threshold) ? json.threshold : null;
        trace.scores = trace.ids.map(id=>Number.isFinite(json.probabilities?.[id]) ? json.probabilities[id] : null);
      }
      return response;
    } catch { stopped = true; throw Error(); }
  }
  const check = await request("/api/account","GET",undefined,session.token,AbortSignal.timeout(8000));
  if (!testAccount(check.json) || check.json.id !== session.account.id) throw Error();
  const client = new DecisionClient({ state:()=>({enabled:true}), token:()=>session.token, fetch:request });
  const start = await client.refreshStatus();
  if (!start?.available || !start.quota || start.quota.remaining < remaining) throw Error();
  const sum = list => list.reduce((a,b)=>Object.fromEntries(Object.keys(a).map(k=>[k,a[k]+b[k]])),score({},key,[]));
  async function ask(host,q,log) {
    host.ports.context.decisions = () => client;
    host.tools.invalidateContext();
    // Two judgments a turn. Stay well under the site's per-minute limit.
    if (session.token !== "mock") await new Promise(r=>setTimeout(r,3000));
    const turn = randomUUID(), begin = performance.now();
    active = { turn, calls: log.calls, scoreItem: session.token === "mock" ? host.scoreItem : undefined };
    const response = await host.tools.call("get_context",{task:q.task,...(q.recent ? {recent:q.recent}:{})},turn);
    log.ms = Math.round(performance.now()-begin);
    if (!response.ok || response.data.cached || !log.calls.length) throw Error();
    const {notes,memories,mode} = response.data;
    const items = [...notes.items.map(n=>({id:host.ids.get(n.vaultRelativePath),text:n.excerpt})),
      ...(memories?.items??[]).map(m=>({id:host.ids.get(m.id),text:m.excerpt??m.summary??""}))];
    log.selected = items.map(i=>i.id);
    log.judged = mode === "judged";
    if (stopped) throw Error();
    return {items,candidates:host.candidates.get(q.task)??[]};
  }
  await withHost(async host=>{
    for (const q of questions) {
      if (result.rows.some(row => row.id === q.id)) continue;
      if (!budget.available() || !client.ready()) throw Error();
      const log = {id:q.id,calls:[]};
      result.rows.push(log);
      rows[q.id] = await ask(host,q,log);
      log.score = score(rows,key,[q]);
      log.fake = fake.rows[q.id].items.map(i=>i.id);
      log.different = log.score.hit !== score(fake.rows,key,[q]).hit ||
        JSON.stringify([...log.selected].sort()) !== JSON.stringify([...log.fake].sort());
    }
  });
  const times = result.rows.map(i=>i.ms).sort((a,b)=>a-b);
  result.meanMs = Math.round(times.reduce((a,b)=>a+b)/times.length);
  result.p95Ms = times[Math.ceil(times.length*0.95)-1];
  result.groups = Object.fromEntries([...classes,"总计"].map(g=>[g,sum(result.rows.filter(i=>g==="总计"||questions.find(q=>q.id===i.id).group===g).map(i=>i.score))]));
  for (const [n,question] of [...prompts].slice(0,MAX_CONTROLS)) {
    if (result.controls.some(row => row.id === n)) continue;
    if (!budget.available(1) || !client.ready()) break;
    // A matched pair in the same judgment. Both pass production redaction.
    const line = source.get(n), tag = "样本"+n;
    const docs = [line,line.replace(/[:：]/u," 是 ")].map((content,i)=>({
      id:i?"paraphrase":"masked", aliases:[], path:"raw/"+tag+((i+result.controls.length)%2?"甲":"乙")+".md",content
    }));
    const log = {id:n,calls:[]};
    result.controls.push(log);
    await withHost(async host=>{
      host.access.memory = false;
      const row = await ask(host,{task:tag+" "+question+"？"},log);
      log.order = row.candidates;
      log.missed = log.judged && row.candidates.length===2 && log.selected.includes("paraphrase") && !log.selected.includes("masked");
    },docs,[]);
  }
  await client.refreshStatus();
  if (stopped) throw Error();
  result.complete = true;
}

async function checkGuards() {
  const b = new Budget();
  for (let i=0;i<55;i++) b.count({turnId:String(i)});
  assert.throws(()=>b.count({turnId:"extra"}));
  while (b.calls<160) b.count();
  assert.throws(()=>b.count());
  const last = new Budget();
  last.restore({rows:[],calls:157,requests:104,reserved:54});
  last.count({turnId:"last"});
  assert.throws(()=>last.count({turnId:"extra"}));
  last.count({turnId:"last"});
  last.count();
  assert.throws(()=>last.count());
  assert.equal(last.reserved,55);
  assert.equal(last.calls,160);
  console.log("PASS 新跑与续跑均拒绝第 56 个对话、第 161 次请求");

  const domain = "acceptance.echoink.invalid";
  const valid = {id:"ordinary", email:"ECHOINK-TEST-PRO@"+domain.toUpperCase()};
  assert.ok(testAccount(valid) && testAccount({id:"ordinary", email:"echoink-test-free@"+domain}));
  assert.ok(testAccount({id:"test-pro"}) && testAccount({id:"test-free"}));
  const invalid = [
    {id:"ordinary",email:"echoink-test-pro@outside.invalid"},
    {id:"ordinary",email:"echoink-test-free@"+domain+".outside.invalid"},
    {id:"ordinary",email:"echoink-test-pro-extra@"+domain},
    {id:"ordinary",email:"echoink-test-pro"},
    {id:"ordinary",email:"test-free@"+domain},
    {id:"echoink-test-pro"}
  ];
  for (const account of invalid) {
    const blocked = new Budget();
    await assert.rejects(measure({account,token:"mock"},assert.fail,{},blocked,{rows:[]}));
    assert.equal(blocked.calls,0);
  }
  for (const remote of [...invalid,{...valid,id:"different"}]) {
    const checked = new Budget();
    await assert.rejects(measure({account:valid,token:"mock"},async()=>({status:200,json:remote}),{},checked,{rows:[]}));
    assert.equal(checked.calls,1);
    assert.equal(checked.requests,0);
  }
  await assert.rejects(measure({account:valid,token:"mock"},async()=>({status:401}),{},new Budget(),{rows:[]}));
  console.log("PASS 专用账号双重核对，非指定域名、相似前缀、无域名及两端 ID 不一致均未进入判断");
}

export async function run(root, transport) {
  const result = {suite,judge,complete:false,rows:[],controls:[]}, budget = new Budget();
  if (!transport) {
    await checkGuards();
    const account = {id:"test-pro"}, turns = new Set();
    const missing = [];
    for (const file of ["labels-b.json","ab-t5.json","false-positives.tsv"]) {
      try { await access(path.join(root,file)); }
      catch (error) {
        if (error.code !== "ENOENT") throw error;
        missing.push(file);
      }
    }
    if (missing.length) {
      console.log("限额及账号拦截通过，真实请求 0。SKIP 离线回放，验收目录缺少",missing.join("、"));
      console.log("请在 ECHOINK_TEST_ROOT 指定的验收子目录放入同题集 QA 冻结的 B 卷和误遮清单，运行 replay --labels-b labels-b --save ab-t5 后重试。");
      return;
    }
    const mock = async (endpoint,method,input,_token,_signal,scoreItem)=>{
      if (input) turns.add(input.turnId);
      return {status:200,json:endpoint==="/api/account"?account:{available:true,
        quota:{limit:100,used:turns.size,remaining:100-turns.size,resetAt:"2099-01-01"},
        ...(input?{threshold:input.notes?0.65:0.9,probabilities:Object.fromEntries((input.notes??input.memories).map(i=>[i.id,scoreItem(input,i)]))}:{})}};
    };
    const fixture = await materials(root);
    await measure({account,token:"mock"},mock,{...fixture,resume:undefined},budget,result);
    assert.equal(budget.used,55);
    assert.equal(result.groups["总计"].hit,60);
    assert.ok(result.controls.length===5 && result.controls.every(i=>i.order.length===2 && i.calls[0].ids.length===2));
    console.log("离线模拟通过",suite,"50 + 5",budget.requests,"次判断，模拟扣次",budget.used,"真实请求 0");
    for (const [done,controls,calls] of [[46,0,95],[50,2,154]]) {
      turns.clear();
      const resumed = new Budget(), out = {rows:[],controls:[]};
      const resume = {rows:result.rows.slice(0,done),controls:result.controls.slice(0,controls),
        calls,requests:2*done+controls,reserved:done+controls,charges:done+controls};
      await measure({account,token:"mock"},mock,{...fixture,resume},resumed,out);
      assert.equal(out.rows.filter(row=>row.resumed).length,done);
      assert.equal(out.controls.filter(row=>row.resumed).length,controls);
      assert.equal(out.controls.length,5);
      assert.equal(turns.size,55-done-controls);
      assert.equal(resumed.reserved,55);
      assert.equal(resumed.used,55);
      assert.equal(resumed.requests,105);
      assert.equal(resumed.calls,calls+3+105-resume.requests);
      console.log("PASS 续跑主测",done,"已测对照",controls,"新增对话",turns.size,"整轮对照",out.controls.length,
        "累计对话",resumed.reserved,"累计请求",resumed.calls);
    }
    return;
  }
  let locked = false;
  try {
    const session = sessionFromPipe();
    if (!testAccount(session?.account) || !session.token) throw Error();
    const fixture = await materials(root);
    result.conflicts = fixture.conflicts;
    await writeFile(path.join(root,"live.lock"),suite,{flag:"wx",mode:0o600});
    locked = true;
    await measure(session,async (endpoint,method,input,token,signal)=>{
      const response = await transport("https://echoink.cn"+endpoint,{method,signal,redirect:"error",
        headers:{"Content-Type":"application/json","X-EchoInk-Client":"plugin",Authorization:"Bearer "+token},
        body:input && JSON.stringify(input)});
      return {status:response.status,json:response.ok ? await response.json() : null};
    },fixture,budget,result);
  } catch {
    console.error("真实回放已停止，请检查专用测试会话、题集、单轮锁及额度。");
    process.exitCode = 1;
  } finally {
    const counts = budget.counts(result.complete);
    if (locked) await writeFile(path.join(root,"live-results.json"),JSON.stringify({...result,...counts},null,2),{flag:"wx",mode:0o600});
    console.log(counts);
  }
}
