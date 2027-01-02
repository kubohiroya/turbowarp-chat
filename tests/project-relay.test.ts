import {describe, expect, it, vi} from 'vitest';
import {createProjectChat, projectRelay, roomCapability, type ProjectApproval, type ProjectRelayOptions} from '../src/bundle-module.js';

const destination = 'wss://project.example';
const signal = new AbortController().signal;

function setup() {
  const started = vi.fn();
  const confirm = vi.fn<ProjectRelayOptions['confirm']>(async () => null);
  const options: ProjectRelayOptions = {
    destination, confirm,
    Chat: class {
      constructor() { started(); }
      create() {}
      join() {}
      invitation() { return undefined; }
      admit() {}
      deny() {}
      say() { return false; }
      subscribe() { return () => {}; }
      snapshot() { return {phase:'out' as const, members:[], knocks:[], messages:[], pending:[]}; }
      leave() {}
      dispose() {}
    }
  };
  const approve = (invitation: string): ProjectApproval =>
    ({name:'Sam', invitation, showInvitation:vi.fn(), review:vi.fn()});
  return {options, started, confirm, approve};
}

describe('project-only relay boundary', () => {
  it('rejects colliding, non-secure, credentialed and non-origin endpoints', () => {
    const {options, started, confirm} = setup();
    for (const invalid of ['ws://project.example', 'https://project.example', destination + '/rooms',
      destination + '?room=secret', 'wss://token@project.example']) {
      expect(() => projectRelay({...options, destination:invalid})).toThrow('INVALID_PROJECT_RELAY');
    }
    expect(() => projectRelay({...options, collaborationDestination:'wss://PROJECT.example:443/'})).toThrow();
    expect(started).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('creates no client on discovery, cancellation, unscoped or foreign invitations', async () => {
    const {options, started, confirm, approve} = setup();
    const relay = projectRelay(options);
    const api = createProjectChat({relay});
    expect(roomCapability({relay}).available).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(await api.join(signal)).toEqual({ok:false,code:'CANCELLED'});
    const code = 'a'.repeat(22) + '.' + 'b'.repeat(43);
    for (const invitation of [code, 'https://example.invalid/#twPlusChat='+code,
      'tw-project-v1:wss://other.example/'+code, 'tw-project-v1:'+destination+'/'+code.split('.')[0]]) {
      confirm.mockResolvedValueOnce(approve(invitation));
      expect(await api.join(signal)).toEqual({ok:false,code:'DENIED'});
    }
    expect(started).not.toHaveBeenCalled();
    expect(api.phase()).toBe('out');
  });

  it('ignores a late approval if the run ended while the host was asking', async () => {
    const {options, started, confirm, approve} = setup();
    const api = createProjectChat({relay:projectRelay(options)});
    let complete!: (approval: ProjectApproval) => void;
    confirm.mockImplementationOnce(() => new Promise(resolve => {complete=resolve;}));
    const joining = api.create('Class',signal);
    api.dispose();
    complete(approve(''));
    expect(await joining).toEqual({ok:false,code:'CANCELLED'});
    expect(confirm.mock.calls[0]![1].aborted).toBe(true);
    expect(started).not.toHaveBeenCalled();
  });
});

describe('recording status', () => {
  it('refuses a connection if the host requests notices but the relay lacks support', async () => {
    const {options, confirm, approve} = setup();
    const recording = {active: () => true, subscribe: vi.fn(() => vi.fn())};
    const leave = vi.fn();
    confirm.mockResolvedValueOnce(approve(''));
    const relay = projectRelay({...options,recording,Chat:class extends options.Chat {
      private notify = () => {};
      subscribe(fn: () => void) { this.notify = fn; return () => {}; }
      create() { this.notify(); }
      snapshot() {
        return {phase:'in' as const, encrypted:true, self:'one',
          members:[{id:'one',name:'Sam',online:true}], knocks:[], messages:[], pending:[]};
      }
      leave() { leave(); }
    }});
    const api = createProjectChat({relay});
    expect(await api.create('Class',signal)).toEqual({ok:false,code:'REFUSED'});
    expect(api.phase()).toBe('out');
    expect(recording.subscribe).not.toHaveBeenCalled();
    expect(leave).toHaveBeenCalledOnce();
  });
});
