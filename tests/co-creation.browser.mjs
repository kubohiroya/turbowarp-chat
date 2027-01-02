// Local integration with the Co-Creation test page, its real VM, four tabs and a dedicated Worker.
/* global window */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {env} from 'node:process';
import {test} from 'node:test';
import {URL, fileURLToPath, pathToFileURL} from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const co = resolve(env.CO_CREATION_DIR);
const load = file => import(pathToFileURL(resolve(co,'test/browser',file)));
const {build} = createRequire(resolve(co,'package.json'))('esbuild');
const {startRelay} = await import(pathToFileURL(resolve(env.PLUS_CHAT_DIR, 'demo/server.js')));
const {useBrowser} = await load('harness.ts');
const {twoPeople, own, show, busy, allSame} = await load('co-harness.ts');
const environment = useBrowser();

test('editing continues across project chat admission, messages and project stop', {timeout:90000}, async t => {
  const harness = environment();
  const {relay,port} = await startRelay(harness.base,0,'required');
  t.after(() => relay.dispose());
  const destination = 'ws://127.0.0.1:' + port;
  const pair = await twoPeople(harness,t,'project-chat',api => { api.tiles(); api.attach(); });
  const {a1:a,b1:b} = pair;
  const loader = await build({bundle:true,write:false,platform:'browser',stdin:{resolveDir:project,contents:`
    import {installEditorProjectChat} from './lib-module/browser-host.js';
    import {standalone} from './lib-module/standalone.js';
    import {Chat} from ${JSON.stringify(resolve(env.PLUS_CHAT_DIR,'dist/chat.js'))};
    const {vm} = window.coTest.instance();
    const destination = ${JSON.stringify(destination)};
    window.detach = installEditorProjectChat(vm.runtime,{document,Chat,destination,locale:'en'});
    window.chat = standalone({vm,extensions:{unsandboxed:true},Cast:{toString:String}});
    window.util = {thread:{}};
  `}});
  for (const page of [a,b]) {
    await page.addScriptTag({content:loader.outputFiles[0].text});
    page.setDefaultTimeout(6000);
  }
  const review = async (page, invitation) => {
    await page.evaluate(create => {
      const {chat,util} = window;
      window.entered = create ? chat.create({TITLE:'Separate room'},util) : chat.join({},util);
    }, !invitation);
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByText('Review project chat').click()]);
    popup.setDefaultTimeout(6000);
    await popup.getByLabel('Display name').fill(invitation ? 'Guest' : 'Host');
    if (invitation) await popup.getByLabel('Invitation').fill(invitation);
    await popup.getByText('Confirm',{exact:true}).click();
    return popup;
  };
  await own(a,'Sprite1');
  await show(a,'Sprite1');
  const owner = await review(a);
  await a.evaluate(async () => { await window.entered; window.chat.showInvitation({},window.util); });
  const code = await owner.locator('output').innerText();
  await review(b,code);
  await owner.getByText('Admit',{exact:true}).click();
  assert.equal(await b.evaluate(async () => {await window.entered; return window.chat.inRoom();}),true);
  await Promise.all([busy(a,'during',6),a.evaluate(() => window.chat.send({TEXT:'project message'},window.util))]);
  await b.waitForFunction(() => window.chat.history().includes('project message'));
  const data = await allSame(pair);
  assert.ok(!JSON.stringify(data).includes('project message'));
  assert.ok(!JSON.stringify(data).includes(code));
  await b.evaluate(() => window.coTest.instance().vm.stopAll());
  assert.deepEqual(await b.evaluate(() => [window.chat.phase({},window.util),window.chat.history(),window.coTest.state().linked]),
    ['out','[]',true]);
  await busy(a,'after',4);
  await allSame(pair);
  for (const page of [a,b]) await page.evaluate(() => window.detach());
});
