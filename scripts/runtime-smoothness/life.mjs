import { connect, delay } from './cdp.mjs';

const command = process.argv[2] ?? 'interactions';
if (!/\/测试仓库-Life性能-[^/]+验收$/.test(process.env.ECHOINK_PERF_VAULT ?? '') || !process.env.ECHOINK_PERF_PORT) {
  throw Error('Use a named Life performance Vault copy and its private debug port.');
}
const c = await connect();
const run = body => c.evaluate(`(async()=>{${body}})()`);
const selector = (base, text) => `[...document.querySelectorAll(${JSON.stringify(base)})].find(x=>x.textContent.trim()===${JSON.stringify(text)})`;
const modeSwitch = '.wb-mode-switch .echoink-life-segment, .wb-modules .echoink-life-segment';
const motion = '.echoink-life-writing .echoink-life-segment';
const age = '.echoink-life-age .echoink-life-segment';
const year = '.echoink-life-footprint .echoink-life-segment';
const view = "app.workspace.getLeavesOfType('codex-echoink-home')[0]?.view";
const scope = "app.plugins.plugins['codex-echoink']";

async function poll(body, seconds = 20) {
  const until = Date.now() + seconds * 1_000;
  do {
    const result = await run(body);
    if (result) return result;
    await delay(60);
  } while (Date.now() < until);
  throw Error('Life fixture or surface timed out: ' + body);
}

async function seed() {
  return run(`
    const p=${scope};
    if(!p||!app.workspace.layoutReady)throw Error('Plugin or Vault layout not ready');
    if(window.__lifeMeasure)return window.__lifeMeasure.fixture;
    p.settings.diaryOrganizerEnabled=false;
    p.hideEchoInkOnboardingWorkspaceCard?.();
    const fmt=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    const now=new Date(), today=fmt(now);
    const dates=Array.from({length:10},(_,i)=>fmt(new Date(now.getFullYear(),now.getMonth(),now.getDate()-i)));
    const rootDirs=app.vault.getRoot().children.filter(f=>/^批次\\d+$/.test(f.name));
    const dirs=(name)=>rootDirs.map(b=>b.path+'/'+name).filter(path=>app.vault.getAbstractFileByPath(path));
    const kb=p.settings.knowledgeBase;
    const bindings=kb.folderBindings??{schemaVersion:1,revision:1,migrationIssues:[],roles:{}};
    bindings.configured=true;
    for(const role of ['raw','wiki','projects','inbox','outputs','assets','journal','templates','archive']) bindings.roles[role]??={enabled:false,readPaths:[],writePath:null,allowedSubdirectories:[]};
    for(const [role,name] of [['wiki','知识库（wiki）'],['inbox','收件箱（inbox）']]){
      const readPaths=dirs(name);
      if(!readPaths.length)throw Error('Missing large Vault sample: '+name);
      Object.assign(bindings.roles[role],{enabled:true,readPaths,writePath:readPaths[0]});
    }
    kb.folderBindings=bindings;
    const svc=p.diaryOrganizer;
    if(!svc?.ports)throw Error('Diary organizer is not loaded');
    svc.ports.generateText=async()=>JSON.stringify({candidates:[]});
    svc.ports.decideDiary=undefined;
    const journal=svc.data.getJournalDirectory();
    let dir='';
    for(const part of journal.split('/').filter(Boolean)){dir=dir?dir+'/'+part:part;if(!app.vault.getAbstractFileByPath(dir))await app.vault.createFolder(dir);}
    const evidence=[];
    for(const [i,d] of dates.entries()){
      const name=(journal?journal+'/':'')+d+'.md';
      if(!app.vault.getAbstractFileByPath(name))await app.vault.create(name,'# '+d+'\\n\\n今日写作与跑步。 Journal note test.');
      evidence.push({id:'life-perf-'+i,date:d,path:name,life:{mood:{kind:['focus','calm','tired','joy'][i%4],quote:'今日写作与跑步。'},body:[{kind:'sleep',hours:7,quote:'睡足七小时。'},{kind:'exercise',activity:'跑步',quote:'今日跑步。'}]}});
    }
    svc.engine.getLifeEvidence=(from,to)=>evidence.filter(x=>x.date>=from&&x.date<=to);
    p.settings.diaryOrganizerEnabled=true;
    p.settings.workbenchLife={...p.settings.workbenchLife,birthDate:'1995-08-12',expectedAge:80,retirementAge:65,
      defaultMode:'work',days:[],sections:{followups:true,persona:true,writing:true,footprint:true,slices:true}};
    const store=p.getTodoStore();
    const oldTodos=(await store.readOnlySnapshot()).records;
    for(let i=0;i<3;i++)if(!oldTodos.some(x=>x.id==='life-perf-'+i))await store.addTodo({title:'验收事项 '+(i+1),project:'工作台',dueDate:today,id:'life-perf-'+i});
    const activity=p.homeActivity, realNow=activity.now;
    for(const e of evidence)for(const h of [9,20,21,22]){
      const ts=new Date(e.date+'T'+String(h).padStart(2,'0')+':15:00').getTime();
      if(ts<=now.getTime()){activity.now=()=>ts;activity.touch(e.path);}
    }
    activity.now=realNow;
    await activity.flush();
    const counts={reads:0,cachedReads:0,workbenchLoads:0,workbenchShells:0};
    const vault=app.vault;
    for(const [method,key] of [['read','reads'],['cachedRead','cachedReads']]){
      const original=vault[method].bind(vault);vault[method]=(...args)=>{counts[key]++;return original(...args);};
    }
    const long=[];
    const observer=new PerformanceObserver(list=>list.getEntries().forEach(e=>long.push({at:e.startTime,ms:e.duration,name:e.name})));
    observer.observe({entryTypes:['longtask']});
    const status={counts,long,observer,fixture:{files:vault.getMarkdownFiles().length,notesThisYear:vault.getMarkdownFiles().filter(f=>new Date(f.stat.ctime).getFullYear()===now.getFullYear()).length,
      inbox:vault.getMarkdownFiles().filter(f=>bindings.roles.inbox.readPaths.some(root=>f.path.startsWith(root+'/'))).length,
      wiki:vault.getMarkdownFiles().filter(f=>bindings.roles.wiki.readPaths.some(root=>f.path.startsWith(root+'/'))).length,realModelCalls:0}};
    window.__lifeMeasure=status;
    return status.fixture;
  `);
}

async function open() {
  return run(`const p=${scope};const t=performance.now();await p.activateHomeView({keepRightSidebar:true});
    const v=${view};if(v&&!v.performanceWrapped){
      v.performanceWrapped=true;
      const counts=__lifeMeasure.counts;
      const old=v.port.load.bind(v.port); if(!v.port.performanceWrapped){v.port.performanceWrapped=true;v.port.load=(...args)=>{counts.workbenchLoads++;return old(...args);};}
      const shell=v.renderShell.bind(v);v.renderShell=(...args)=>{counts.workbenchShells++;return shell(...args);};
    }
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    return {ms:performance.now()-t};`);
}
async function close() {
  await run(`for(const leaf of app.workspace.getLeavesOfType('codex-echoink-home'))leaf.detach();`);
}

async function click(expression) {
  const options = await run(`
    const e=${expression}; if(!e)throw Error('Missing interaction target');
    e.scrollIntoView({block:'nearest',inline:'nearest'});
    await new Promise(requestAnimationFrame);
    const r=e.getBoundingClientRect();
    if(r.height===0||r.width===0)throw Error('Interaction target hidden');
    const stats={};
    const press=()=>{stats.pressAt=performance.now();requestAnimationFrame(()=>{stats.pressMs=performance.now()-stats.pressAt;
      const style=getComputedStyle(e);
      stats.pressed=e.matches('[data-echoink-pressed="true"]')||e.matches(':active')&&(style.transform!=='none'||style.filter!=='none'||style.opacity!=='1');
      stats.pressStyle={transform:style.transform,filter:style.filter,opacity:style.opacity};});};
    const clicked=()=>{stats.clickAt=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>{stats.frameMs=performance.now()-stats.clickAt;}));};
    e.addEventListener('pointerdown',press,{once:true,capture:true});
    e.addEventListener('click',clicked,{once:true,capture:true});
    __lifeMeasure.interaction=stats;
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  `);
  await c.send('Input.dispatchMouseEvent',{type:'mousePressed',...options,button:'left',buttons:1,clickCount:1});
  await poll('return __lifeMeasure.interaction.pressMs!=null;',3);
  await c.send('Input.dispatchMouseEvent',{type:'mouseReleased',...options,button:'left',buttons:0,clickCount:1});
  return poll('return __lifeMeasure.interaction.frameMs!=null && __lifeMeasure.interaction;',5);
}

const controls = [
  ['作息与身体',selector(motion,'身体记录'),selector(motion,'写作节律')],
  ['人生刻度',selector(age,'感知曲线'),selector(age,'日历时间')],
  ['年度日记',selector(year,'日记'),selector(year,'全部')],
  ['年度待办',selector(year,'待办'),selector(year,'全部')],
  ['情绪日期',"document.querySelectorAll('.echoink-life-mood-cell')[10]","document.querySelectorAll('.echoink-life-mood-cell')[11]"],
  ['待跟进',"document.querySelector('.echoink-life-followup-toggle button')","document.querySelector('.echoink-life-followup-toggle button')"],
  ['重要日子',"document.querySelector('.echoink-life-important-days .wb-button')","document.querySelector('.echoink-life-important-days .wb-button')"],
];

async function recollect() {
  await c.send('HeapProfiler.collectGarbage');
  await delay(60);
  const [heap, dom] = await Promise.all([c.send('Runtime.getHeapUsage'),c.send('Memory.getDOMCounters')]);
  return {bytes:heap.usedSize,...dom};
}

try {
  await c.send('Emulation.setDeviceMetricsOverride',{width:1651,height:1680,deviceScaleFactor:1,mobile:false});
  const fixture = await seed();
  if (command === 'idle') {
    await open();
    await run(`${view}.setLifeMode('life');`);
    await poll(`return !!${view}?.lifeOverview?.activity.summary && document.querySelector('[data-life-slice=knowledge-base]')?.dataset.lifeSliceState==='ready';`,40);
    console.log('Life idle sampling window open');
    const cpu = () => run(`const w=${view}.weatherStage;return {cpu:process.cpuUsage(),now:performance.now(),visible:!document.hidden,focused:document.hasFocus(),
      dollIdle:w.idlePaused,dollPaused:w.motionPaused,idleAgeMs:performance.now()-w.lastActivityAt,animations:document.getAnimations().length};`);
    const a=await cpu();
    for(let i=0;i<61;i++)await delay(1000);
    const b=await cpu();
    const result={fixture,seconds:(b.now-a.now)/1000,cpuOneCorePct:((b.cpu.user-a.cpu.user)+(b.cpu.system-a.cpu.system))/1000/(b.now-a.now)*100,before:a,after:b};
    await c.write('life-idle.json',result);console.log(result);
  } else if (command === 'retention') {
    await close();
    for(let i=0;i<3;i++){await open();await run(`${view}.setLifeMode('life');`);await close();}
    await delay(1000);
    const result={fixture,curve:[await recollect()]};
    await run('__lifeMeasure.weakViews=[];');
    for(let i=0;i<20;i++){
      await open();
      await run(`const v=${view};v.setLifeMode('life');
        __lifeMeasure.weakViews.push(new WeakRef(v.lifeOverview),new WeakRef(v.lifeOverview.activity),new WeakRef(v.lifeOverview.slices));`);
      await close();
      if((i+1)%5===0){await delay(500);result.curve.push(await recollect());}
    }
    await delay(1000);
    result.settled=await recollect();
    result.liveLifeOwners=await run('const refs=__lifeMeasure.weakViews;delete __lifeMeasure.weakViews;return refs.filter(ref=>ref.deref()).length;');
    await c.write('life-retention.json',result);
    console.log(result);
  } else if (command === 'checks') {
    await close();
    await open();
    await click(selector(modeSwitch,'Life'));
    await poll(`return !!${view}?.lifeOverview?.activity.summary && document.querySelector('[data-life-slice=knowledge-base]')?.dataset.lifeSliceState==='ready';`,45);
    const result = {};
    result.minute = await run(`
      const v=${view}, dates=v.lifeOverview.datesView, root=v.lifeOverview.root;
      const observer=new MutationObserver(()=>{});
      observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true});
      const now=new Date();
      const ahead=new Date(now.getTime()+60*1000);
      const probe=new Date(now);probe.setHours(12,59,45,0);
      const hour=new Date(probe.getTime()+60*1000);
      const sample=date=>{dates.refreshClockText(date);return observer.takeRecords().map(m=>m.type);};
      const unchanged=sample(now), nextMinute=sample(ahead);
      sample(probe);
      const changed=sample(hour);
      observer.disconnect();dates.refreshClockText(now);
      return {unchanged,nextMinute,changed,cardStable:root===v.lifeOverview.root};
    `);
    await run(`window.__lifeTestWindow=require('@electron/remote').getCurrentWindow();void 0;`);
    const active = () => run(`
      const v=${view}, x=v.lifeOverview, a=x.activity, d=x.datesView, sl=x.slices;
      return {hidden:document.hidden,focused:document.hasFocus(), dates:d.active, minute:!!d.timer,
        meter:!!d.meterTimer, activity:a.active, slices:sl.active, summaryRunning:a.summaryLoading,
        knowledgeRunning:!!sl.knowledgeWork, playing:[...x.root.querySelectorAll('.echoink-life-segment-thumb')].flatMap(e=>e.getAnimations()).filter(a=>a.playState==='running').length};
    `);
    result.foreground=await active();
    try {
      await c.send('Emulation.setFocusEmulationEnabled',{enabled:false});
      await run('await __lifeTestWindow.blur();');
      await delay(500);
      result.blurred=await active();
      await run('await __lifeTestWindow.hide();');
      await delay(500);
      result.hidden=await active();
    } finally {
      await run('__lifeTestWindow.show();delete window.__lifeTestWindow;');
      await c.send('Emulation.setFocusEmulationEnabled',{enabled:true});
    }
    await delay(500);
    result.resume=await active();

    result.wrap=[];
    for(const width of [1651,1080,820]){
      await c.send('Emulation.setDeviceMetricsOverride',{width,height:1680,deviceScaleFactor:1,mobile:false});
      await run(`document.querySelector('.echoink-life-heat-footer').scrollIntoView({block:'center'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));`);
      const geometry=await run(`
        const root=document.querySelector('.echoink-life-year-stats'), rect=root.getBoundingClientRect();
        const rows={};
        for(const item of root.children){
          const box=item.getBoundingClientRect(), dot=item.querySelector('.echoink-life-year-dot')?.getBoundingClientRect();
          (rows[box.top]??=[]).push({text:item.textContent.replace(/^·/,''),startsAtEdge:Math.abs(box.left-rect.left)<1,dotVisible:!!dot&&dot.right>rect.left});
        }
        return {innerWidth,width:rect.width,rows:Object.values(rows)};
      `);
      result.wrap.push(geometry);
      await c.screenshot(`年度脚注-${width}`);
    }
    result.hourly=await run(`
      const p=${scope}, now=Date.now(), day=24*3600_000, limit=16_384;
      const fmt=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
      const paths=app.vault.getMarkdownFiles().map(f=>f.path).filter(f=>!f.split('/').some(segment=>segment.startsWith('.')));
      const touches=Array.from({length:limit},(_,i)=>{
        const offset=limit-1-i, d=new Date(now-Math.floor(offset*365/limit)*day);
        d.setHours((i*7)%24,0,0,0);
        if(d.getTime()>now)d.setHours(0);
        return {path:paths[i%paths.length],date:fmt(d),hour:d.getHours(),at:+d};
      });
      const bytes=JSON.stringify({version:1,startedAt:now-365*day,opened:[],events:[],touches});
      const adapter=app.vault.adapter;
      const file=adapter.getBasePath()+'/.obsidian/plugins/codex-echoink/hourly-perf-fixture.json';
      const fs=require('node:fs/promises');
      try{
        await fs.writeFile(file,bytes,{flag:'wx'});
        const samples=[];
        for(let i=0;i<5;i++){
          let start=performance.now();await fs.readFile(file,'utf8');const readMs=performance.now()-start;
          const service=new p.homeActivity.constructor(file,()=>now);
          start=performance.now();await service.initialize();const loadMs=performance.now()-start;
          start=performance.now();const count=service.snapshot().touches?.length;const projectionMs=performance.now()-start;
          samples.push({readMs,loadMs,projectionMs,count});await service.dispose();
        }
        return {days:365,bytes:new TextEncoder().encode(bytes).byteLength,limit,samples};
      }finally{await fs.unlink(file).catch(()=>{});}
    `);
    result.dispose = await run(`
      const v=${view}, x=v.lifeOverview, activity=${scope}.homeActivity, chart=x.activity.chart;
      const listenersBefore=activity.listeners.size, workspaceRefs=v.foreground.workspaceRefs.length;
      v.leaf.detach();
      await new Promise(r=>setTimeout(r,250));
      return {removed:!x.root.isConnected,listenersBefore,listenersAfter:activity.listeners.size,workspaceRefs,
        minute:!!x.datesView.timer,meter:!!x.datesView.meterTimer,navObserver:!!v.navObserver,
        chartKeyboard:!!chart.grid.onkeydown,chartFrame:chart.frame??null,cache:x.activity.wordCache.size,
        visibilityOwner:!!v.foreground,summaryPending:x.activity.summaryLoading,knowledgePending:!!x.slices.knowledgeWork};
    `);
    await c.write('life-checks.json',result);
    console.log(result);
    await close();
  } else {
    console.log({fixture});
    await close(); await delay(200);
    await run("__lifeMeasure.long.length=0;");
    const coldOpen=await open();
    await poll(`return !!${view}?.snapshot && !!${view}?.entries;`);
    await c.traceStart();
    const life=await click(selector(modeSwitch,'Life'));
    const start=life.clickAt;
    const milestones={};
    await run('delete __lifeMeasure.milestones;');
    await poll(`
      const v=${view}, x=v.lifeOverview;
      const get=(selector)=>document.querySelector(selector);
      const stamp=__lifeMeasure.milestones??={};
      if(get('.todo-heatmap-cell')&&stamp.heatmap===undefined)stamp.heatmap=performance.now();
      if(x.activity.summary&&stamp.words===undefined)stamp.words=performance.now();
      const data=get('[data-life-slice="knowledge-base"]');
      if(data?.dataset.lifeSliceState==='ready'&&stamp.knowledge===undefined)stamp.knowledge=performance.now();
      return stamp.heatmap!==undefined&&stamp.words!==undefined&&stamp.knowledge!==undefined;
    `,75);
    Object.assign(milestones,await run('return __lifeMeasure.milestones;'));
    Object.keys(milestones).forEach(k=>{milestones[k]-=start;});
    const firstTrace=await c.traceEnd('life-first');
    const main=firstTrace.traceEvents.find(e=>e.name==='thread_name'&&e.args?.name==='CrRendererMain' && firstTrace.traceEvents.some(x=>x.pid===e.pid&&x.tid===e.tid&&x.name==='EventDispatch'&&x.args?.data?.type==='click'));
    const renderTasks=firstTrace.traceEvents.filter(e=>e.name==='RunTask'&&e.ph==='X'&&(!main||e.pid===main.pid&&e.tid===main.tid));
    const maxTaskMs=Math.max(0,...renderTasks.map(e=>e.dur/1000));
    const runTasks=renderTasks.filter(e=>e.dur>50_000);
    const reverse = ['写作节律', '日历时间', '年度全部', '年度全部', '情绪另一天', '待跟进收起', '重要日子收起'];
    const cold=[];
    for(const [index,[name,enter,leave]] of controls.entries()){
      cold.push({name,...await click(enter)},{name:reverse[index],...await click(leave)});
    }
    cold.push({name:'返回工作',...await click(selector(modeSwitch,'工作'))});
    await click(selector(modeSwitch,'Life'));
    const hot=[];
    const snapshot=await run(`const v=${view};__lifeMeasure.shell=v.contentEl.querySelector('.wb-page');__lifeMeasure.work=v.contentEl.querySelector('.wb-overview');__lifeMeasure.life=v.contentEl.querySelector('.echoink-life-dashboard');return {...__lifeMeasure.counts};`);
    for(let i=0;i<3;i++){
      for(const [index,[name,enter,leave]] of controls.entries()){
        hot.push({name,...await click(enter)},{name:reverse[index],...await click(leave)});
      }
      hot.push({name:'返回工作',...await click(selector(modeSwitch,'工作'))});hot.push({name:'进入 Life',...await click(selector(modeSwitch,'Life'))});
    }
    const identity=await run(`const v=${view};return {shell:__lifeMeasure.shell===v.contentEl.querySelector('.wb-page'),work:__lifeMeasure.work===v.contentEl.querySelector('.wb-overview'),life:__lifeMeasure.life===v.contentEl.querySelector('.echoink-life-dashboard'),counts:{...__lifeMeasure.counts}};`);
    await run('delete __lifeMeasure.shell;delete __lifeMeasure.work;delete __lifeMeasure.life;');
    await close();await delay(450);
    const memory=[await recollect()];
    for(let i=0;i<20;i++){await open();await run(`${view}.setLifeMode('life');${view}.setLifeMode('work');`);await close();if((i+1)%5===0)memory.push(await recollect());}
    await open();await run(`${view}.setLifeMode('life');`);
    await delay(350);
    const toggleMemory=[await recollect()];
    for(let i=0;i<20;i++){await run(`${view}.setLifeMode('work');${view}.setLifeMode('life');await new Promise(requestAnimationFrame);`);if((i+1)%5===0)toggleMemory.push(await recollect());}
    await close();await delay(500);memory.push(await recollect());
    const result={fixture,coldOpen,life,cold,hot,milestones,maxTaskMs,runTasks:runTasks.map(e=>({ms:e.dur/1000,ts:e.ts})),snapshot,identity,memory,toggleMemory,longTasks:await run('return __lifeMeasure.long;')};
    await c.write('life-interactions.json',result);console.log({fixture,life,milestones,long:result.runTasks,memory});
  }
} finally {c.close();}
