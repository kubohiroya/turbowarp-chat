/* global AbortController, process, console */
// Optional integration test against the host's own VM and thread execution port.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createExtension, createProjectChat} from '../lib-module/bundle-module.js';
import {MockRelay} from './mock-relay.ts';

const require = createRequire(import.meta.url);
const source = path => require(process.env.SCRATCH_VM_PATH + '/src/' + path);
const VM = source('virtual-machine');
const Sprite = source('sprites/sprite');
const Blocks = source('engine/blocks');
const {createThreadExecutionPort} = require(process.env.LOADER_DIR + '/thread-execution.js');

for (const enabled of [false, true]) {
  const vm = new VM();
  const runtime = vm.runtime;
  vm.setCompilerOptions({enabled});
  const port = createThreadExecutionPort(runtime, {
    execute:source('engine/execute'), compilerExecute:source('compiler/jsexecute'),
    compatBlockUtility:source('compiler/compat-block-utility')
  });
  runtime.getThreadExecutionPort = () => port;
  const blocks = new Blocks(runtime), sprite = new Sprite(blocks, runtime);
  sprite.name = 'Cat';
  const target = sprite.createClone();
  runtime.targets.push(target);
  const scratch = {
    vm, extensions:{unsandboxed:true}, BlockType:source('extension-support/block-type'),
    ArgumentType:source('extension-support/argument-type'), translate:t=>t, Cast:source('util/cast')
  };
  const relay = new MockRelay();
  const api = createProjectChat(relay.host('Ada'));
  const peer = createProjectChat(relay.host('Sam'));
  const extension = createExtension(scratch, api);
  const registration = vm.extensionManager._registerInternalExtension(extension);
  vm.extensionManager._loadedExtensions.set(extension.getInfo().id, registration);
  target.createVariable('log', 'log', 'list', false);
  const list = target.variables.log.value;
  const create = (id,opcode,parent,next,fields={},inputs={}) =>
    blocks.createBlock({id,opcode,parent,next,fields,inputs,topLevel:!parent,shadow:false,x:0,y:0});
  create('hat','kubohiroyachat_whenPost',null,'append');
  create('append','data_addtolist','hat',null,{LIST:{name:'LIST',value:'log',id:'log',variableType:'list'}},
    {ITEM:{name:'ITEM',block:'data',shadow:null}});
  create('data','kubohiroyachat_postField','append',null,{FIELD:{name:'FIELD',value:'text'}});
  const signal = new AbortController().signal;
  await extension.create({TITLE:'team'}, {thread:{}});
  await peer.join(signal);
  await peer.send('first',signal);
  await peer.send('second',signal);
  relay.broadcast({type:'said',message:relay.sent[1]});
  assert.equal(runtime.threads.length,2);
  assert.equal(Boolean(runtime.threads[0].isCompiled),enabled);
  runtime._step();
  assert.deepEqual(list,['first','second']);
  runtime.stopAll();
  assert.equal(api.phase(),'out');
  await peer.send('after stop',signal);
  assert.equal(runtime.threads.length,0);
  vm.clear();
  assert.equal(vm.extensionManager.isExtensionLoaded(extension.getInfo().id),true);
  assert.equal(extension.hasProvider(),true);
  await extension.join({}, {thread:{}});
  assert.equal(api.phase(),'in');
  assert.deepEqual(api.history(),[]);
  runtime.stopAll();
  assert.equal(api.phase(),'out');
  extension.dispose();
  peer.dispose();
  vm.quit();
  console.log('Chat hats and stop passed with compiler enabled:', enabled);
}
