import {EventEmitter} from 'node:events';
import {createProjectChat} from '../src/session.js';
import {MockRelay} from './mock-relay.js';
import {describe, expect, it, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {parseExtensionBuildSettings} from '@kubohiroya/turbowarp-extension-manifest/build-profile';
import {bundleModuleMetadata, createExtension, type ProjectChat, type ScratchApi} from '../src/bundle-module.js';
import {extensionConfig} from '../src/config.js';
import definitions from '../src/block-definitions.json' with {type: 'json'};

function host(language: string): ScratchApi {
  return {
    extensions: {unsandboxed: false, register: vi.fn()},
    BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean', HAT: 'hat'},
    ArgumentType: {STRING: 'string', NUMBER: 'number', BOOLEAN: 'Boolean'},
    Cast: {toString: String, toNumber: Number, toBoolean: Boolean},
    translate: Object.assign((message: string | {default: string}) =>
      typeof message === 'string' ? message : message.default, {language})
  };
}

describe('Chat', () => {
  it('matches the build settings, block definition and icon', () => {
    expect(parseExtensionBuildSettings(extensionConfig).id).toBe('kubohiroyachat');
    expect(bundleModuleMetadata.id).toBe(extensionConfig.id);
    expect(extensionConfig.blockIconURI).toBe('data:image/svg+xml;base64,' +
      readFileSync('assets/block-icon.svg').toString('base64'));
    const scratch = host('en');
    const instance = createExtension(scratch);
    expect(scratch.extensions.register).not.toHaveBeenCalled();
    expect(instance.getInfo().blocks).toHaveLength(21);
    expect(instance.getInfo().blocks[0]).toEqual({
      opcode: 'hasProvider', blockType: 'Boolean', text: definitions.blocks[0]!.text, arguments: {}
    });
    expect(instance.hasProvider()).toBe(false);
  });

  it('keeps provider state per instance and never calls it during inspection', () => {
    const provider = new Proxy({} as ProjectChat, {get() { throw Error('unexpected provider access'); }});
    const scratch = host('ja-JP');
    const connected = createExtension(scratch, provider);
    expect(connected.getInfo().name).toBe('チャット');
    expect(connected.getInfo().blocks[0]?.text).toBe('チャット API に接続している');
    expect(connected.api).toBe(provider);
    expect(connected.hasProvider()).toBe(true);
    expect(createExtension(scratch).hasProvider()).toBe(false);
  });
});

it('keeps each post, member, phase and last result on its own thread and stops pending work on VM reset', async () => {
  const relay = new MockRelay();
  const api = createProjectChat(relay.host('Ada'));
  const peer = createProjectChat(relay.host('Sam'));
  const scratch = host('ja');
  const starts: {opcode: string; thread: object; fields?: Record<string,string> | undefined}[] = [];
  const runtime = Object.assign(new EventEmitter(), {
    startHats(opcode: string, fields?: Record<string,string>) {
      const thread = {};
      starts.push({opcode, thread, fields});
      return [thread];
    }
  });
  scratch.vm = {runtime};
  const ext = createExtension(scratch, api);
  const me = {thread:{}}, other = {thread:{}};
  const by = (name: string) => starts.filter(s => s.opcode === 'kubohiroyachat_' + name);
  expect(ext.getInfo().blocks.filter(b=>b.blockType==='event').every(b=>b.isEdgeActivated===false)).toBe(true);
  expect(ext.getInfo().blocks[1]!.text).toContain('部屋');
  await ext.create({TITLE:'class'}, me);
  await peer.join(new AbortController().signal);
  expect(ext.phase({}, by('whenPhase')[0]!)).toBe('connecting');
  expect(ext.phase({}, me)).toBe('in');
  expect(ext.memberField({FIELD:'name'}, by('whenMember')[0]!)).toBe('Sam');
  expect(by('whenMember')[0]?.fields).toEqual({KIND:'joined'});
  expect(ext.count({MODE:'online'})).toBe(2);
  await ext.send({TEXT:'first'}, me);
  await peer.send('second', new AbortController().signal);
  await ext.send({TEXT:''},other);
  const [one,two] = by('whenPost');
  expect(ext.postField({FIELD:'text'}, one!)).toBe('first');
  expect(ext.postField({FIELD:'sender'}, two!)).toBe('Sam');
  expect(ext.own({}, one!)).toBe(true);
  expect(ext.own({}, two!)).toBe(false);
  expect(ext.lastError({}, me)).toBe('');
  expect(ext.lastError({}, other)).toBe('INVALID_TEXT');
  relay.holdMessages = true;
  const pending = ext.send({TEXT:'cancel'}, me);
  runtime.emit('PROJECT_STOP_ALL');
  await pending;
  relay.deliver(relay.sent[2]!);
  expect(ext.history()).toBe('[]');
  expect(ext.postField({FIELD:'text'}, one!)).toBe('');
  expect(ext.lastError({}, other)).toBe('');
  expect(by('whenPost')).toHaveLength(2);
  relay.holdMessages = false;
  relay.autoConfirm = false;
  await ext.join({}, me);
  expect(ext.lastError({},me)).toBe('CANCELLED');
  relay.autoConfirm = true;
  await ext.join({}, me);
  await ext.send({TEXT:'resumed'}, me);
  expect(by('whenPost')).toHaveLength(3);
  runtime.emit('RUNTIME_DISPOSED');
  expect(ext.history()).toBe('[]');
  expect(ext.hasProvider()).toBe(true);
  expect(ext.inRoom()).toBe(false);
  await ext.join({}, me);
  await ext.send({TEXT:'new project'}, me);
  expect(by('whenPost')).toHaveLength(4);
  expect(ext.postField({FIELD:'text'}, by('whenPost')[3]!)).toBe('new project');
  ext.dispose();
  expect(runtime.listenerCount('RUNTIME_DISPOSED')).toBe(0);
  expect(runtime.listenerCount('PROJECT_STOP_ALL')).toBe(0);
  expect(ext.hasProvider()).toBe(false);
  peer.dispose();
});

it('uses the project event menu without connecting or adding a second event source', async () => {
  const relay = new MockRelay();
  const runtime = {getEditingTarget: () => ({id:'stage'})};
  const scratch = host('ja');
  scratch.vm = {runtime};
  scratch.extensions.projectOpcode = local => 'saved_' + local;
  const registerMenu = vi.fn();
  const menuItems = vi.fn(() => [{text:'新着', value:'id:新着'}]);
  const release = vi.fn();
  const events = {
    bind: vi.fn(() => ({ok:true as const, value:release})),
    tryEmit: vi.fn(() => ({accepted:1, full:0, unavailable:0}))
  };
  const ext = createExtension(scratch, createProjectChat({...relay.host('Ada'),events}));
  expect(ext.eventMenu()[0]?.value).toBe('');
  Reflect.set(runtime, Symbol.for('@kubohiroya/turbowarp-named-values/symbols/v1'), {registerMenu, menuItems});
  expect(ext.getInfo().menus.events).toEqual({acceptReporters:true,items:'eventMenu'});
  expect(ext.eventMenu()).toEqual([{text:'新着',value:'id:新着'}]);
  expect(registerMenu).toHaveBeenCalledExactlyOnceWith({opcode:'saved_menu_events',field:'events',use:'event'});
  expect(menuItems).toHaveBeenCalledWith('stage','event');
  expect(relay.starts).toBe(0);
  expect(events.bind).not.toHaveBeenCalled();
  const u = {thread:{}};
  ext.bindRoomEvent({KIND:'message',EVENT:'id:新着'},u);
  expect(events.bind).toHaveBeenCalledExactlyOnceWith(expect.anything(),'id:新着');
  await ext.create({TITLE:'class'},u);
  await ext.send({TEXT:'hello'},u);
  relay.broadcast({type:'said',message:relay.sent[0]!});
  expect(events.tryEmit).toHaveBeenCalledTimes(1);
  expect(relay.sent).toHaveLength(1);
  ext.dispose();
  expect(release).toHaveBeenCalledTimes(1);
});

it('keeps the standalone host opt-in, per VM, revocable and free of implicit connections', async () => {
  const {provideProjectChat, standalone} = await import('../src/standalone.js');
  const runtime = new EventEmitter();
  const relay = new MockRelay();
  const scratch = {...host('en'), vm:{runtime}};
  const util = {thread:{}};
  const unconfigured = standalone(scratch);
  expect(() => provideProjectChat(runtime, {})).toThrow('UNAVAILABLE');
  const remove = provideProjectChat(runtime, relay.host('Sam'));
  expect(() => provideProjectChat(runtime, relay.host('Other'))).toThrow('BUSY');
  expect(standalone(scratch).hasProvider()).toBe(false);
  scratch.extensions.unsandboxed = true;
  expect(standalone({...scratch, vm:{runtime:new EventEmitter()}}).hasProvider()).toBe(false);
  await unconfigured.join({}, util);
  expect(unconfigured.lastError({}, util)).toBe('UNAVAILABLE');
  const ext = standalone(scratch);
  expect(ext.hasProvider()).toBe(true);
  runtime.emit('PROJECT_START');
  expect(relay.requests).toEqual([]);
  await ext.create({TITLE:'Class'}, util);
  expect(ext.inRoom()).toBe(true);
  const replacement = standalone(scratch);
  expect(ext.hasProvider()).toBe(false);
  expect(relay.clients.size).toBe(0);
  await replacement.join({}, util);
  expect(relay.clients.size).toBe(1);
  remove();
  expect(runtime.eventNames()).toEqual([]);
  expect(replacement.hasProvider()).toBe(false);
  expect(relay.clients.size).toBe(0);
  const second = provideProjectChat(runtime, relay.host('New'));
  remove();
  const latest = standalone(scratch);
  expect(latest.hasProvider()).toBe(true);
  latest.dispose();
  expect(runtime.eventNames()).toEqual([]);
  second();
});

it('revokes a retained project API even without an extension shutdown handler', async () => {
  const {provideProjectChat} = await import('../src/standalone.js');
  const runtime = new EventEmitter();
  const relay = new MockRelay();
  const remove = provideProjectChat(runtime, relay.host('Sam'));
  const port = Reflect.get(runtime, Symbol.for('@kubohiroya/turbowarp-chat/project/v1'));
  const {api} = port.acquire();
  remove();
  expect(await api.join(new AbortController().signal)).toEqual({ok:false,code:'UNAVAILABLE'});
  expect(relay.requests).toEqual([]);
  expect(port.acquire()).toBeUndefined();
});
