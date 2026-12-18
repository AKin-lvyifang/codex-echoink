// Local status page served by the loopback MCP server. Plain DOM only: no framework,
// no external requests, every API string is inserted as text. The CSP allows only
// this nonce, so the markup carries no inline style attributes.
// The client script below must not contain backticks or "${"; backslashes must be doubled.
export function dashboardPage(nonce: string) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>外挂记忆 · EchoInk</title>
<style nonce="${nonce}">${STYLE}</style></head><body><main id="app" aria-live="polite"></main><div class="toast" id="toast" role="status"></div>
<script nonce="${nonce}">${SCRIPT}</script></body></html>`;
}

const STYLE = `
:root{color-scheme:light;--bg:#ffffff;--ink:#18181b;--secondary:#52525b;--muted:#71717a;--line:#e4e4e7;--soft:#f4f4f5;--accent:#18181b;--on-accent:#ffffff;--warn:#9c6b1e;--err:#b42318;
font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Helvetica Neue",sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#0f0f11;--ink:#fafafa;--secondary:#a1a1aa;--muted:#a1a1aa;--line:#27272a;--soft:#27272a;--accent:#fafafa;--on-accent:#18181b;--warn:#d9a75a;--err:#f97066}}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);overflow-x:hidden}
button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer;text-align:left}
button:focus-visible{outline:none;background:var(--soft)}
input{font:inherit;color:inherit}
svg{width:15px;height:15px;stroke-width:1.7;flex:none;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round}
h1,h2,p{margin:0}
[hidden]{display:none!important}
.page{max-width:760px;margin:0 auto;padding:26px 24px 48px}
.top{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 12px;margin-bottom:6px}
.top h1{font-size:22px;font-weight:600}
.ver{color:var(--secondary);font-variant-numeric:tabular-nums}
.facts{display:flex;flex-wrap:wrap;gap:2px 16px;color:var(--secondary);font-size:12px;margin-bottom:18px}
.facts span{display:inline-flex;align-items:center;gap:5px}.facts svg{width:13px;height:13px}
.facts .off{color:var(--warn)}
.tabs{display:flex;gap:20px;border-bottom:1px solid var(--line);margin-bottom:20px;overflow-x:auto;scrollbar-width:none}
.tabs button{padding:7px 0 8px;color:var(--secondary);white-space:nowrap;border-bottom:2px solid transparent;margin-bottom:-1px}
.tabs button:hover{color:var(--ink)}
.tabs button.on{color:var(--ink);font-weight:600;border-bottom-color:var(--accent)}
.tabs button:focus-visible{background:none;color:var(--ink)}
.tabs .n{font-size:11px;color:var(--muted);font-weight:400;margin-left:4px;font-variant-numeric:tabular-nums}
.tabs .n.warn{color:var(--warn)}
.grp{margin-bottom:26px}
.grp-h{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;margin-bottom:8px;min-height:26px}
.grp-h h2{font-size:13px;font-weight:600}
.sum{color:var(--secondary);font-size:12px;font-variant-numeric:tabular-nums}
.rows{border:1px solid var(--line);border-radius:12px;overflow:hidden}
.row+.row{border-top:1px solid var(--line)}
.row-h{display:flex;align-items:center;gap:12px;padding:10px 14px;width:100%;min-width:0}
.row-h.top-align{align-items:flex-start}
.row-h.click:hover,.row.open>.row-h.click{background:var(--soft)}
.toggle{display:flex;align-items:center;gap:12px;flex:1;min-width:0;align-self:stretch}
.toggle:focus-visible{background:none}
.row-h.click:has(.toggle:focus-visible){background:var(--soft)}
.grow{flex:1;min-width:0}
.name{font-weight:600;overflow-wrap:anywhere}
.sub{color:var(--secondary);font-size:12px;overflow-wrap:anywhere}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
.ellipsis{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.st{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--secondary);white-space:nowrap;flex:none;font-variant-numeric:tabular-nums}
.st svg{width:14px;height:14px}
.st.warn,.line-warn{color:var(--warn)}
.st.err,.line-err{color:var(--err)}
.st-n{display:none;margin-top:2px}
.blk{display:block}
.acts{display:flex;gap:8px;align-items:center;justify-content:flex-end;flex:none;width:104px}
.btn{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 12px;border-radius:8px;border:1px solid var(--line);white-space:nowrap;flex:none}
.btn:hover{background:var(--soft)}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.btn.primary:hover,.btn.primary:focus-visible{background:var(--accent);filter:brightness(1.08)}
.btn.small{height:26px;padding:0 10px;font-size:12px}
.btn.danger{color:var(--err)}
.btn[disabled]{opacity:.45;cursor:default}
.btn svg{width:14px;height:14px}
.text-btn{display:inline-flex;align-items:center;gap:4px;color:var(--secondary);font-size:12px;padding:3px 6px;border-radius:6px}
.text-btn:hover,.text-btn:focus-visible{background:var(--soft);color:var(--ink)}
.text-btn svg{width:14px;height:14px}
.chev{color:var(--muted);display:inline-flex;transition:transform .16s}.row.open .chev{transform:rotate(90deg)}
.detail{padding:4px 14px 14px;display:flex;flex-direction:column;gap:10px}
.kv{display:grid;grid-template-columns:84px minmax(0,1fr);gap:4px 12px;font-size:12px;margin:0}
.kv dt{color:var(--muted)}.kv dd{margin:0;color:var(--ink);overflow-wrap:anywhere}
.wait{display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border-top:1px solid var(--line)}
.wait .t{font-weight:600}
.spin{display:inline-flex;animation:spin 1.1s linear infinite;margin-top:2px}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin{animation:none}.chev{transition:none}}
.result{padding:0 14px 10px 41px;font-size:12px;overflow-wrap:anywhere}
.inline-confirm{display:flex;align-items:center;flex-wrap:wrap;gap:8px;color:var(--secondary);font-size:12px}
.inline-confirm span{margin-right:auto}
.notice{display:flex;gap:10px;align-items:flex-start;color:var(--secondary);font-size:12px;margin-bottom:14px;line-height:1.7}
.notice svg{color:var(--warn);margin-top:3px}
.notice b{color:var(--ink);font-weight:600}
.body{color:var(--ink);line-height:1.75;white-space:pre-wrap;overflow-wrap:anywhere}
.meter{height:4px;border-radius:2px;background:var(--soft);overflow:hidden;margin-top:8px}
.meter i{display:block;height:100%;background:var(--accent);border-radius:2px}
.capline{display:flex;justify-content:space-between;gap:12px;font-size:12px;color:var(--secondary);font-variant-numeric:tabular-nums}
.time{color:var(--muted);font-size:12px;white-space:nowrap;font-variant-numeric:tabular-nums;width:74px;flex:none}
.omitted .title{overflow-wrap:anywhere;word-break:break-word}
.empty{padding:28px 14px;text-align:center;color:var(--muted)}
.steps{margin:0;padding-left:18px;color:var(--secondary);font-size:12px;line-height:1.9}
.seg{display:inline-flex;background:var(--soft);border-radius:8px;padding:2px;max-width:100%;overflow-x:auto;scrollbar-width:none}
.seg button{padding:2px 9px;border-radius:6px;font-size:12px;color:var(--secondary);white-space:nowrap;font-variant-numeric:tabular-nums}
.seg button.on{background:var(--bg);color:var(--ink)}
.seg button:focus-visible{color:var(--ink)}
.pair{max-width:340px;margin:12vh auto 0;padding:0 24px;display:flex;flex-direction:column;gap:14px}
.pair h1{font-size:22px;font-weight:600}
.pair input{height:40px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:0 12px;font-size:18px;letter-spacing:.32em;font-variant-numeric:tabular-nums;width:100%;outline:none}
.pair .btn{height:32px;justify-content:center}
.err{color:var(--err);font-size:12px}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:calc(100% - 32px);background:var(--accent);color:var(--on-accent);padding:7px 14px;border-radius:8px;font-size:12px;opacity:0;pointer-events:none;transition:opacity .2s}
.toast.show{opacity:1}
@media (max-width:560px){
  .page{padding:20px 14px 40px}
  .st-w{display:none}.st-n{display:flex;width:max-content}
  .kv{grid-template-columns:minmax(0,1fr)}.kv dt{margin-top:4px}
  .time{width:auto}
  .result{padding-left:14px}
}`;

const SCRIPT = `
(function(){
"use strict";
var ICONS={
 "circle-check":[["circle",{cx:"12",cy:"12",r:"10"}],["path",{d:"m9 12 2 2 4-4"}]],
 "circle-alert":[["circle",{cx:"12",cy:"12",r:"10"}],["line",{x1:"12",x2:"12",y1:"8",y2:"12"}],["line",{x1:"12",x2:"12.01",y1:"16",y2:"16"}]],
 "circle-minus":[["circle",{cx:"12",cy:"12",r:"10"}],["path",{d:"M8 12h8"}]],
 "circle-x":[["circle",{cx:"12",cy:"12",r:"10"}],["path",{d:"m15 9-6 6"}],["path",{d:"m9 9 6 6"}]],
 "chevron-right":[["path",{d:"m9 18 6-6-6-6"}]],
 "download":[["path",{d:"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["polyline",{points:"7 10 12 15 17 10"}],["line",{x1:"12",x2:"12",y1:"15",y2:"3"}]],
 "circle-arrow-up":[["circle",{cx:"12",cy:"12",r:"10"}],["path",{d:"m16 12-4-4-4 4"}],["path",{d:"M12 16V8"}]],
 "loader-circle":[["path",{d:"M21 12a9 9 0 1 1-6.219-8.56"}]],
 "trash-2":[["path",{d:"M3 6h18"}],["path",{d:"M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"}],["path",{d:"M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"}],["line",{x1:"10",x2:"10",y1:"11",y2:"17"}],["line",{x1:"14",x2:"14",y1:"11",y2:"17"}]],
 "undo-2":[["path",{d:"M9 14 4 9l5-5"}],["path",{d:"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"}]],
 "clock":[["circle",{cx:"12",cy:"12",r:"10"}],["polyline",{points:"12 6 12 12 16 14"}]],
 "link-2":[["path",{d:"M9 17H7A5 5 0 0 1 7 7h2"}],["path",{d:"M15 7h2a5 5 0 1 1 0 10h-2"}],["line",{x1:"8",x2:"16",y1:"12",y2:"12"}]]
};
var NS="http://www.w3.org/2000/svg";
function icon(name){
 var svg=document.createElementNS(NS,"svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
 (ICONS[name]||[]).forEach(function(part){var el=document.createElementNS(NS,part[0]);Object.keys(part[1]).forEach(function(k){el.setAttribute(k,part[1][k])});svg.appendChild(el)});
 return svg;
}
// h(tag, props, ...children): strings become text nodes, never HTML.
function h(tag,props){
 var el=document.createElement(tag);props=props||{};
 Object.keys(props).forEach(function(k){
  var v=props[k];if(v===undefined||v===null||v===false)return;
  if(k==="class")el.className=v;else if(k==="text")el.textContent=v;else if(k.slice(0,2)==="on")el.addEventListener(k.slice(2),v);
  else if(k==="hidden"||k==="disabled")el[k]=!!v;else el.setAttribute(k,v===true?"":String(v));
 });
 for(var i=2;i<arguments.length;i++)append(el,arguments[i]);
 return el;
}
function append(el,child){
 if(child===undefined||child===null||child===false)return;
 if(Array.isArray(child)){child.forEach(function(c){append(el,c)});return}
 el.appendChild(typeof child==="string"||typeof child==="number"?document.createTextNode(String(child)):child);
}
var app=document.getElementById("app"),toastEl=document.getElementById("toast"),toastTimer=0;
function clearToast(){clearTimeout(toastTimer);toastEl.textContent="";toastEl.classList.remove("show")}
function toast(text){toastEl.textContent=text;toastEl.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(function(){toastEl.classList.remove("show")},2600)}

var S={key:"",expiresAt:0,down:"",data:null,loadErr:"",tab:"agents",open:null,filter:"all",confirm:null,wait:null,results:{},pairErr:"",pairBusy:false,subErr:{},loading:false};
var OFFLINE="无法连接本机服务。请确认 Obsidian 正在运行，且本机 MCP 服务已开启。";
function Failure(code,message){this.code=code;this.message=message}
function api(route,body){
 return fetch("/dashboard/api/"+route,{method:"POST",headers:S.key?{"Content-Type":"application/json","X-EchoInk-Page":S.key}:{"Content-Type":"application/json"},body:JSON.stringify(body||{}),credentials:"same-origin",cache:"no-store"})
 .then(function(r){return r.json().catch(function(){return {}}).then(function(v){
  if(r.ok)return v;
  if(v&&v.code==="unauthorized"&&route!=="pair")expire(v.message);
  else if(v&&v.code==="unavailable"&&route!=="pair")serviceDown(v.message);
  throw new Failure(v&&v.code||"failed",v&&v.message||"操作未能完成，请检查本机文件及读写权限。");
 })},function(){if(route!=="pair")serviceDown(OFFLINE);throw new Failure("offline",OFFLINE)});
}
// Everything the page learned from the service lives in S.data and these fields.
// Any loss of access drops all of it, and the DOM, before anything else is shown.
function wipe(){S.data=null;S.open=null;S.confirm=null;S.wait=null;S.results={};S.subErr={};S.filter="all";S.loadErr="";S.tab="agents";clearToast()}
function expire(message){wipe();S.key="";S.expiresAt=0;S.down="";S.pairErr=message||"页面尚未配对或会话已过期，请重新配对。";render()}
function serviceDown(message){if(!S.key)return;wipe();S.down=message||OFFLINE;render()}

function short(v){return v?"v"+String(v).slice(0,7):""}
function pad(n){return n<10?"0"+n:String(n)}
function day(ms){var d=new Date(ms),now=new Date();var md=pad(d.getMonth()+1)+"-"+pad(d.getDate());return d.getFullYear()===now.getFullYear()?md:d.getFullYear()+"-"+md}
function stamp(ms){var d=new Date(ms);return day(ms)+" "+pad(d.getHours())+":"+pad(d.getMinutes())}
function num(n){return Number(n||0).toLocaleString("zh-CN")}
function firstLine(text){var t=String(text||"").trim();var i=t.search(/[\\r\\n]/);return i<0?t:t.slice(0,i)}

// ---------- 配对 ----------
function pairPage(){
 var input=h("input",{id:"code",inputmode:"numeric",maxlength:"6",autocomplete:"off","aria-label":"配对码",onkeydown:function(e){if(e.key==="Enter")submit()}});
 var button=h("button",{class:"btn primary",text:S.pairBusy?"正在配对…":"配对",disabled:S.pairBusy,onclick:function(){submit()}});
 function submit(){
  var code=input.value.trim();
  if(!/^[0-9]{6}$/.test(code)){S.pairErr="配对码为 6 位数字。";render();return}
  S.pairBusy=true;S.pairErr="";render();
  api("pair",{code:code}).then(function(v){S.key=v.session;S.expiresAt=Number(v.expiresAt)||0;S.down="";S.pairBusy=false;S.tab="agents";armExpiry();return load()},function(e){S.pairBusy=false;S.pairErr=e.message;render()});
 }
 var box=h("div",{class:"pair"},h("h1",{text:"EchoInk 外挂记忆"}),
  h("p",{class:"sub",text:"请输入配对码。在 Obsidian 中打开 EchoInk 设置 → 本机 MCP，点击“打开状态页”可获取。"}),
  input,S.pairErr?h("div",{class:"err",role:"alert",text:S.pairErr}):null,button);
 setTimeout(function(){if(document.activeElement!==input&&!S.pairBusy)input.focus()},0);
 return box;
}

// ---------- 数据 ----------
function applyState(v){
 if(!v.memory){var keep=S.data&&!S.data.memory;S.results=keep?S.results:{};S.subErr={};S.confirm=null;S.tab="agents";if(!keep)S.open=null}
 S.data=v;S.down="";S.loadErr="";
}
function failLoad(e){
 S.loading=false;
 if(!S.key||S.down)return;
 // Fail closed: if the state cannot be confirmed, nothing read earlier stays on screen.
 serviceDown(e.code==="offline"?OFFLINE:e.message);
}
function load(){
 S.loading=true;
 return api("state").then(function(v){S.loading=false;if(!S.key)return;applyState(v);render()},failLoad);
}
// Revealing content (tab or detail) always re-checks access first; nothing is shown from cache.
function reveal(change){
 if(!sessionAlive())return;
 return api("state").then(function(v){if(!S.key)return;applyState(v);change();if(!S.data.memory){S.tab="agents"}render()},failLoad);
}
function toggleOpen(id){if(S.open===id){S.open=null;render();return}reveal(function(){S.open=id;S.confirm=null})}
function sessionAlive(){if(S.key&&S.expiresAt&&Date.now()>=S.expiresAt){expire("页面尚未配对或会话已过期，请重新配对。");return false}return !!S.key}
var expiryTimer=0,CHECK_MS=15000;
function armExpiry(){clearTimeout(expiryTimer);if(S.expiresAt)expiryTimer=setTimeout(sessionAlive,Math.max(0,S.expiresAt-Date.now())+50)}
function check(){if(!sessionAlive())return;if(document.visibilityState!=="hidden"&&!S.wait&&!S.loading)load()}
var AGENT={
 outdated:{rank:0,icon:"circle-alert",cls:"warn"},
 blocked:{rank:1,icon:"circle-x",cls:"err"},
 missing:{rank:2,icon:"circle-minus",cls:""},
 current:{rank:3,icon:"circle-check",cls:""},
 retained:{rank:0,icon:"circle-alert",cls:"warn"}
};
function agentText(a){
 if(a.status==="outdated")return "落后";
 if(a.status==="missing")return "未导入";
 if(a.status==="current")return "最新";
 return "无法写入";
}
function startChange(a,kind){
 var route=kind==="remove"?"remove":"install";
 S.results[a.id]=null;S.open=null;
 S.wait={agentId:a.id,kind:kind,requestId:"",verb:kind==="remove"?"移除":a.installedVersion?"替换":"写入",update:kind!=="remove"&&!!a.installedVersion,target:a.target,name:a.name,cancelling:false};
 render();
 api(route,{bindingId:a.id}).then(function(job){
  if(!S.wait||S.wait.agentId!==a.id)return;
  S.wait.requestId=job.requestId;render();handleJob(job);
 },function(e){S.wait=null;S.results[a.id]={tone:"err",text:e.message};render()});
}
function handleJob(job){
 var w=S.wait;if(!w||w.requestId!==job.requestId)return;
 if(job.status==="waiting"){setTimeout(poll,600);return}
 S.wait=null;
 var tone="",text="";
 if(job.status==="completed"){
  text=w.kind==="remove"?"已从 "+w.name+" 的全局说明中移除。":w.update?w.name+" 已更新为最新版本。":"已导入 "+w.name+" 的全局说明。";
  toast(text);text="";
 }else if(job.status==="rejected"){tone="secondary";text="已在 Obsidian 中拒绝，文件未改动。"}
 else if(job.status==="cancelled"){
  if(job.code==="timeout"){tone="warn";text=job.message||"确认已超时，目标文件未更改。"}
  else{toast("已取消，文件未改动。")}
 }else{tone="err";text=job.message||"操作未能完成，请检查本机文件及读写权限。"}
 S.results[w.agentId]=text?{tone:tone,text:text}:null;
 load();
}
function poll(){
 var w=S.wait;if(!w||!w.requestId)return;
 api("request",{requestId:w.requestId}).then(handleJob,function(e){
  if(!S.wait||S.wait!==w)return;
  if(e.code==="offline"){setTimeout(poll,1500);return}
  S.wait=null;S.results[w.agentId]={tone:"err",text:e.message};load();
 });
}
function cancelWait(){
 var w=S.wait;if(!w||!w.requestId||w.cancelling)return;
 w.cancelling=true;render();
 api("cancel",{requestId:w.requestId}).then(handleJob,function(e){
  // Already confirmed in Obsidian: keep waiting for the real outcome.
  if(S.wait===w){w.cancelling=false;if(e.code!=="not_waiting")toast(e.message);render()}
 });
}

// ---------- 接入 ----------
function agentRow(a,off){
 var meta=AGENT[a.status]||AGENT.blocked,w=S.wait&&S.wait.agentId===a.id,isOpen=S.open===a.id,busy=!!S.wait;
 var action=null;
 if(!w){
  if(off){if(a.installedVersion)action=h("button",{class:"btn small",disabled:busy,onclick:function(){startChange(a,"remove")}},"移除这一块")}
  else if(a.status==="outdated")action=h("button",{class:"btn small",disabled:busy,onclick:function(){startChange(a,"install")}},icon("circle-arrow-up"),"更新");
  else if(a.status==="missing")action=h("button",{class:"btn small",disabled:busy,onclick:function(){startChange(a,"install")}},icon("download"),"导入本机");
 }
 var st=function(cls){return a.status==="retained"?null:h("span",{class:"st "+cls+" "+meta.cls},icon(meta.icon),agentText(a))};
 var toggle=h("button",{class:"toggle","aria-expanded":String(isOpen),onclick:function(){toggleOpen(a.id)}},
  h("span",{class:"chev"},icon("chevron-right")),
  h("span",{class:"grow"},h("span",{class:"name",text:a.name}),h("span",{class:"blk sub mono ellipsis",title:a.target,text:a.target}),st("st-n")));
 var head=h("div",{class:"row-h click"},toggle,st("st-w"),h("span",{class:"acts"},action));
 var extra=[];
 if(a.status==="blocked"&&a.message&&!w)extra.push(h("div",{class:"result line-err",text:a.message}));
 var res=S.results[a.id];
 if(res&&!w)extra.push(h("div",{class:"result line-"+res.tone,role:"status",text:res.text}));
 if(w){
  var wt=S.wait,what=wt.update?"为最新版本":"";
  extra.push(h("div",{class:"wait",role:"status"},h("span",{class:"spin"},icon("loader-circle")),
   h("div",{class:"grow"},h("div",{class:"t",text:"请在 Obsidian 中确认"}),
    h("div",{class:"sub"},"将"+wt.verb+" ",h("span",{class:"mono",text:wt.target})," 中 EchoInk 的内容块"+what+"。文件中的其他内容不会改动。")),
   h("button",{class:"btn small",disabled:!wt.requestId||wt.cancelling,onclick:cancelWait},"取消")));
 }else if(isOpen){
  extra.push(h("div",{class:"detail"},
   h("dl",{class:"kv"},h("dt",{text:"目标文件"}),h("dd",{class:"mono",text:a.target}),
    h("dt",{text:"已装版本"}),h("dd",{class:"mono",text:a.installedVersion?short(a.installedVersion):"未导入"}),
    h("dt",{text:"上次写入"}),h("dd",{text:a.writtenAt?stamp(a.writtenAt):"无"})),
   !off&&a.installedVersion&&a.status!=="blocked"?h("div",null,h("button",{class:"text-btn",disabled:busy,onclick:function(){startChange(a,"remove")}},icon("trash-2"),"移除这一块")):null));
 }
 return h("div",{class:"row agent"+(isOpen||w?" open":""),"data-agent":a.id},head,extra);
}
function guideRow(){
 var isOpen=S.open==="__guide";
 return h("div",{class:"row"+(isOpen?" open":"")},
  h("div",{class:"row-h click"},h("button",{class:"toggle","aria-expanded":String(isOpen),onclick:function(){S.open=isOpen?null:"__guide";render()}},
   h("span",{class:"chev"},icon("chevron-right")),h("span",{class:"grow sub",text:"接入其他 Agent"}))),
  isOpen?h("div",{class:"detail"},guideSteps()):null);
}
function guideSteps(){
 return [h("ol",{class:"steps"},h("li",{text:"在 Obsidian 中打开 EchoInk 设置 → 本机 MCP → 已接入的 Agent。"}),
  h("li",{text:"添加 Agent，选择它实际加载的全局说明文件。"}),h("li",{text:"返回本页，点击“导入本机”。"})),
  h("div",{class:"sub",text:"人格类文件（如 soul.md）不能作为目标文件。"})];
}
function agentsPage(d){
 var off=!d.memory,list=d.agents.slice().sort(function(x,y){return (AGENT[x.status]||AGENT.blocked).rank-(AGENT[y.status]||AGENT.blocked).rank});
 var count=function(s){return d.agents.filter(function(a){return a.status===s}).length};
 var sum=off?count("retained")+" 个文件仍保留内容":[count("outdated")?count("outdated")+" 个落后":"",count("missing")?count("missing")+" 个未导入":"",count("blocked")?count("blocked")+" 个需处理":""].filter(Boolean).join(" · ")||(d.agents.length?"全部为最新":"");
 var rows=list.map(function(a){return agentRow(a,off)});
 var body;
 if(off&&!rows.length)body=h("div",{class:"rows"},h("div",{class:"empty",text:"没有仍保留内容的文件"}));
 else if(!rows.length)body=h("div",{class:"rows"},h("div",{class:"detail"},h("div",{class:"name",text:"尚未接入 Agent"}),guideSteps()));
 else body=h("div",{class:"rows"},rows,off?null:guideRow());
 return [off?h("div",{class:"notice",role:"note"},icon("circle-alert"),h("div",null,h("b",{text:"记忆共享已关闭。"}),"外部 Agent 无法再取用记忆。已写入下列文件的内容不会自动移除，需要逐个移除。")):null,
  h("div",{class:"grp"},h("div",{class:"grp-h"},h("h2",{text:"已接入的 Agent"}),sum?h("span",{class:"sum",text:sum}):null),body)];
}

// ---------- 外部提交 ----------
var SUB={pending:["clock","待整理",""],accepted:["circle-check","已采纳",""],linked:["link-2","与已有相同",""],needs_review:["circle-alert","待核对","warn"],revoked:["circle-minus","已撤销",""],forgotten:["circle-minus","已忘记",""]};
var GROUP={pending:"pending",accepted:"accepted",linked:"linked",needs_review:"needs_review",revoked:"revoked",forgotten:"revoked"};
var RESULT={pending:"将在下次整理时与已有记忆比对。",accepted:"已采纳为记忆。",linked:"与已有记忆相同，已关联到该条。",needs_review:"与已有记忆可能冲突。请在 Obsidian 的记忆页核对后处理。",revoked:"已撤销，未进入整理。",forgotten:"已忘记，不再提供给外部 Agent。"};
function revoke(p){
 S.subErr[p.receiptId]="";S.confirm="busy:"+p.receiptId;render();
 api("revoke",{receiptId:p.receiptId}).then(function(){S.confirm=null;toast("已撤销。");return load()},function(e){S.confirm=p.receiptId;S.subErr[p.receiptId]=e.message;render()});
}
function subsPage(d){
 var all=d.proposals.slice().sort(function(a,b){return b.createdAt-a.createdAt});
 var F=[["all","全部"],["pending","待整理"],["accepted","已采纳"],["linked","与已有相同"],["needs_review","待核对"],["revoked","已撤销"]];
 var cnt=function(k){return all.filter(function(p){return k==="all"||GROUP[p.status]===k}).length};
 var list=all.filter(function(p){return S.filter==="all"||GROUP[p.status]===S.filter});
 var seg=h("div",{class:"seg",role:"tablist","aria-label":"筛选"},F.map(function(f){return h("button",{class:S.filter===f[0]?"on":"",role:"tab","aria-selected":String(S.filter===f[0]),onclick:function(){S.filter=f[0];S.open=null;S.confirm=null;render()}},f[1]+" "+cnt(f[0]))}));
 var rows=list.map(function(p){
  var m=SUB[p.status]||SUB.pending,o=S.open===p.receiptId,title=firstLine(p.content)||"（无内容）";
  var who=p.agentName&&String(p.agentName).trim()&&String(p.agentName).trim()!=="未自报"?String(p.agentName).trim()+"（自报）":"未自报";
  var head=h("div",{class:"row-h click"},h("button",{class:"toggle","aria-expanded":String(o),onclick:function(){toggleOpen(p.receiptId)}},
   h("span",{class:"chev"},icon("chevron-right")),
   h("span",{class:"grow"},h("span",{class:"name",text:title}),h("span",{class:"blk sub",text:"外部 Agent · "+who+" · "+day(p.createdAt)}))),
   h("span",{class:"st "+m[2]},icon(m[0]),m[1]));
  var detail=null;
  if(o){
   var act=null;
   if(p.status==="pending"){
    var busy=S.confirm==="busy:"+p.receiptId;
    act=S.confirm===p.receiptId||busy?h("div",{class:"inline-confirm"},h("span",{text:"撤销后，这一条不会进入整理。"}),
      h("button",{class:"btn small",disabled:busy,onclick:function(){S.confirm=null;S.subErr[p.receiptId]="";render()}},"取消"),
      h("button",{class:"btn small danger",disabled:busy,onclick:function(){revoke(p)}},busy?"正在撤销…":"撤销"))
     :h("div",null,h("button",{class:"btn small",onclick:function(){S.confirm=p.receiptId;render()}},icon("undo-2"),"撤销"));
   }
   detail=h("div",{class:"detail"},h("div",{class:"body",text:p.content}),h("div",{class:"sub",text:RESULT[p.status]||""}),
    S.subErr[p.receiptId]?h("div",{class:"err",role:"alert",text:S.subErr[p.receiptId]}):null,act);
  }
  return h("div",{class:"row"+(o?" open":""),"data-receipt":p.receiptId},head,detail);
 });
 return h("div",{class:"grp"},h("div",{class:"grp-h"},seg),h("div",{class:"rows"},rows.length?rows:h("div",{class:"empty",text:"暂无条目"})));
}

// ---------- 常驻内容 ----------
function standingPage(d){
 var s=d.standing,used=s.block?new TextEncoder().encode(s.block).length:0;
 var kb=function(b){return (b/1000).toLocaleString("zh-CN",{maximumFractionDigits:1})+" KB"};
 var meter=h("div",{class:"meter"},h("i"));meter.firstChild.style.width=Math.min(100,Math.round(used/s.limitBytes*100))+"%";
 var parts=[["rule","合作守则",s.rule.count+" 条 · "+num(s.rule.chars)+" 字"],["profile","画像",num(s.profile.chars)+" 字"],["pinned","固定记忆",s.pinned.count+" 条已装入 · "+num(s.pinned.chars)+" 字"]];
 return [h("div",{class:"grp"},h("div",{class:"grp-h"},h("h2",{text:"常驻内容"})),
   s.block?[h("div",{class:"capline"},h("span",{text:"已用 "+kb(used)}),h("span",{text:"上限 "+kb(s.limitBytes)})),meter]
   :h("div",{class:"notice",role:"alert"},icon("circle-alert"),h("div",{text:"画像超过常驻块上限，请精简画像后重试。暂时无法导入或更新。"}))),
  h("div",{class:"grp"},h("div",{class:"rows"},parts.map(function(p){
   var o=S.open===p[0],body=s[p[0]].body;
   return h("div",{class:"row"+(o?" open":"")},h("div",{class:"row-h click"},h("button",{class:"toggle","aria-expanded":String(o),onclick:function(){toggleOpen(p[0])}},
     h("span",{class:"chev"},icon("chevron-right")),h("span",{class:"grow name",text:p[1]})),h("span",{class:"st",text:p[2]})),
    o?h("div",{class:"detail"},h("div",{class:body?"body":"sub",text:body||"暂无内容"})):null);
  }))),
  s.omitted.length?h("div",{class:"grp"},h("div",{class:"grp-h"},h("h2",{text:"未装入的固定记忆"}),h("span",{class:"sum",text:s.omitted.length+" 条 · 外部 Agent 按需取用"})),
   h("div",{class:"rows omitted"},s.omitted.map(function(o){return h("div",{class:"row"},h("div",{class:"row-h"},h("span",{class:"grow title",text:o.title})))}))):null];
}

// ---------- 取用记录 ----------
var TOOL={get_context:"取上下文",get_standing_memory:"取常驻内容",get_user_profile:"取画像",search_memory:"搜索记忆",read_memory:"读取记忆",explore_concept:"查看概念",search_knowledge:"搜索资料",read_note:"读取笔记"};
function logsPage(d){
 return h("div",{class:"grp"},h("div",{class:"grp-h"},h("h2",{text:"最近取用"}),h("span",{class:"sum",text:"保留最近 20 次"})),
  h("div",{class:"rows"},d.recent.length?d.recent.map(function(r){
   return h("div",{class:"row"},h("div",{class:"row-h top-align"},h("span",{class:"time",text:stamp(r.at)}),
    h("span",{class:"grow"},h("span",{class:"name",text:r.agentName||"未自报"})," ",h("span",{class:"sub",text:TOOL[r.tool]||"取用"}),
     h("div",{class:"sub",text:r.titles&&r.titles.length?r.titles.join("、"):"未取到相关内容"}))));
  }):h("div",{class:"empty",text:"暂无取用记录"})));
}

// ---------- 页面 ----------
function render(){
 var scrollY=window.scrollY;
 app.replaceChildren();
 if(!S.key){app.appendChild(pairPage());return}
 if(S.down){app.appendChild(h("div",{class:"pair",role:"alert"},h("h1",{text:"服务未运行"}),h("p",{class:"sub",text:S.down}),
  h("button",{class:"btn",onclick:function(){load()}},"重新连接")));return}
 var d=S.data;
 if(!d){app.appendChild(h("div",{class:"page"},S.loadErr?[h("p",{class:"err",role:"alert",text:S.loadErr}),h("p",null,h("button",{class:"btn small",onclick:function(){S.loadErr="";render();load()}},"重试"))]:h("p",{class:"sub",text:"正在读取…"})));return}
 var off=!d.memory;
 var fact=function(ok,label,warn){return h("span",{class:warn?"off":""},icon(ok?"circle-check":warn?"circle-alert":"circle-minus"),label)};
 var pendingCount=off?0:d.proposals.filter(function(p){return p.status==="pending"}).length;
 var behind=d.agents.filter(function(a){return off?a.status==="retained":a.status==="outdated"}).length;
 var T=off?[["agents","接入",behind,true]]:[["agents","接入",behind,true],["subs","外部提交",pendingCount,false],["standing","常驻内容",0,false],["logs","取用记录",0,false]];
 var P={agents:agentsPage,subs:subsPage,standing:standingPage,logs:logsPage};
 app.appendChild(h("div",{class:"page"},
  h("div",{class:"top"},h("h1",{text:"外挂记忆"}),!off&&d.standing?h("span",{class:"ver",text:"常驻内容 · "+stamp(d.standing.generatedAt).slice(-11)+" 更新"}):null),
  h("div",{class:"facts"},fact(true,"服务运行中"),fact(!off,off?"记忆共享已关闭":"记忆共享已开启",off),fact(!off&&!!d.writeback,!off&&d.writeback?"写回已开启":"写回已关闭")),
  h("nav",{class:"tabs",role:"tablist"},T.map(function(t){return h("button",{class:S.tab===t[0]?"on":"",role:"tab","aria-selected":String(S.tab===t[0]),"data-tab":t[0],onclick:function(){reveal(function(){S.tab=t[0];S.open=null;S.confirm=null})}},t[1],t[2]?h("span",{class:"n"+(t[3]?" warn":""),text:String(t[2])}):null)})),
  P[S.tab](d)));
 if(scrollY)window.scrollTo(0,scrollY);
}
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible")check()});
window.addEventListener("focus",check);
setInterval(check,CHECK_MS);
render();
})();
`;
