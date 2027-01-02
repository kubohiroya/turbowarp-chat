import type {Member, Phase} from './api.js';
import {fits, limits} from './timeline.js';
import type {ChatHost, Confirmation, Frame, ProjectConnection, RelayMessage} from './transport.js';

type Knock = Readonly<{id: string; name: string}>;

/** Structural subset of Plus Editor Chat's public Chat API. Each run gets a fresh client. */
interface Client {
  create(name: string, options: {encrypted: true; title: string}): void;
  join(invitation: string, name: string): void;
  invitation(): string | undefined;
  admit(id: string): void;
  deny(id: string): void;
  setRecording?(active: boolean): boolean;
  say(text: string): boolean;
  subscribe(fn: () => void): () => void;
  snapshot(): {
    phase: Phase; self?: string; refusal?: string; encrypted?: boolean;
    recordingSupported?: true;
    members: readonly (Member & {recording?: true})[]; knocks: readonly Knock[];
    messages: readonly (RelayMessage & {unreadable?: boolean})[];
    pending: readonly {id: string; rejected: boolean}[];
  };
  leave(): void;
  dispose(): void;
}

export interface ProjectApproval {
  name: string;
  invitation?: string;
  showInvitation(code: string): void;
  /** Only host controls receive recording status. Never pass it to project scripts. */
  showRecording?(active: boolean): void;
  /** Replace the pending requests displayed outside the stage, including when empty. */
  review(requests: readonly Knock[], decide: (id: string, allow: boolean) => void): void;
}

export interface ProjectRelayOptions {
  destination: string;
  collaborationDestination?: string;
  recording?: {
    active(): boolean;
    subscribe(listener: (active: boolean) => void): () => void;
  };
  Chat: new (options: {relay: string}) => Client;
  /** Supply trusted off-stage controls and remove them when the signal aborts. */
  confirm(request: Confirmation, signal: AbortSignal): Promise<ProjectApproval | null>;
}

const encryptedCode = /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/u;

export function projectRelay(options: ProjectRelayOptions): NonNullable<ChatHost['relay']> {
  const {Chat, confirm} = options;
  const endpoint = new URL(options.destination);
  const destination = endpoint.origin;
  if (!(endpoint.protocol === 'wss:' || (endpoint.protocol === 'ws:' && endpoint.hostname === '127.0.0.1')) ||
      endpoint.href !== destination + '/' ||
      (options.collaborationDestination && new URL(options.collaborationDestination).host === endpoint.host)) {
    throw new TypeError('INVALID_PROJECT_RELAY');
  }
  const prefix = 'tw-project-v1:' + destination + '/';
  return {
    scope: 'project', destination,
    async confirm(request, signal) {
      if (signal.aborted || request.destination !== destination) return null;
      const approval = await confirm(request, signal);
      if (!approval || signal.aborted) return null;
      const name = approval.name.trim();
      const code = approval.invitation?.trim();
      const invitation = code?.startsWith(prefix) ? code.slice(prefix.length) : '';
      if (!fits(name, limits.name) || (request.action === 'join' && !encryptedCode.test(invitation))) {
        return {scope: 'project', connection: denied};
      }
      const connection = connect(new Chat({relay: destination}), request, approval, name, invitation, prefix, options.recording);
      return {scope: 'project', connection};
    }
  };
}

const denied: ProjectConnection = {
  start: receive => receive({type: 'refused', code: 'denied'}),
  resume() {}, say: () => false, showInvitation() {}, close() {}
};

function connect(client: Client, request: Confirmation, approval: ProjectApproval,
  name: string, invitation: string, prefix: string, recording: ProjectRelayOptions['recording']): ProjectConnection {
  let closed = false;
  let phase: Phase = 'connecting';
  let last = 0;
  let unsubscribe: (() => void) | undefined;
  let previousMembers: readonly Member[] | undefined;
  let previousKnocks: readonly Knock[] | undefined;
  const ids = new Map<string, string>();
  let stopRecording: (() => void) | undefined;
  let recordingShown = false;

  function sync(receive: (frame: Frame) => void) {
    if (closed) return;
    const state = client.snapshot();
    const previous = phase;
    phase = state.phase;
    if (phase === 'out') return receive(state.refusal ? {type: 'refused', code: state.refusal} : {type: 'left'});
    if (phase === 'waiting') return receive({type: 'waiting'});
    if (phase === 'reconnecting') {
      if (previous !== phase) receive({type: 'disconnected'});
      return;
    }
    if (phase !== 'in') return;
    const {self, members, knocks} = state;
    if (!self || !state.encrypted) return receive({type: 'refused', code: 'wrong-mode'});
    if (recording && previous !== 'in') {
      if (!state.recordingSupported || !client.setRecording) return receive({type: 'refused', code: 'wrong-mode'});
      // Notify the new socket even if recording started before joining or while reconnecting.
      const publish = (active: boolean) => {
        if (!closed && phase === 'in') client.setRecording!(active);
      };
      stopRecording ??= recording.subscribe(publish);
      if (recording.active()) publish(true);
    }
    const active = members.some(member => member.online && member.recording === true);
    if (active !== recordingShown) {
      recordingShown = active;
      approval.showRecording?.(active);
    }
    const changed = previousMembers !== members;
    previousMembers = members;
    const messages: RelayMessage[] = [];
    for (const message of state.messages.slice(-limits.messages)) {
      if (message.seq <= last) continue;
      last = message.seq;
      if (message.unreadable) return receive({type: 'refused', code: 'unreadable'});
      const {id, from, text, seq, at} = message;
      const own = from.id === self;
      messages.push({id: own ? ids.get(id) ?? id : id, from: {id: from.id, name: from.name}, text, seq, at});
      if (own) ids.delete(id);
    }
    if (previous !== 'in') receive({type: 'welcome', self, members, messages});
    else {
      if (changed) receive({type: 'members', members});
      for (const message of messages) receive({type: 'said', message});
    }
    for (const item of state.pending) {
      const id = ids.get(item.id);
      if (item.rejected && id) {
        ids.delete(item.id);
        receive({type: 'rejected', id});
      }
    }
    if (!closed && previousKnocks !== knocks) {
      previousKnocks = knocks;
      approval.review(knocks.map(({id, name}) => ({id, name})), (id, allow) => {
        if (closed || previousKnocks !== knocks || !knocks.some(k => k.id === id)) return;
        if (allow) client.admit(id);
        else client.deny(id);
      });
    }
  }

  return {
    start(receive) {
      unsubscribe = client.subscribe(() => {
        try { sync(receive); }
        catch { receive({type: 'refused', code: 'invalid'}); }
      });
      if (request.action === 'join') client.join(invitation, name);
      else client.create(name, {encrypted: true, title: request.title!});
    },
    // Chat already reconnects with its own membership and sequence cursor.
    resume() {},
    say(id, text) {
      if (closed || !client.say(text)) return false;
      const pending = client.snapshot().pending.at(-1);
      if (!pending) return false;
      ids.set(pending.id, id);
      return true;
    },
    showInvitation() {
      const code = client.invitation();
      if (closed || !code || !encryptedCode.test(code)) throw Error('UNAVAILABLE');
      approval.showInvitation(prefix + code);
    },
    close() {
      if (closed) return;
      closed = true;
      unsubscribe?.();
      try { stopRecording?.(); } finally {
        ids.clear();
        try { client.leave(); } finally { client.dispose(); }
      }
    }
  };
}
