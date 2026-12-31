import type {Member, Post} from './api.js';
import type {RelayMessage} from './transport.js';

export const limits = {members: 20, id: 200, text: 2000, title: 30, name: 20, messages: 500} as const;

export function fits(value: string, limit: number): boolean {
  return typeof value === 'string' && value.length <= 2 * limit && !!value.trim() && [...value].length <= limit;
}

function requireValid(condition: boolean) {
  if (!condition) throw Error('Invalid relay frame');
}

export function readMembers(members: readonly Member[]) {
  requireValid(Array.isArray(members) && members.length <= limits.members);
  const result = new Map<string, Member>();
  for (const {id, name, online} of members) {
    requireValid(fits(id, limits.id) && fits(name, limits.name) && typeof online === 'boolean' && !result.has(id));
    result.set(id, Object.freeze({id, name, online}));
  }
  return result;
}

function sequence(seq: number) {
  requireValid(Number.isSafeInteger(seq) && seq > 0);
  return seq;
}

/** A receiving session owns public post IDs. Never expose a sender's wire message ID. */
export class Timeline {
  readonly session = crypto.randomUUID();
  readonly posts: Post[] = [];
  last = 0;

  constructor(readonly self: string, previous: readonly RelayMessage[]) {
    for (const message of previous) this.last = Math.max(this.last, sequence(message.seq));
  }

  append({seq, from, id, at, text}: RelayMessage, online: boolean) {
    if (sequence(seq) <= this.last) return;
    requireValid(fits(from.id, limits.id) && fits(from.name, limits.name) && fits(id, limits.id) &&
      fits(text, limits.text) && Number.isSafeInteger(at) && at >= 0);
    const post = Object.freeze({
      id: this.session + ':' + seq, seq, at, text, own: from.id === this.self,
      from: Object.freeze({id: from.id, name: from.name, online})
    });
    const gap = seq !== this.last + 1;
    this.last = seq;
    this.posts.push(post);
    if (this.posts.length > limits.messages) this.posts.shift();
    return {gap, post};
  }
}
