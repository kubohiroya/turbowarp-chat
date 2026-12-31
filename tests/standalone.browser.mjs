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

// Capture a real WebM from the test host's stage canvas. This does not exercise
// production compositing or screen sharing. Keep the recording in memory.
async function startRecording() {
  const stage = document.querySelector('main canvas');
  const draw = stage.getContext('2d');
  const stream = stage.captureStream(20);
  const recorder = new window.MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
  const chunks = [];
  recorder.ondataavailable = e => chunks.push(e.data);
  const stopped = new Promise(resolve => { recorder.onstop = resolve; });
  // Distinct backgrounds prove playback includes both sides of the invitation.
  async function paint(color) {
    draw.fillStyle = color;
    for (let i = 0; i < 5; i++) {
      draw.fillRect(0,0,stage.width,stage.height);
      await new Promise(resolve => window.setTimeout(resolve,80));
    }
  }
  window.finishRecording = async () => {
    await paint('#c0c0c0');
    recorder.stop();
    await stopped;
    stream.getTracks().forEach(track => track.stop());
    const file = new window.Blob(chunks,{type:'video/webm'});
    const video = document.createElement('video');
    video.muted = true;
    video.src = window.URL.createObjectURL(file);
    const frames = [];
    const pixels = stage.cloneNode().getContext('2d',{willReadFrequently:true});
    const frame = () => {
      pixels.drawImage(video,0,0);
      const data = pixels.getImageData(0,0,stage.width,stage.height).data;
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
        video.onerror = () => reject(Error('WebM playback failed'));
      });
      await video.play();
      await ended;
      return [...new Set(frames)];
    } finally {
      window.URL.revokeObjectURL(video.src);
    }
  };
  recorder.start();
  await paint('#404040');
}

test('two independent standalone clients with off-stage consent and a local Worker', {timeout:60000}, async t => {
  const server = createServer((_, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><main style="position:relative;width:480px;height:360px;overflow:hidden"><canvas width="480" height="360"></canvas></main><aside></aside>');
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const {relay, port} = await startRelay(origin, 0, 'required');
  t.after(() => relay.dispose());
  const destination = 'ws://127.0.0.1:' + port;
  const browser = await chromium.launch({headless:true});
  t.after(() => browser.close());
  const errors = [];
  async function open() {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', () => errors.push('page error'));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.href === origin + '/') return route.continue();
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
      const {provideProjectChat, projectRelay} = await import('/module/bundle-module.js');
      const {Chat} = await import('/client/chat.js');
      const stage = document.querySelector('main'), controls = document.querySelector('aside');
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
      // Only these test-host controls know the invitation. Stage blocks cannot supply it.
      const relay = projectRelay({destination, Chat:LocalChat, confirm(request, signal) {
        controls.innerHTML = '<p></p><input aria-label="Invitation"><button>Confirm</button><button>Cancel</button>';
        controls.querySelector('p').textContent = request.destination + ' — Sam, automatic sending, readable history: ' + request.readableHistory;
        return new Promise(resolve => {
          signal.addEventListener('abort', () => { controls.replaceChildren(); resolve(null); }, {once:true});
          const [yes, no] = controls.querySelectorAll('button');
          no.onclick = () => resolve(null);
          yes.onclick = () => {
            const invitation = controls.querySelector('input').value;
            controls.innerHTML = '<button>Leave</button><output></output><div></div>';
            controls.querySelector('button').onclick = request.leave;
            resolve({name:'Sam', invitation,
              showInvitation(code) { controls.querySelector('output').textContent = code; },
              review(requests, decide) {
                const list = controls.querySelector('div');
                list.replaceChildren();
                for (const {id} of requests) for (const allow of [false,true]) {
                  const button = document.createElement('button');
                  button.textContent = allow ? 'Admit' : 'Deny';
                  button.onclick = () => decide(id, allow);
                  list.append(button);
                }
              }});
          };
        });
      }});
      const runtime = {startHats:() => []};
      window.detach = provideProjectChat(runtime,{relay});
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
      ui.showView({VIEW:'class', AREA:'full'}, util);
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

  const a = await open(), b = await open();
  const click = (p, name) => p.getByRole('button',{name,exact:true}).click();
  const result = p => p.evaluate(async () => {
    await window.entered;
    return window.chat.lastError({},window.util);
  });
  await a.evaluate(() => window.enter(true));
  await click(a,'Cancel');
  assert.equal(await result(a),'CANCELLED');
  assert.equal(await a.evaluate(() => window.sockets.length),0);
  await a.evaluate(() => window.enter(true));
  await click(a,'Confirm');
  assert.equal(await result(a),'');
  await a.evaluate(startRecording);
  const clip = () => a.locator('main').screenshot();
  const before = await clip();
  await a.evaluate(() => window.chat.showInvitation({},window.util));
  const code = await a.locator('output').innerText();
  assert.ok(code.startsWith('tw-project-v1:'));
  assert.deepEqual(await clip(),before);
  await a.locator('output').waitFor({state:'visible'});
  assert.deepEqual(await a.evaluate(() => window.finishRecording()),[64,192]);
  assert.ok((await a.locator('output').innerText()) === code);
  for (const allow of [false,true]) {
    await b.evaluate(() => window.enter(false));
    await b.getByLabel('Invitation').fill(code);
    await click(b,'Confirm');
    await click(a,allow ? 'Admit':'Deny');
    assert.equal(await result(b),allow ? '' : 'DENIED');
  }
  const members = await b.evaluate(() => JSON.parse(window.chat.members()));
  assert.deepEqual(members.map(m=>m.name),['Sam','Sam']);
  assert.notEqual(members[0].id,members[1].id);
  const say = (p,text) => p.evaluate(TEXT => window.chat.send({TEXT},window.util),text);
  await say(a,'Hello');
  await b.waitForFunction(() => window.chat.api.history().length === 1);
  await b.evaluate(() => window.sockets.at(-1).close());
  await b.waitForFunction(() => window.chat.api.phase() === 'reconnecting');
  await say(a,'Again');
  await b.waitForFunction(() => window.chat.inRoom() && window.chat.api.history().length === 2);
  await say(b,'<img src="ignored">');
  for (const page of [a,b]) {
    await page.waitForFunction(() => window.chat.api.history().length === 3);
    assert.deepEqual(await page.evaluate(() => {
      for (const post of window.chat.api.history()) window.renderPost({kind:'message',post});
      return JSON.parse(window.ui.history({VIEW:'class'},window.util)).entries.map(e=>e.line.text);
    }),['Hello','Again','<img src="ignored">']);
    assert.equal(await page.locator('main img').count(),0);
    assert.ok(!(await page.locator('main').innerText()).includes(code));
    assert.ok(!(await page.evaluate(() => window.chat.history())).includes(code));
  }
  await click(b,'Leave');
  await a.waitForFunction(() => window.chat.count({MODE:'all'}) === 1);
  await a.evaluate(() => window.detach());
  for (const p of [a,b]) {
    await p.waitForFunction(() => window.sockets.every(s => s.readyState === WebSocket.CLOSED));
    assert.equal(await p.locator('aside').innerText(),'');
    assert.equal(await p.evaluate(() => window.chat.history()),'[]');
  }
  assert.deepEqual(errors,[]);
});
