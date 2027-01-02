// #437 / #461. A local, trusted Plus Editor build and two real browser contexts.
// Never pass a public deployment or a production relay to this test.
/* global window, document, vm, console */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {env} from 'node:process';
import {test} from 'node:test';
import {URL, fileURLToPath, pathToFileURL} from 'node:url';

const {chromium} = createRequire(import.meta.url)(env.PLAYWRIGHT_PATH || 'playwright');
const {startRelay} = await import(pathToFileURL(resolve(env.PLUS_CHAT_DIR, 'demo/server.js')).href);
const root = fileURLToPath(new URL('../', import.meta.url));
const site = new URL(env.SITE);
assert.equal(site.hostname, '127.0.0.1');
const directories = {
  module: resolve(root, 'lib-module'), client: resolve(env.PLUS_CHAT_DIR, 'dist'),
  adapter: resolve(root, 'node_modules/@kubohiroya/turbowarp-runtime-adapter/dist'),
  ev: resolve(env.EVENTS_DIR, 'dist'), nv: resolve(env.NAMED_VALUES_DIR, 'dist'), dist: resolve(root, 'dist')
};

async function open(browser, destination, errors) {
  const page = await browser.newPage({locale:'en-US', viewport:{width:1360,height:880}});
  page.setDefaultTimeout(10000);
  page.on('pageerror', () => errors.push('page error'));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== site.origin && url.origin !== 'http://localhost:8000') return route.abort();
    const match = /^\/(client|module|adapter|ev|nv|dist)\/([a-z-]+\.(js|json))$/.exec(url.pathname);
    if (!match) return url.origin === site.origin ? route.continue() : route.abort();
    return route.fulfill({headers:{'access-control-allow-origin':site.origin}, path:resolve(directories[match[1]], match[2]),
      contentType:match[3] === 'js' ? 'text/javascript' : 'application/json'});
  });
  await page.goto(new URL('editor.html',site).href, {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => globalThis.vm?.runtime?.targets.length > 1, null, {timeout:40000});
  await page.evaluate(async destination => {
    const map = document.createElement('script');
    map.type = 'importmap';
    map.textContent = JSON.stringify({imports:Object.fromEntries(['ports','extension'].map(name =>
      ['@kubohiroya/turbowarp-runtime-adapter/' + name, '/adapter/' + name + '.js']))});
    document.head.appendChild(map);
    const {provideBrowserProjectChat} = await import('/module/bundle-module.js');
    const {Chat} = await import('/client/chat.js');
    const controls = document.createElement('aside');
    controls.style.cssText = 'position:fixed;top:0;left:0;background:white;z-index:2147483646';
    document.body.appendChild(controls);
    const {runtime,extensionManager:manager} = vm;
    // The stage changes when loading another project. Never hold on to its old event port.
    const endpoint = () => runtime[Symbol.for('@kubohiroya/turbowarp-events/events/v1')].forTarget(runtime.getTargetForStage());
    window.detach = provideBrowserProjectChat(runtime,{Chat,destination,controls,locale:'en',events:{
      bind:(source,event) => endpoint().bind(source,event),
      tryEmit:(source,event) => endpoint().tryEmit(source,event)
    }});
    for (const file of ['nv/turbowarp-named-values.js','ev/turbowarp-events.js','dist/turbowarp-chat.js']) {
      await manager.loadExtensionURL('http://localhost:8000/' + file);
    }
    const chat = window.chat = vm.getHostParts().dispatch.services[manager._loadedExtensions.get('kubohiroyachat')];
    if (!chat?.hasProvider()) throw Error('Missing chat provider');
    const project = window.project = JSON.parse(vm.toJSON());
    project.targets[0].extensionStorage = {kubohiroyanamedvalues:{version:1,
      definitions:[{id:'post',kind:'symbol',name:'post',scope:'global',use:'event'}]}};
    project.extensions = ['kubohiroyanamedvalues','kubohiroyaevents','kubohiroyachat'];
    await vm.loadProject(project);
    const util = window.util = {thread:{}};
    window.posts = [];
    const event = {symbolId:'post'};
    window.start = owner => {
      if (!endpoint().receive(event,'room',ctx => window.posts.push(ctx.data)).ok) throw Error('No receiver');
      chat.bindRoomEvent({KIND:'message',EVENT:event},util);
      if (chat.lastError({},util)) throw Error('Cannot bind event');
      window.connecting = owner ? chat.create({TITLE:'Lesson'},util) : chat.join({},util);
    };
    window.sources = () => endpoint().sources(event).value?.length;
  },destination);
  return page;
}

async function review(page, owner) {
  await page.evaluate(first => window.start(first), owner);
  const [popup] = await Promise.all([page.waitForEvent('popup'),page.getByText('Review project chat',{exact:true}).click()]);
  await popup.getByLabel('Display name').fill('Sam');
  return popup;
}

const click = (page,name) => page.getByRole('button',{name,exact:true}).click();

test('a confirmed message reaches Events once and does not cross a VM boundary', {timeout:90000}, async t => {
  const {relay, port} = await startRelay(site.origin,0,'required');
  t.after(() => relay.dispose());
  const browser = await chromium.launch({headless:true,args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']});
  t.after(() => browser.close());
  const destination = 'ws://127.0.0.1:' + port, errors = [];
  const a = await open(browser,destination,errors), b = await open(browser,destination,errors);
  const owner = await review(a,true);
  await click(owner,'Confirm');
  await a.evaluate(() => window.connecting);
  await a.evaluate(() => window.chat.showInvitation({},window.util));
  const code = await owner.locator('output').innerText();
  for (const end of ['stopAll','greenFlag','loadProject']) {
    const guest = await review(b,false);
    await guest.getByLabel('Invitation').fill(code);
    await click(guest,'Confirm');
    await click(owner,'Admit');
    await b.evaluate(() => window.connecting);
    assert.equal(await b.evaluate(() => window.sources()),1);
    await a.evaluate(() => window.chat.send({TEXT:'message'},window.util));
    await b.waitForFunction(() => window.posts.length === 1);
    assert.deepEqual(await b.evaluate(() => window.posts.map(p => [p.kind,p.post.text])),[['message','message']]);
    assert.equal(await b.evaluate(() => JSON.stringify(window.posts).includes('tw-project-v1:')),false);
    await b.evaluate(async end => {
      window.posts.length = 0;
      if (end === 'loadProject') await vm.loadProject(window.project);
      else vm[end]();
    },end);
    await a.waitForFunction(() => window.chat.count({MODE:'all'}) === 1);
    await a.evaluate(() => window.chat.send({TEXT:'late'},window.util));
    assert.deepEqual(await b.evaluate(() => [
      window.sources(),window.posts.length,window.chat.api.phase(),window.chat.history()
    ]),[0,0,'out','[]']);
    console.log('Verified',end);
  }
  await a.evaluate(() => window.detach());
  await b.evaluate(() => window.detach());
  assert.deepEqual(errors,[]);
});
