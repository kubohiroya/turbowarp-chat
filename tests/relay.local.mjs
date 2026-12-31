/* global process, WebSocket, AbortController */
// Exercise the public Chat client against its real Worker on loopback only.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {createProjectChat, projectRelay} from '../lib-module/bundle-module.js';

const load = file => import(pathToFileURL(resolve(process.env.PLUS_CHAT_DIR, file)).href);
const {Chat, invitedRoom} = await load('dist/index.js');
const {startRelay} = await load('demo/server.js');
const origin = 'https://project.example';
async function until(fn) {
  for (let i = 0; i < 500; i++) {
    if (fn()) return;
    await delay(10);
  }
  assert.fail('Timed out waiting for local chat');
}

test('project invitations, admission, confirmed delivery and reconnect through the Worker', {timeout: 30000}, async t => {
  const {relay, port} = await startRelay(origin, 0, 'required');
  const destination = 'ws://127.0.0.1:' + port;
  t.after(() => relay.dispose());
  const signal = new AbortController().signal;
  function open() {
    const sockets = [];
    const controls = {code:'', decide: undefined, leave: undefined};
    class Client extends Chat {
      constructor(options) {
        assert.deepEqual(options, {relay: destination});
        super({...options, retryDelays:[50], connect(url) {
          assert.ok(url.startsWith(destination + '/v1/rooms/'));
          const socket = new WebSocket(url, {headers:{Origin:origin}});
          sockets.push(socket);
          return socket;
        }});
      }
    }
    const api = createProjectChat({relay: projectRelay({
      destination, Chat: Client,
      async confirm(request, lifetime) {
        assert.equal(request.destination, destination);
        assert.equal(request.automaticSending, true);
        assert.equal(request.readableHistory, 500);
        controls.leave = request.leave;
        lifetime.addEventListener('abort', () => { controls.code = ''; controls.decide = undefined; });
        return {
          name:'Sam', invitation:controls.code,
          showInvitation(code) { controls.code = code; },
          review(requests, decide) {
            controls.decide = requests.length ? allow => decide(requests[0].id, allow) : undefined;
          }
        };
      }
    })});
    t.after(() => api.dispose());
    return {api, controls, sockets};
  }
  const a = open(), b = open();
  assert.equal(a.sockets.length, 0);
  assert.ok((await a.api.create('Class',signal)).ok);
  assert.ok(a.api.showInvitation().ok);
  const code = a.controls.code;
  assert.ok(code.startsWith('tw-project-v1:'));
  assert.equal(invitedRoom('https://editor.example/#twPlusChat=' + code),undefined);
  for (const invalid of [code.split('/').at(-1), code.replace(destination,'wss://other.example')]) {
    b.controls.code = invalid;
    assert.deepEqual(await b.api.join(signal), {ok:false,code:'DENIED'});
    assert.equal(b.sockets.length, 0);
  }
  assert.ok((await a.api.send('before',signal)).ok);
  b.controls.code = code;
  const joining = b.api.join(signal);
  await until(() => a.controls.decide && b.api.phase() === 'waiting');
  a.controls.decide(true);
  assert.ok((await joining).ok);
  assert.equal(b.api.members().length, 2);
  assert.notEqual(a.api.self().value.id,b.api.self().value.id);
  assert.deepEqual(b.api.history(),[]);
  const posts = await Promise.all([a.api.send('hello',signal),a.api.send('again',signal)]);
  assert.deepEqual(posts.map(p => p.value.text),['hello','again']);
  await until(() => b.api.history().length === 2);
  b.sockets[0].close();
  await until(() => b.api.phase() === 'reconnecting');
  assert.ok((await a.api.send('welcome back',signal)).ok);
  await until(() => b.api.phase() === 'in' && b.api.history().length === 3);
  assert.ok((await b.api.send('reply',signal)).ok);
  await until(() => a.api.history().length === 5);
  assert.deepEqual(b.api.history().map(p => [p.text,p.own]),[['hello',false],['again',false],['welcome back',false],['reply',true]]);
  assert.ok(!JSON.stringify(b.api.history()).includes(code));
  b.controls.leave();
  await until(() => a.api.members().length === 1);
  assert.equal(b.api.phase(),'out');
  assert.deepEqual(b.api.history(),[]);
  assert.equal(b.controls.code,'');
  a.controls.leave();
  assert.equal(a.controls.code,'');
});
