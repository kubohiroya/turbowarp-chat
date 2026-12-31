import type {Member} from '../src/api.js';
import type {ChatHost, Confirmation, Frame, ProjectConnection, RelayMessage} from '../src/transport.js';

type Client = {member: Member; receive: (frame: Frame) => void};

/** One isolated room. Invitation selection and owner approval are simulated entirely in this host. */
export class MockRelay {
  clients = new Map<string, Client>();
  messages: RelayMessage[] = [];
  requests: Confirmation[] = [];
  sent: RelayMessage[] = [];
  invitations = 0;
  starts = 0;
  resumes: number[] = [];
  autoApprove = true;
  autoConfirm = true;
  holdMessages = false;
  rejectMessages = false;

  host(name: string): ChatHost {
    return {relay: {
      scope: 'project', destination: 'mock:project',
      confirm: async (request) => {
        this.requests.push(request);
        if (!this.autoConfirm) return null;
        const id = 'member-' + this.requests.length;
        const connection: ProjectConnection = {
          start: receive => {
            this.starts++;
            this.clients.set(id, {member: {id, name, online: false}, receive});
            this.waiting.add(id);
            if (request.action === 'join') receive({type: 'waiting'});
            if (request.action === 'create' || this.autoApprove) this.admit(id);
          },
          say: (messageId, text) => {
            const client = this.clients.get(id);
            if (!client?.member.online) return false;
            const message = {seq: this.sent.length + 1, id: messageId, from: client.member, text, at: Date.now()};
            this.sent.push(message);
            if (this.rejectMessages) client.receive({type: 'rejected', id: messageId});
            else if (!this.holdMessages) this.deliver(message);
            return true;
          },
          showInvitation: () => { this.invitations++; },
          resume: after => { this.resumes.push(after); this.admit(id, after); },
          close: () => {
            this.waiting.delete(id);
            if (this.clients.delete(id)) {
              this.broadcast({type: 'members', members: this.roster()});
            }
          }
        };
        return {scope: 'project', connection};
      }
    }};
  }

  waiting = new Set<string>();
  private roster() {
    return [...this.clients.values()].filter(c => !this.waiting.has(c.member.id)).map(c => c.member);
  }

  admit(id: string, after = 0) {
    const client = this.clients.get(id)!;
    this.waiting.delete(id);
    client.member = {...client.member, online: true};
    client.receive({type: 'welcome', self: id, members: this.roster(),
      messages: this.messages.filter(m => m.seq > after).slice(-500)});
    this.broadcast({type: 'members', members: this.roster()});
  }

  disconnect(id: string) {
    const client = this.clients.get(id)!;
    client.member = {...client.member, online: false};
    client.receive({type: 'disconnected'});
    this.broadcast({type: 'members', members: this.roster()});
  }

  deliver(message: RelayMessage) {
    this.messages.push(message);
    this.broadcast({type: 'said', message});
  }

  broadcast(frame: Frame) {
    for (const client of this.clients.values()) {
      if (client.member.online) client.receive(frame);
    }
  }
}
