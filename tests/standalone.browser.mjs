// Build both extensions and Plus Editor Chat before running this loopback-only test.
/* global document, window, WebSocket */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {env} from 'node:process';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {URL, fileURLToPath, pathToFileURL} from 'node:url';
import {test} from 'node:test';

const {chromium} = createRequire(import.meta.url)(env.PLAYWRIGHT_PATH || 'playwright');
const {startRelay} = await import(pathToFileURL(resolve(env.PLUS_CHAT_DIR, 'demo/server.js')).href);
const root = fileURLToPath(new URL('../', import.meta.url));

// Exercise the recorder's actual tab crop when available, otherwise use a canvas.
async function startRecording() {
  const stage = document.querySelector('main canvas');
  const draw = stage.getContext('2d');
  draw.fillStyle = '#404040';
  draw.fillRect(0,0,stage.width,stage.height);
  let finish;
  if (window.recorder) {
    window.recorder.open();
  } else {
    const stream = stage.captureStream(20);
    const recorder = new window.MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
    const chunks = [];
    recorder.ondataavailable = e => chunks.push(e.data);
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    finish = async () => {
      recorder.stop();
      await stopped;
      stream.getTracks().forEach(track => track.stop());
      return new window.Blob(chunks,{type:'video/webm'});
    };
  }
  // Distinct backgrounds prove playback includes both sides of the invitation.
  async function paint(color) {
    draw.fillStyle = color;
    for (let i = 0; i < 5; i++) {
      draw.fillRect(0,0,stage.width,stage.height);
      await new Promise(resolve => window.setTimeout(resolve,80));
    }
  }
  window.paintWhileInviting = () => paint('#c0c0c0');
  window.checkRecording = async url => {
    const file = url ? await window.fetch(url).then(response => response.blob()) : await finish();
    const video = document.createElement('video');
    video.muted = true;
    video.src = window.URL.createObjectURL(file);
    const frames = [];
    const pixels = stage.cloneNode().getContext('2d',{willReadFrequently:true});
    const frame = () => {
      // Chromium can capture in CSS or physical pixels. Inspect every source pixel.
      const {videoWidth:width,videoHeight:height} = video;
      if (pixels.canvas.width !== width) pixels.canvas.width = width;
      if (pixels.canvas.height !== height) pixels.canvas.height = height;
      pixels.drawImage(video,0,0);
      const data = pixels.getImageData(0,0,width,height).data;
      const expected = data[0] < 128 ? 64 : 192;
      // Allow small codec and YUV conversion differences, but no text or controls.
      const clean = data.every((v,i) => i % 4 === 3 || Math.abs(v - expected) <= 5);
      frames.push(clean ? expected : -1);
      video.requestVideoFrameCallback(frame);
    };
    video.requestVideoFrameCallback(frame);
    try {
      const ended = new Promise((resolve,reject) => {
        video.onended = resolve;
        video.onerror = () => reject(Error('Recording playback failed'));
      });
      await video.play();
      await ended;
      const scale = video.videoWidth / stage.width;
      if (![1,2].includes(scale) || scale !== video.videoHeight / stage.height) throw Error('Wrong crop');
      return [...new Set(frames)];
    } finally {
      window.URL.revokeObjectURL(video.src);
    }
  };
  await paint('#404040');
}

test('two independent standalone clients with off-stage consent and a local Worker', {timeout:60000}, async t => {
  const server = createServer((_, response) => {
    response.setHeader('Content-Type', 'text/html');
    const imports = Object.fromEntries(['extension','ports'].map(name =>
      ['@kubohiroya/turbowarp-runtime-adapter/' + name, '/adapter/' + name + '.js']));
    imports['@kubohiroya/webrtc-group-chat/shared'] = '/shared/shared.js';
    response.end('<!doctype html><script type="importmap">' + JSON.stringify({imports}) + '</script><main data-gui-stage style="position:relative;width:480px;height:360px;overflow:hidden;margin-left:650px;background:#404040"><canvas width="480" height="360"></canvas></main>');
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const {relay, port} = await startRelay(origin, 0, 'required');
  t.after(() => relay.dispose());
  const destination = 'ws://127.0.0.1:' + port;
  const browser = await chromium.launch({headless:true,...(env.RECORDER_DIR ? {
    channel:'chromium', args:['--auto-accept-this-tab-capture']
  } : {})});
  t.after(() => browser.close());
  const errors = [];
  async function open() {
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', () => errors.push('page error'));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.href === origin + '/') return route.continue();
      if (env.RECORDER_DIR && url.href === origin + '/recorder.js') {
        return route.fulfill({path:resolve(env.RECORDER_DIR,'dist/index.mjs'),contentType:'text/javascript'});
      }
      if (url.origin === origin && /^\/adapter\/(extension|ports)\.js$/.test(url.pathname)) {
        return route.fulfill({path:resolve(root,'node_modules/@kubohiroya/turbowarp-runtime-adapter/dist', url.pathname.slice(9)),
          contentType:'text/javascript'});
      }
      if (url.origin === origin && /^\/shared\/[a-z-]+\.js$/.test(url.pathname)) {
        return route.fulfill({path:resolve(env.PLUS_CHAT_DIR,'node_modules/@kubohiroya/webrtc-group-chat/dist',url.pathname.slice(8)),
          contentType:'text/javascript'});
      }
      const match = /^\/(client|module)\/([a-z-]+\.(js|json))$/.exec(url.pathname);
      if (url.origin !== origin || !match) {
        errors.push('unexpected request');
        return route.abort();
      }
      return route.fulfill({path:resolve(match[1] === 'client' ? env.PLUS_CHAT_DIR + '/dist' : root + '/lib-module', match[2]),
        contentType:match[3] === 'js' ? 'text/javascript' : 'application/json'});
    });
    await page.goto(origin);
    await page.evaluate(async destination => {
      const {installEditorProjectChat} = await import('/module/bundle-module.js');
      const {Chat} = await import('/client/chat.js');
      const stage = document.querySelector('main');
      const sockets = window.sockets = [];
      class LocalChat extends Chat {
        constructor(options) {
          super({...options, retryDelays:[300], connect(url) {
            if (!url.startsWith(destination + '/v1/rooms/')) throw Error('Not on loopback');
            const socket = new WebSocket(url);
            sockets.push(socket);
            return socket;
          }});
        }
      }
      const listeners = new window.EventTarget();
      const runtime = {
        on:(kind,fn) => listeners.addEventListener(kind,fn),
        off:(kind,fn) => listeners.removeEventListener(kind,fn),
        startHats:() => []
      };
      window.boundary = kind => listeners.dispatchEvent(new window.Event(kind));
      const watchers = window.watchers = new Set();
      let active = false;
      window.record = next => { active = next; for (const fn of watchers) fn(next); };
      const recording = {
        active: () => active,
        subscribe(fn) { watchers.add(fn); return () => watchers.delete(fn); }
      };
      window.detach = installEditorProjectChat(runtime,{destination, Chat:LocalChat, document, recording});
      window.Scratch = {
        vm:{runtime}, extensions:{unsandboxed:true,register:ext=>{window[ext.getInfo().id] = ext;}},
        renderer:{addOverlay:el=>stage.append(el),removeOverlay:el=>el.remove()},
        translate:x=>x, Cast:{toString:String}, BlockType:{}, ArgumentType:{}
      };
    }, destination);
    await page.addScriptTag({path:resolve(root,'dist/turbowarp-chat.js')});
    await page.addScriptTag({path:resolve(env.CHAT_UI_DIR,'dist/turbowarp-chat-ui.js')});
    await page.evaluate(() => {
      const chat = window.chat = window.kubohiroyachat;
      const ui = window.ui = window.kubohiroyachatui;
      const util = window.util = {thread:{}};
      ui.createView({VIEW:'class'}, util);

      window.renderPost = ({kind,post}) => {
        if (kind !== 'message') return;
        const args = {VIEW:'class', SPEAKER:post.from.id, NAME:post.from.name, SIDE:post.own ? 'right':'left'};
        ui.setSpeaker(args, util);
        ui.appendById({...args, ID:post.id, TEXT:post.text}, util);
      };
      window.enter = create => {
        chat.api.subscribe(window.renderPost);
        window.entered = create ? chat.create({TITLE:'Lesson'},util) : chat.join({},util);
      };
    });
    return page;
  }

  const a = await open();
  const click = (p, name) => p.getByRole('button',{name,exact:true}).click();
  const result = p => p.evaluate(async () => {
    await window.entered;
    return window.chat.lastError({},window.util);
  });
  await a.evaluate(() => window.enter(true));
  await a.evaluate(() => {
    window.popup = window.open;
    window.open = () => null;
  });
  await click(a,'Review project chat');
  assert.ok((await a.getByRole('status').innerText()).includes('Allow pop-ups'));
  await a.evaluate(() => { window.open = window.popup; });
  await click(a,'Cancel');
  assert.equal(await result(a),'CANCELLED');
  assert.equal(await a.evaluate(() => window.sockets.length),0);
  await a.evaluate(() => window.enter(true));
  const review = async page => {
    const [popup] = await Promise.all([page.waitForEvent('popup'),click(page,'Review project chat')]);
    popup.setDefaultTimeout(5000);
    const disclosure = await popup.locator('body').innerText();
    for (const item of [destination,'automatically','500','recorded']) assert.ok(disclosure.includes(item));
    assert.ok(await popup.getByRole('button',{name:'Confirm'}).isDisabled());
    await popup.getByLabel('Display name').fill('Sam');
    return popup;
  };
  if (env.RECORDER_DIR) {
    await a.evaluate(async () => {
      const {attachRecorder} = await import('/recorder.js');
      window.recorder = attachRecorder({document,locale:'en'});
      window.recorder.recording.subscribe(window.record);
    });
  }
  const owner = await review(a);
  assert.equal(await a.evaluate(() => window.sockets.length),0);
  await click(owner,'Confirm');
  assert.equal(await result(a),'');
  await a.bringToFront();
  await a.evaluate(startRecording);
  if (env.RECORDER_DIR) {
    await click(a,'Stage');
    await click(a,'Start recording');
    await a.getByText(/^1s$/).waitFor();
    await owner.getByText(/Recording in progress/).waitFor();
  }
  const clip = () => a.locator('main').screenshot();
  const before = await clip();
  await a.evaluate(() => window.chat.showInvitation({},window.util));
  const code = await owner.locator('output').innerText();
  assert.ok(code.startsWith('tw-project-v1:'));
  assert.deepEqual(await clip(),before);
  assert.ok(!(await a.locator('body').innerText()).includes(code));
  assert.equal(await a.locator('output').count(),0);
  await owner.locator('output').waitFor({state:'visible'});
  await a.evaluate(() => window.paintWhileInviting());
  let url;
  if (env.RECORDER_DIR) {
    await click(a,'Stop recording');
    await owner.getByText(/Recording in progress/).waitFor({state:'hidden'});
    url = await a.getByRole('link',{name:'Save'}).getAttribute('href');
    assert.ok(url.startsWith('blob:'));
  }
  assert.deepEqual(await a.evaluate(url => window.checkRecording(url),url),[64,192]);
  if (env.RECORDER_DIR) await a.evaluate(() => window.recorder.dispose());
  assert.ok((await owner.locator('output').innerText()) === code);
  await click(owner,'Hide invitation');
  assert.equal(await owner.locator('output').count(),0);
  const b = await open();
  await b.evaluate(() => window.enter(false));
  const refused = await review(b);
  await refused.close();
  assert.equal(await result(b),'CANCELLED');
  assert.equal(await b.evaluate(() => window.sockets.length),0);
  await b.evaluate(() => window.enter(false));
  const invalid = await review(b);
  await invalid.getByLabel('Invitation').fill('https://editor.example/#twPlusChat=ignored');
  await click(invalid,'Confirm');
  assert.equal(await result(b),'DENIED');
  assert.equal(await b.evaluate(() => window.sockets.length),0);
  let guest;
  for (const allow of [false,true]) {
    await b.evaluate(() => window.enter(false));
    guest = await review(b);
    await guest.getByLabel('Invitation').fill(code);
    await click(guest,'Confirm');
    await click(owner,allow ? 'Admit':'Deny');
    assert.equal(await result(b),allow ? '' : 'DENIED');
  }
  const members = await b.evaluate(() => JSON.parse(window.chat.members()));
  assert.deepEqual(members.map(m=>m.name),['Sam','Sam']);
  assert.notEqual(members[0].id,members[1].id);
  await a.evaluate(() => window.record(true));
  await guest.getByText(/Recording in progress/).waitFor();
  await b.getByText(/Recording in progress/).waitFor();
  assert.deepEqual(await b.evaluate(() => JSON.parse(window.chat.members())),members);
  assert.equal(await b.evaluate(() => window.chat.history()),'[]');
  await a.evaluate(() => window.record(false));
  await guest.getByText(/Recording in progress/).waitFor({state:'hidden'});
  await b.evaluate(() => window.record(true));
  await owner.getByText(/Recording in progress/).waitFor();
  const say = (p,text) => p.evaluate(TEXT => window.chat.send({TEXT},window.util),text);
  await say(a,'Hello');
  await b.waitForFunction(() => window.chat.api.history().length === 1);
  await b.evaluate(() => window.sockets.at(-1).close());
  await b.waitForFunction(() => window.chat.api.phase() === 'reconnecting');
  await say(a,'Again');
  await b.waitForFunction(() => window.chat.inRoom() && window.chat.api.history().length === 2);
  await owner.getByText(/Recording in progress/).waitFor();
  assert.equal(await b.evaluate(() => window.watchers.size),1);
  await say(b,'<img src="ignored">');
  for (const page of [a,b]) {
    await page.waitForFunction(() => window.chat.api.history().length === 3);
    assert.deepEqual(await page.evaluate(() => {
      window.ui.showView({VIEW:'class',AREA:'full'},window.util);
      for (const post of window.chat.api.history()) window.renderPost({kind:'message',post});
      return JSON.parse(window.ui.history({VIEW:'class'},window.util)).entries.map(e=>e.line.text);
    }),['Hello','Again','<img src="ignored">']);
    assert.equal(await page.locator('main img').count(),0);
    assert.ok(!(await page.locator('main').innerText()).includes(code));
    assert.ok(!(await page.evaluate(() => window.chat.history())).includes(code));
  }
  await b.evaluate(() => window.boundary('PROJECT_STOP_ALL'));
  await owner.getByText(/Recording in progress/).waitFor({state:'hidden'});
  assert.equal(await b.evaluate(() => window.watchers.size),0);
  await b.evaluate(() => window.boundary('PROJECT_START'));
  await b.evaluate(() => window.enter(false));
  const returning = await review(b);
  await returning.getByLabel('Invitation').fill(code);
  await click(returning,'Confirm');
  await click(owner,'Admit');
  assert.equal(await result(b),'');
  await owner.getByText(/Recording in progress/).waitFor();
  assert.equal(await b.evaluate(() => window.chat.history()),'[]');
  await b.evaluate(() => window.boundary('PROJECT_LOADED'));
  await owner.getByText(/Recording in progress/).waitFor({state:'hidden'});
  assert.equal(await b.evaluate(() => window.watchers.size),0);
  await a.waitForFunction(() => window.chat.count({MODE:'all'}) === 1);
  // A fresh request can still be cancelled from the off-stage controls.
  await b.evaluate(() => window.enter(true));
  const last = await review(b);
  await click(last,'Confirm');
  assert.equal(await result(b),'');
  await click(b,'Leave');
  assert.equal(await b.evaluate(() => window.watchers.size),0);
  const closed = owner.waitForEvent('close');
  await a.evaluate(() => window.detach());
  await closed;
  for (const p of [a,b]) {
    await p.waitForFunction(() => window.sockets.every(s => s.readyState === WebSocket.CLOSED));
    assert.equal(await p.locator('[data-project-chat] > *').count(),0);
    assert.equal(await p.evaluate(() => window.watchers.size),0);
    assert.equal(await p.evaluate(() => window.chat.history()),'[]');
  }
  assert.deepEqual(errors,[]);
});
