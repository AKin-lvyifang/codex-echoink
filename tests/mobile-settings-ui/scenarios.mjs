import assert from "node:assert/strict";
import { createHost, answer } from "../mobile/host.mjs";
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const visible = node => !node.closest("[hidden],[inert]");
async function until(check, label) { const end = Date.now() + 5000; while (!check() && Date.now() < end) await tick(); assert.ok(check(), label); }
const buttons = root => [...root.querySelectorAll("button")].filter(visible);
function button(root, text) { const found = buttons(root).find(node => node.getAttribute("aria-label") === text || node.textContent.trim() === text || node.firstChild?.textContent?.trim() === text || node.querySelector('.ip-settings-name,.pd-settings-name,.echoink-theme-choice-title')?.textContent === text); assert.ok(found, `visible button ${text}`); return found; }
async function click(root, text) { button(root, text).click(); await tick(); await tick(); }
function field(win, root, label, value) { const node = [...root.querySelectorAll(`[aria-label="${label}"]`)].find(visible); assert.ok(node, label); node.value = value; node.dispatchEvent(new win.Event("input", { bubbles: true })); return node; }
function select(root, label) { const node = [...root.querySelectorAll("select")].find(node => visible(node) && node.getAttribute("aria-label") === label); assert.ok(node, `native select ${label}`); return node; }
function choose(win, node, value) { node.value = value; node.dispatchEvent(new win.Event("change", { bubbles: true })); }
export async function runMobileSettingsScenarios(api, win) {
 let passed = 0;
 for (const [tablet, width] of [[false,330],[false,390],[true,744],[true,1100]]) {
  api.Platform.isTablet = tablet;
  const memory = createHost(); memory.app.workspace.containerEl = win.document.body;
  win.document.documentElement.style.setProperty('--echoink-companion-theme', '1');
  const store = new api.MobileStore(memory.adapter, "plugin/mobile", `settings-${tablet}`); await store.load();
  const provider = api.mobileProvider("deepseek"); Object.assign(provider,{apiKey:"synthetic-test-only",models:[api.mobileModel("deepseek-chat")],defaultModelId:"deepseek-chat"});
  const settings = api.loadMobileSettings({apiProviders:[provider],activeApiProviderId:provider.id,defaultModel:provider.defaultModelId});
  const requests=[];
  let openCodeGoFailure;
  const request = async req => {
    requests.push(req.method);
    if (req.method === 'GET') return {status:200,json:{data:[{id:'verified-model',name:'Verified model',supports_tool_calling:true,context_window:128000,max_output_tokens:8192}]}};
    if (new URL(req.url).hostname === 'opencode.ai' && openCodeGoFailure) return openCodeGoFailure;
    return answer('openai-completions','OK');
  };
  const runtime = new api.MobileRuntime(memory.app,store,()=>settings,request); await runtime.initialize();
  const plugin = new api.EchoInkMobilePlugin(memory.app,{id:'codex-echoink',version:'M7 test'});
  const syntheticProAccess={...api.createUnavailableAccountAdapter(),checkCapability:()=>true,requireCapability(){},subscribe:()=>()=>{}};
  const appearance=new api.EchoInkAppearance(memory.app,()=>settings.colorTheme,()=>syntheticProAccess); appearance.applyToDocument(win.document);
  Object.assign(plugin,{store,runtime,settings,modelRequest:request,appearance,accountService:syntheticProAccess,registerEvent(){}}); let failSave=false; const saved=[];
  plugin.saveData = async value => { if(failSave) throw new Error('测试保存失败'); saved.push(structuredClone(value)); };
  plugin.services = new api.MobileServices(plugin,'plugin/mobile'); await plugin.services.initialize();
  const chat=win.document.createElement('main'),home=win.document.createElement('main'),central=win.document.createElement('main');
  for(const node of [chat,home,central]) { node.getBoundingClientRect=()=>({width,height:800,top:0,bottom:800,left:0,right:width}); win.document.body.append(node); }
  const fixture=api.mobileWorkspaceFixture(plugin,{chat,home,settings:central},tablet);
  const root = tablet ? central : chat;
  const test = async (label,run) => { await run(); console.log(`ok ${++passed} - ${tablet?'iPad':'iPhone'} ${width}px ${label}`); };
  const openCategory = async label => {
   await plugin.showPage('settings');
   for(let level=0; level<5 && !buttons(root).some(node=>node.textContent.trim()===label||node.querySelector('.ip-settings-name,.pd-settings-name')?.textContent===label);level++) {
    const back=[...root.querySelectorAll('[aria-label="返回"],[aria-label="Back"]')].find(visible); assert.ok(back,`return to settings categories for ${label}`);
    back.click();await tick();await tick();
   }
   await click(root,label);
  };
  try {
   await plugin.open();
   await test('independent settings categories and native central reuse',async()=>{
    await plugin.showPage('settings'); await plugin.showPage('settings');
    const text=root.textContent;
    for(const name of ['通用','模型','Agent','记忆','能力','模块','账号与会员']) assert.ok(text.includes(name),name);
    if(tablet) assert.equal(fixture.leaves.filter(leaf=>leaf.view.getViewType()==='echoink-ipad-settings-shell').length,1);
    assert.ok(!root.querySelector('.em-sidebar'),'old eight-group sidebar is not the formal settings root');
   });
   if (!tablet && width === 390) await test('Life edits the profile, restores failed writes and controls automatic journaling', async () => {
    const original = runtime.life;
    const state = { settings: { ...settings.workbenchLife, birthDate: '1990-01-01', retirementAge: 62 },
     watch: { state: 'locked' }, autoDiaryEnabled: true, isAutoDiaryWriter: false, isXiaoecho: true, modelAvailable: true };
    let fail = false;
    const save = change => { if (fail) throw new Error('test write failure'); Object.assign(state, change); };
    runtime.life = {
     read: async () => structuredClone(state),
     saveLifeSettings: async next => save({ settings: next }),
     setAutoDiary: async enabled => save({ autoDiaryEnabled: enabled, isAutoDiaryWriter: enabled }),
     setWatch: async on => save({ settings: { ...state.settings, watchEnabled: on } }),
     useThisDeviceForAutoDiary: async () => save({ isAutoDiaryWriter: true })
    };
    const content = () => root.querySelector('[data-page-id="iphone-settings-life"]');
    const toggle = () => content().querySelector('[role="switch"]');
    const change = async (name, value) => {
     const node = field(win, content(), name, value); choose(win, node, value); await tick(); return node.value;
    };
    try {
     await click(root, 'Life');
     assert.deepEqual([...content().querySelectorAll('h2')].map(n => n.textContent), ['人生刻度', '自动日记']);
     assert.match(content().textContent, /小 echo 会消耗点数。/);
     await change('出生日期', '1991-02-03'); assert.equal(state.settings.birthDate, '1991-02-03');
     await change('退休年龄', ''); assert.equal(state.settings.retirementAge, null);
     assert.equal(await change('预计年龄', '151'), '80'); assert.match(content().textContent, /预计年龄请输入 2 到 150 岁/);
     await change('预计年龄', '86'); assert.equal(state.settings.expectedAge, 86);
     fail = true;
     assert.equal(await change('出生日期', '1992-05-06'), '1991-02-03'); assert.match(content().textContent, /Life 设置未能保存/);
     await click(content(), '改由本机补写'); assert.equal(state.isAutoDiaryWriter, false); assert.match(content().textContent, /自动日记设置未能保存/);
     toggle().click(); await tick(); assert.equal(toggle().checked, true);
     fail = false;
     await click(content(), '改由本机补写'); assert.ok(state.isAutoDiaryWriter); assert.match(content().textContent, /由本机整理/);
     toggle().click(); await tick(); assert.equal(state.autoDiaryEnabled, false); assert.doesNotMatch(content().textContent, /写入设备/);
     toggle().click(); await tick(); assert.equal(state.autoDiaryEnabled, true);
     await click(root, '返回'); state.modelAvailable = false; await click(root, 'Life');
     assert.match(content().textContent, /没有可用模型。/); assert.ok(button(content(), '配置模型'));
     toggle().click(); await tick(); assert.equal(state.autoDiaryEnabled, false); assert.ok(toggle().disabled);
     await click(root, '返回');
     state.modelAvailable = true; state.watch.state = 'disabled'; await click(root, 'Life');
     const picks = () => content().querySelector('[aria-label="启用每天挑选新闻"]');
     assert.deepEqual([...content().querySelectorAll('h2')].map(n => n.textContent), ['人生刻度', '自动日记', '今日关注']);
     assert.match(content().textContent, /近期笔记标题和标签、对话主题和个人画像.*小 echo 会消耗点数/);
     assert.equal(picks().checked, false);
     picks().click(); assert.ok(picks().disabled); await tick(); assert.ok(state.settings.watchEnabled);
     await click(root, '返回'); await click(root, 'Life'); assert.ok(picks().checked);
     fail = true; picks().click(); await tick(); assert.ok(picks().checked); assert.ok(!picks().disabled);
     assert.match(content().textContent, /今日关注设置未能保存/);
     fail = false; await click(root, '返回'); state.modelAvailable = false; await click(root, 'Life');
     assert.ok(picks().checked && !picks().disabled);
     picks().click(); await tick(); assert.ok(!state.settings.watchEnabled && !picks().checked && picks().disabled);
     await click(root, '返回'); await click(root, 'Life'); assert.ok(!picks().checked);
     await click(root, '返回');
    } finally { runtime.life = original; }
   });
   await test('palette has a shared track and start switch persists with rollback',async()=>{
    if(!root.querySelector('[aria-label="启动时打开工作台"]')) await click(root,'通用');
    const toggle=[...root.querySelectorAll('[role="switch"]')].find(node=>visible(node)&&node.getAttribute('aria-label')==='启动时打开工作台'); assert.ok(toggle); assert.equal(toggle.type,'checkbox');
    toggle.checked=true;toggle.dispatchEvent(new win.Event('change',{bubbles:true})); await until(()=>settings.autoOpenHome===true && saved.at(-1)?.autoOpenHome===true,'start saved');
    failSave=true;toggle.checked=false;toggle.dispatchEvent(new win.Event('change',{bubbles:true})); await tick();await tick();await tick(); assert.equal(settings.autoOpenHome,true,'failed save restores value');assert.equal(toggle.checked,true,'failed save restores visible switch');failSave=false;
    win.document.documentElement.style.removeProperty('--echoink-companion-theme'); plugin.applyAppearanceTheme(win.document); await tick();
    const hostBefore=settings.colorTheme,hostSaves=saved.length; await click(root,'荧光笔记');
    assert.equal(settings.colorTheme,hostBefore); assert.equal(saved.length,hostSaves); assert.equal(win.document.body.dataset.echoinkTheme,'host');
    assert.equal(button(root,'荧光笔记').getAttribute('aria-disabled'),'true');
    win.document.documentElement.style.setProperty('--echoink-companion-theme','1'); plugin.applyAppearanceTheme(win.document); await tick();
    for (const [label, value] of [['极简黑白','minimal'],['荧光笔记','highlighter'],['黄白宣言','manifesto']]) {
     await click(root,label); assert.equal(settings.colorTheme,value); assert.equal(win.document.body.dataset.echoinkTheme,value);
     assert.equal(button(root,label).getAttribute('aria-pressed'),'true');
    }
    failSave=true; await click(root,'荧光笔记'); await tick(); await tick(); assert.equal(settings.colorTheme,'manifesto','palette save failure restores previous appearance'); failSave=false;
    const beforeLocked=saved.length;syntheticProAccess.checkCapability=()=>false;await click(root,'荧光笔记');
    assert.equal(settings.colorTheme,'manifesto','unentitled choice cannot change the palette');assert.equal(saved.length,beforeLocked,'unentitled choice does not save');syntheticProAccess.checkCapability=()=>true;
    const selected=button(root,'黄白宣言');assert.ok(selected.parentElement.querySelector('button'),'segmented choices share a parent track');
   });
   await test('startup behavior consumes saved setting and does not start a task',async()=>{
    let callback,opened=0;memory.app.workspace.onLayoutReady=fn=>{callback=fn;};
    const navigation=tablet?plugin.ipadNavigation:plugin.iphoneNavigation;const method=tablet?'openHome':'open';const original=navigation[method];navigation[method]=async()=>{opened++;};
    plugin.registerStartupWorkbench();settings.autoOpenHome=false;callback();await tick();assert.equal(opened,0);
    settings.autoOpenHome=true;callback();await tick();assert.equal(opened,1);navigation[method]=original;assert.equal(requests.length,0);
   });
   await test('language uses an inline native select with save rollback and no extra page',async()=>{
    const language=select(root,'界面语言');assert.equal(language.closest('button'),null,'native select is not nested in an action row');
    assert.deepEqual([...language.options].map(option=>[option.value,option.textContent]),[['zh-CN','简体中文'],['en','English']]);
    const saveData=plugin.saveData,before=saved.length;let release;const pending=new Promise(resolve=>{release=resolve;});
    plugin.saveData=async value=>{await pending;await saveData(value);};
    choose(win,language,'en');assert.equal(language.disabled,true,'saving disables the native picker');
    choose(win,language,'zh-CN');assert.equal(language.value,'en','duplicate change restores the in-flight value');
    release();await until(()=>saved.length===before+1&&!select(root,'Interface language').disabled,'language saved and refreshed');plugin.saveData=saveData;
    assert.equal(settings.settingsLanguage,'en');assert.equal(saved.at(-1).settingsLanguage,'en');
    assert.equal(root.querySelector('[data-page-id$="-language"]'),null,'language selection does not push a page');
    failSave=true;choose(win,select(root,'Interface language'),'zh-CN');
    await until(()=>settings.settingsLanguage==='en'&&!select(root,'Interface language').disabled,'failed language save restores the previous value');
    assert.equal(select(root,'Interface language').value,'en');failSave=false;
    choose(win,select(root,'Interface language'),'zh-CN');await until(()=>saved.at(-1)?.settingsLanguage==='zh-CN'&&!select(root,'界面语言').disabled,'language returns to Chinese');
   });
   await test('module and memory switches persist real state without deleting history',async()=>{
    await openCategory('模块');const disabled=[...root.querySelectorAll('[role="switch"]')].find(n=>visible(n)&&n.getAttribute('aria-label')==='启用待办');assert.ok(disabled,'module switch');
    const count=store.state.sessions.length;disabled.checked=false;disabled.dispatchEvent(new win.Event('change',{bubbles:true}));await until(()=>settings.mobileUi.moduleEnabled?.todos===false,'module disabled saved');assert.equal(store.state.sessions.length,count,'module toggle preserves tasks');
    disabled.checked=true;disabled.dispatchEvent(new win.Event('change',{bubbles:true}));await until(()=>settings.mobileUi.moduleEnabled?.todos===true,'module reenabled saved');
    await openCategory('记忆');const memorySwitch=[...root.querySelectorAll('[role="switch"]')].find(n=>visible(n)&&n.getAttribute('aria-label')==='长期记忆');assert.ok(memorySwitch);const memories=store.state.memories.length;memorySwitch.checked=false;memorySwitch.dispatchEvent(new win.Event('change',{bubbles:true}));await until(()=>store.state.memoryEnabled===false,'memory disabled via real writer');assert.equal(store.state.memories.length,memories,'memory switch preserves records');memorySwitch.checked=true;memorySwitch.dispatchEvent(new win.Event('change',{bubbles:true}));await until(()=>store.state.memoryEnabled===true,'memory reenabled');
   });
   await test('module owners select inline and preserve version checks, failures and identity refresh',async()=>{
    const agents=plugin.services.agents,snapshot=await agents.snapshot(),name='负责复杂研究与资料归档工作的助理';
    await agents.createAgent({id:'research',name,avatar:{kind:'preset',presetId:'lin'},position:'合成测试负责人',styleId:'analysis',capabilityIds:['knowledge']},snapshot.version);
    await plugin.services.refreshAgentIdentity();await openCategory('Agent');
    const owner=()=>[...root.querySelectorAll('select[data-module-owner="knowledge-base"]')].find(visible);
    await until(()=>owner()?.options.length===4&&!owner().matches(':disabled'),'fresh owner snapshot loaded');
    const mainGroup=[...root.querySelectorAll('[data-agent-group="main"]')].find(visible),roleGroup=[...root.querySelectorAll('[data-agent-group="role"]')].find(visible);
    assert.ok(mainGroup&&roleGroup,'both device settings render main/role edit entry groups');
    assert.equal(mainGroup.querySelectorAll('button').length,1,'only the main Agent is in the main edit group');
    assert.match(mainGroup.textContent,/总助/u);assert.match(roleGroup.textContent,/通才/u);assert.ok(roleGroup.textContent.includes(name));
    assert.equal([...root.querySelectorAll('select[data-module-owner]')].filter(visible).length,7);
    assert.equal(owner().closest('button'),null);assert.deepEqual([...owner().options].map(option=>option.textContent),[settings.agentRegistry.moduleOwners['knowledge-base'] ? '不指定' : '未指定','通才',name,'新建 Agent…']);
    const initialAvatar=owner().parentElement.querySelector('img')?.getAttribute('src'),setOwner=agents.setOwner.bind(agents),refresh=plugin.services.refreshAgentIdentity.bind(plugin.services),calls=[];let identityRefreshes=0;
    agents.setOwner=async(...args)=>{calls.push(args);return setOwner(...args);};plugin.services.refreshAgentIdentity=async()=>{identityRefreshes++;await refresh();};
    const saveData=plugin.saveData;let release;const pending=new Promise(resolve=>{release=resolve;});plugin.saveData=async value=>{await pending;await saveData(value);};
    choose(win,owner(),'research');assert.equal(owner().matches(':disabled'),true,'saving disables owner selection');choose(win,owner(),'generalist');release();
    await until(()=>settings.agentRegistry.moduleOwners['knowledge-base']==='research'&&owner()?.value==='research'&&!owner().matches(':disabled'),'owner saved and redrawn');plugin.saveData=saveData;
    assert.equal(calls.length,1,'duplicate changes do not submit again');assert.equal(identityRefreshes,1,'saved owner refreshes identity');
    assert.notEqual(owner().parentElement.querySelector('img')?.getAttribute('src'),initialAvatar,'selected avatar follows saved owner');
    assert.equal(root.querySelector('[data-page-id*="settings-owner-"]'),null,'owner selection does not push a page');
    failSave=true;choose(win,owner(),'generalist');await until(()=>owner()?.value==='research'&&!owner().matches(':disabled'),'failed owner save restores selected owner');failSave=false;
    assert.equal(settings.agentRegistry.moduleOwners['knowledge-base'],'research');assert.ok([...root.querySelectorAll('[role="alert"]')].some(node=>visible(node)&&node.textContent.trim()),'failed save remains visible');
    const latest=await agents.snapshot();await agents.update(registry=>{registry.agents.find(agent=>agent.id==='research').name='更新后的真实负责人';registry.moduleOwners['knowledge-base']='generalist';},latest.version);
    choose(win,owner(),'generalist');await until(()=>owner()?.value==='generalist'&&[...owner().options].some(option=>option.textContent==='更新后的真实负责人')&&!owner().matches(':disabled'),'conflict refreshes owner and candidates');
    assert.equal(settings.agentRegistry.moduleOwners['knowledge-base'],'generalist','stale choice does not overwrite newer owner');assert.ok(root.textContent.includes('Agent 配置已变化'));
    const retryVersion=(await agents.snapshot()).version;choose(win,owner(),'research');await until(()=>settings.agentRegistry.moduleOwners['knowledge-base']==='research'&&owner()?.value==='research'&&!owner().matches(':disabled'),'explicit choice after conflict uses refreshed version');
    assert.equal(calls.at(-1)[2],retryVersion,'retry uses the refreshed snapshot version');
    agents.setOwner=setOwner;plugin.services.refreshAgentIdentity=refresh;
   });
   await test('assistant editor has only identity/persona/approval and creates no task',async()=>{
    await openCategory('Agent');const count=store.state.sessions.length,req=requests.length;await click(root,'总助');
    const form=[...root.querySelectorAll('.ip-agent-form,.pd-agent-form')].find(visible);assert.ok(form);
    await until(()=>form.querySelector('[aria-label="人格正文"]'),'assistant form loaded');
    assert.equal(form.querySelector('[aria-label="职位"]'),null);assert.equal(form.querySelector('[aria-label="一句话简介"]'),null);
    assert.equal(form.querySelector('[class$="agent-module-grid"]'),null);assert.equal(form.querySelector('[class$="agent-capabilities"]'),null);
    assert.equal(form.querySelectorAll('input[type="radio"]').length,2,'shared desktop approval preference remains editable');
    await click(root,'取消');assert.equal(store.state.sessions.length,count);assert.equal(requests.length,req);
   });
   await test('new-for-module prechecks and locks ability, returns without model, and deletion leaves module empty',async()=>{
    await openCategory('Agent');const count=store.state.sessions.length,req=requests.length;
    choose(win,select(root,'PDF 精读'),'__new_agent__');
    await until(()=>[...root.querySelectorAll('.ip-agent-form,.pd-agent-form')].some(visible),'module creation opens');
    const form=[...root.querySelectorAll('.ip-agent-form,.pd-agent-form')].find(visible);
    await until(()=>form.querySelector('input[type="text"]'),'creation ready');
    // 2026-11-25: module tools are built into every non-expert Agent, so the form no longer lists or locks them.
    const moduleCheck=form.querySelector('[class$="agent-module-grid"] input[data-module-id="pdf-reading"]'),cap=form.querySelector('[class$="agent-capabilities"] input[aria-label="PDF 精读"]');
    assert.equal(moduleCheck.checked,true);assert.equal(cap,null);assert.equal(button(root,'创建').disabled,true);
    assert.equal(form.querySelector('[class$="agent-avatar-expanded"]').hidden,true,'avatars start collapsed');await click(root,'更换');assert.equal(form.querySelectorAll('[class$="avatar-picker"] button').length,15);
    const name='模块验收员工'+width;field(win,form,'名字',name);field(win,form,'一句话简介','只写这一轮的验收资料');
    field(win,form,'人格正文','𠮷'.repeat(4002));assert.equal([...form.querySelector('[aria-label="人格正文"]').value].length,4002);
    assert.equal(button(root,'创建').disabled,true);
    field(win,form,'人格正文','𠮷'.repeat(4000));
    await click(root,'创建');await until(()=>[...root.querySelectorAll('select[data-module-owner="pdf-reading"]')].some(n=>visible(n)&&n.selectedOptions[0]?.textContent===name),'creation returns to owners');
    const employee=settings.agentRegistry.agents.find(a=>a.name===name);assert.ok(employee);assert.ok(employee.capabilityIds.includes('pdf-reading'));assert.equal([...employee.persona].length,4000);
    assert.equal(settings.agentRegistry.moduleOwners['pdf-reading'],employee.id);assert.equal(store.state.sessions.length,count);assert.equal(requests.length,req);
    await click(root,name);await until(()=>[...root.querySelectorAll('.ip-agent-form,.pd-agent-form')].some(visible),'new employee editor opens');await click(root,'删除 Agent');
    assert.ok(settings.agentRegistry.agents.some(a=>a.id===employee.id),'first click only asks inline');await click(root,'删除并交通才');
    await until(()=>!settings.agentRegistry.agents.some(a=>a.id===employee.id),'real removal saves');assert.equal(settings.agentRegistry.moduleOwners['pdf-reading'],'');assert.equal(store.state.sessions.length,count);assert.equal(requests.length,req);
   });
   await test('default model continues to open its selection page without repeated scope copy',async()=>{
    await openCategory('模型');
    await click(root,'deepseek-chat');assert.equal(button(root,'deepseek-chat').closest('[data-page-id]')?.dataset.pageId,tablet?'ipad-model-default':'iphone-settings-default-model','default model keeps its own page');
    await click(root,'返回');
   });
   await test('OpenCode Go test-and-save explains subscription and allowance without persisting the draft',async()=>{
    await plugin.showPage('providers'); await click(root,'添加模型服务'); await click(root,'OpenCode Go');
    const key = 'synthetic-never-real-opencode-key';
    const input = field(win,root,'API Key',key);
    await click(root,'获取模型');
    await until(()=>root.textContent.includes('Verified model'),'Go model is available');
    const model = [...root.querySelectorAll('input[type="checkbox"]')].find(node=>visible(node)&&node.closest('label')?.textContent.includes('Verified model'));
    assert.ok(model);
    if (!model.checked) {
      model.checked = true;
      model.dispatchEvent(new win.Event('change',{bubbles:true}));
    }
    const before = JSON.stringify(settings.apiProviders), saves = saved.length;
    for (const [status, type, expected] of [[403,'EntitlementError','未开通该模型服务的套餐'],[429,'GoUsageLimitError','套餐额度已用完']]) {
      openCodeGoFailure = {status,json:{type:'error',error:{type,message:`raw upstream diagnostic ${key}`}}};
      const posts = requests.filter(method=>method==='POST').length;
      await click(root,'测试并保存');
      await until(()=>root.textContent.includes(expected),`OpenCode Go shows the explanation for ${status}`);
      assert.equal(requests.filter(method=>method==='POST').length,posts+1);
      assert.equal(input.value,key);
      assert.doesNotMatch(root.textContent,/raw upstream diagnostic|synthetic-never-real-opencode-key/u);
      assert.equal(JSON.stringify(settings.apiProviders),before);
      assert.equal(saved.length,saves);
    }
    openCodeGoFailure = undefined;
    await click(root,'取消');
    if (tablet) await click(root,'放弃修改');
    await click(root,'返回');
   });
   await test('model form parameters and return preserve the exact connection draft',async()=>{
    await plugin.showPage('providers');await click(root,'添加模型服务');await click(root,'DeepSeek');
    assert.equal(button(root,'测试并保存').disabled,true,'preset metadata is not a fetched model list');await click(root,'参数');await click(root,'返回');assert.equal(button(root,'测试并保存').disabled,true,'opening parameters is not manual model admission');await click(root,'取消');await click(root,'自定义服务');
    field(win,root,'连接名称','M7 UI 合成服务');field(win,root,'API Key','synthetic-never-real');
    const count = requests.length;
    field(win,root,'接口地址','http://');
    await click(root,'获取模型');
    assert.match(root.textContent, /接口地址无效.*HTTP 或 HTTPS/u);
    assert.equal(requests.length, count);
    for (const [url, warn] of [
      ['http://models.invalid/v1', true], ['http://localhost:8080', false],
      ['http://192.168.1.20/v1', false], ['http://203.0.113.5/v1', true],
      ['https://models.invalid/v1', false], ['http://models.invalid/v1', true]
    ]) {
      const endpoint = field(win,root,'接口地址',url);
      assert.equal(endpoint.parentElement.textContent.includes('明文传输'), warn, url);
    }
    const before=field(win,root,'API Key','synthetic-never-real');await click(root,'参数');
    assert.ok(root.textContent.includes('手动添加 Model ID'),'empty custom service offers manual model, without fabricated metadata');await click(root,'返回');
    const after=[...root.querySelectorAll('[aria-label="API Key"]')].find(visible);assert.equal(after,before);assert.equal(after.value,'synthetic-never-real');assert.equal(settings.apiProviders.length,1);
   });
   await test('fetch select test save and readback use the real model service',async()=>{
    await click(root,'获取模型');await until(()=>root.textContent.includes('Verified model'),'fetched option');
    const checkbox=[...root.querySelectorAll('input[type="checkbox"]')].find(n=>visible(n)&&n.closest('label')?.textContent.includes('Verified model'));assert.ok(checkbox,'fetched model checkbox');if(!checkbox.checked){checkbox.checked=true;checkbox.dispatchEvent(new win.Event('change',{bubbles:true}));}
    await click(root,'测试并保存');await until(()=>settings.apiProviders.length===2,'service saved');
    assert.equal(settings.apiProviders.find(p=>p.name==='M7 UI 合成服务').models[0].id,'verified-model');assert.ok(requests.includes('GET')&&requests.includes('POST'));
    assert.equal(saved.at(-1).apiProviders.find(p=>p.name==='M7 UI 合成服务').baseUrl, 'http://models.invalid/v1');
    await until(()=>buttons(root).some(node=>node.querySelector('.ip-settings-name,.pd-settings-name')?.textContent==='M7 UI 合成服务'),'successful save returns to service list');
   });
   await test('English appearance names remain available in the narrow/wide settings shell',async()=>{
    settings.settingsLanguage='en';await plugin.saveSettings();await openCategory('General');
    for(const name of ['Minimal','Highlighter','Manifesto']) assert.ok(button(root,name));
   });
  } finally { appearance.dispose(); await fixture.dispose();await runtime.shutdown('plugin_disabled');runtime.dispose();await plugin.services.dispose();chat.remove();home.remove();central.remove(); }
 }
 console.log(`Mobile settings UI: ${passed} passed (DOM and Provider fixtures, not native devices)`);
}
