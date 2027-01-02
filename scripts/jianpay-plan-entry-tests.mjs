import { desktopNodeTestBanner } from "./desktop-node-test-host.mjs";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
const openedLinks = [];
const root = fileURLToPath(new URL("../", import.meta.url));
// These are DOM unit tests; no Vault, installed plugin, network or stored account.
await mkdir(path.join(root,".tmp"),{recursive:true});
const run = await mkdtemp(path.join(root,".tmp/plan-entry-"));
const dom = new JSDOM("<!doctype html><body></body>",{pretendToBeVisual:true,url:"https://plan-entry.invalid"});
try {
  const win=dom.window;
  for(const name of ["window","document","navigator","Element","Node","NodeFilter","Document","DocumentFragment","MutationObserver","Event","CustomEvent","MouseEvent","KeyboardEvent","SVGElement","SVGSVGElement","DOMParser","XMLSerializer","FileReader","ShadowRoot",...Object.getOwnPropertyNames(win).filter(name=>/^HTML.*Element$/.test(name))]) Object.defineProperty(globalThis,name,{configurable:true,writable:true,value:name==="window"?win:win[name]});
  globalThis.getComputedStyle=win.getComputedStyle.bind(win);globalThis.requestAnimationFrame=win.requestAnimationFrame.bind(win);globalThis.cancelAnimationFrame=win.cancelAnimationFrame.bind(win);
  globalThis.ResizeObserver=class {observe(){} unobserve(){} disconnect(){}};
  win.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  const output=path.join(run,"tests.mjs");
  await build({ banner: desktopNodeTestBanner,stdin:{resolveDir:root,loader:"ts",contents:`
    import assert from 'node:assert/strict';
    import {App} from './src/tests/obsidian-shim';
    import {AccountService} from './src/membership/account-service';
    import {installProviderBrowserHost} from './src/tests/provider-discovery-dom-host';
    import {betaBundle} from './src/tests/account-membership-pricing';
    import {mountDesktopAccountMembership} from './src/settings/desktop-account-membership';
    import {IPhoneShell} from './src/ui/iphone/shell';
    import {IPadSettingsShell} from './src/ui/ipad/settings-shell';
    import {IPhoneAccountPages} from './src/ui/iphone/account-pages';
    import {createAccountPage} from './src/ui/ipad/account-pages';
    const tick=async()=>{for(let i=0;i<12;i++)await new Promise(r=>setTimeout(r,0));};
    export async function runTests(){
      installProviderBrowserHost(); HTMLElement.prototype.scrollIntoView=()=>{};
      for(const platform of ['desktop','iphone','ipad']){
        const products=[{id:'quarter',prices:{CNY:990,USD:199},days:90,available:true,availability:'available'},{id:'early',prices:{CNY:2990,USD:999},days:null,available:false,availability:'unavailable'}];
        const opened=[];
        const base=process.env.ECHOINK_PLAN_ENTRY_BASE_URL || 'https://plan-entry.invalid';
        let offers, proMonthlyPoints, waitForProducts, requests = 0;
        const service=new AccountService({persistent:false,read:async()=>({}),write:async()=>{},identity:async()=>{throw new Error('unused anonymous identity');}},async path=>{assert.equal(path,'/api/products');requests++;
          if (waitForProducts) await waitForProducts;
          return {products,salesOpen:true,offers,proMonthlyPoints};},base,url=>opened.push(url),base,()=> 'configured');
        await service.initialize();
        const initial = service.read();
        let vm=initial;const listeners=new Set(),calls=[];
        const adapter={read:()=>vm,refresh:()=>service.refresh(),subscribe:f=>{listeners.add(f);return()=>listeners.delete(f);},actions:{selectPlan:async input=>{calls.push(input);await service.actions.selectPlan(input);}}};
        const emit=()=>listeners.forEach(f=>f());const host=document.body.createDiv();let dispose, leave, reopen;
        const unsubscribe = service.subscribe(() => { vm = service.read(); emit(); });
        if(platform==='desktop'){
          const ctl=mountDesktopAccountMembership(host,{app:new App(),viewModel:vm,read:()=>vm,subscribe:adapter.subscribe,actions:adapter.actions,language:'zh-CN',openProviders(){}});dispose=()=>ctl.dispose();
        }else if(platform==='iphone'){
          const shell = new IPhoneShell(host);
          shell.mount({id:'settings',title:'Settings',content:document.createElement('div')});
          const page = new IPhoneAccountPages({document,shell,host:{accountService:adapter,settings:()=>({settingsLanguage:'zh-CN'})},error:e=>{throw e;}} as any);
          leave=()=>shell.back(); reopen=()=>page.open(); dispose=()=>shell.dispose();
          await reopen();
        }else{
          const ctx={root:host,document,host:{accountService:adapter,settings:()=>({settingsLanguage:'zh-CN'})},error:e=>{throw e;},refresh(){},async push(){return true;},async back(){return true;}};
          const shell = new IPadSettingsShell(host, [
            {id:'other',label:'Other',icon:'settings',createPage:()=>({id:'other',title:'Other',content:document.createElement('div')})},
            {id:'account',label:'Account',icon:'user',createPage:()=>createAccountPage(ctx as any)}
          ]);
          ctx.shell=shell; leave=()=>shell.selectCategory('other'); reopen=()=>shell.selectCategory('account'); dispose=()=>shell.dispose();
          await shell.mount('account');
        }
        await tick();const quarter=host.querySelector('[data-plan-id="quarter"] button');assert.ok(quarter,platform);assert.equal(quarter.disabled,false,platform);
        quarter.click();quarter.click();await tick();assert.equal(calls.length,1,platform+' blocks double clicks');assert.equal(calls[0].planId,'quarter');assert.equal(calls[0].currency,'CNY');
        assert.equal(opened.length,1);const url=new URL(opened[0]);assert.equal(url.pathname,'/plans');assert.equal(url.searchParams.get('plan'),'quarter');assert.equal(url.searchParams.get('currency'),'CNY');assert.equal(url.searchParams.get('entry'),'plugin.plan.quarter');
        globalThis.planEntryLinks.push({platform,url:opened[0]});
        assert.equal(host.querySelector('[data-plan-id="early"] button').disabled,true,platform+' lifetime stays unavailable');
        assert.equal(vm.membership.state,initial.membership.state,platform+' opening a plan never grants membership');
        const update = async next => {
          offers = next;
          await service.refresh(true);
          await tick();
        };
        const cards = () => [...host.querySelectorAll('article[data-plan-id]')];
        const order = () => cards().map(card => card.dataset.offerId || card.dataset.planId);
        const purchase = index => cards()[index].querySelector('button');
        assert.deepEqual(order(), ['early', 'quarter']);
        await update([]);
        assert.deepEqual(order(), ['quarter']);
        await update([betaBundle]);
        assert.deepEqual(order(), [betaBundle.id, 'quarter']);
        assert.match(cards()[0].textContent, /公测买断礼包.*省 70.2%.*¥68.*一次购买，终生可用.*赠 2000 AI 点数.*90 天 1 GB 云同步.*永久进阶功能，含未来所有更新/);
        const other = {...betaBundle, slot: 2, id: 'second', name:'第二个活动', tag:null};
        await update([other, betaBundle]);
        assert.deepEqual(order(), [betaBundle.id, other.id, 'quarter']);
        for (const index of [1,0]) {
          const before = requests;
          purchase(index).click();
          assert.equal(requests, before, platform+' opens the checkout without a network round trip');
          assert.equal(opened.at(-1), base + '/checkout?offer=' + (index ? other.id : betaBundle.id) + '&currency=CNY&entry=plugin.plan.offer');
          await tick();
        }
        for (const [availability,label] of [['owned','已拥有'],['sold_out','售罄'],['unavailable','暂不可购买']]) {
          await update([{...betaBundle,available:false,availability}, other]);
          assert.equal(purchase(0).disabled,true);
          assert.equal(purchase(0).textContent.trim(),label);
          assert.equal(purchase(1).disabled,false);
        }
        const revised = {...other,prices:{CNY:7290,USD:null}};
        vm = {...vm,offers:[revised]};
        purchase(1).click(); await tick();
        assert.equal(opened.length,3,platform+' rejects stale price');
        await update([revised]);
        assert.match(cards()[0].textContent,/¥72[.,]9/);
        assert.equal(purchase(0).disabled,false);
        proMonthlyPoints = 500;
        for (const [product,days] of [['month',31],['quarter',93],['year',366]]) {
          await update([{...other,product,days}]);
          assert.ok(cards()[0].textContent.includes(days+' 天'));
          assert.match(cards()[0].textContent,/每 30 天 500 AI 点数.*1 GB 云同步/);
          assert.doesNotMatch(cards()[0].textContent,/永久进阶功能/);
        }
        const subscription = {...other,product:'month',days:30};
        for (const amount of [0, undefined, 500, 750, 0]) {
          proMonthlyPoints = amount;
          await update([betaBundle,subscription]);
          assert.match(cards()[0].textContent,/赠 2000 AI 点数/);
          assert.match(cards()[1].textContent,/1 GB 云同步/);
          if (amount) assert.ok(cards()[1].textContent.includes('每 30 天 '+amount+' AI 点数'),platform);
          else assert.doesNotMatch(cards()[1].textContent,/AI 点数|每 30 天/,platform);
        }
        console.log('PASS '+platform+' offer points: 0, omitted, 500, 750, 0, with lifetime and sync unchanged');
        if (reopen) {
          await leave(); await tick();
          offers = [{...betaBundle,id:'replacement'}];
          const before = requests;
          let finish; waitForProducts = new Promise(resolve=>{finish=resolve;});
          await reopen(); await tick();
          assert.equal(requests,before+1,platform+' refreshes a reopened account');
          assert.equal(order()[0],betaBundle.id,platform+' retains the catalogue while loading');
          const previousOpens = opened.length;
          purchase(0).click();
          assert.equal(opened.length, previousOpens+1);
          assert.ok(opened.at(-1).includes('offer='+betaBundle.id),'checkout opens synchronously');
          assert.equal(requests,before+1,'checkout does not fetch');
          finish(); await tick();
          assert.deepEqual(order(),['replacement','quarter'],platform);
          assert.equal(requests,before+1,'receiving a response does not trigger another refresh');
          console.log('PASS '+platform+' reopen: one request, cached checkout available during refresh, replacement rendered');
        }
        await update([]);
        vm={...vm,salesOpen:false};emit();await tick();assert.equal(host.querySelector('[data-plan-id="quarter"] button').disabled,true,platform+' follows the server flag');
        dispose();unsubscribe();service.dispose();host.remove();assert.equal(listeners.size,0,platform+' releases subscriptions');
        console.log('PASS '+platform+' plan entry: selected plan, double-click guard, server flag and entitlement boundary');
      }
    }`},bundle:true,platform:"node",target:"node22",format:"esm",outfile:output,packages:"external",jsx:"automatic",loader:{".md":"text",".svg":"dataurl",".webp":"dataurl",".txt":"text"},alias:{obsidian:path.join(root,"src/tests/obsidian-shim.ts")},logLevel:"silent"});
  globalThis.planEntryLinks=openedLinks;
  await (await import(pathToFileURL(output).href)).runTests();
  if(process.env.ECHOINK_PLAN_LINK_OUT) await writeFile(process.env.ECHOINK_PLAN_LINK_OUT,JSON.stringify(openedLinks,null,2)+"\n");
} finally {dom.window.close();await rm(run,{recursive:true,force:true});}
