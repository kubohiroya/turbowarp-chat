import { fits, limits } from './timeline.js';
const encryptedCode = /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/u;
export function projectRelay(options) {
    const { Chat, confirm } = options;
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
            if (signal.aborted || request.destination !== destination)
                return null;
            const approval = await confirm(request, signal);
            if (!approval || signal.aborted)
                return null;
            const name = approval.name.trim();
            const code = approval.invitation?.trim();
            const invitation = code?.startsWith(prefix) ? code.slice(prefix.length) : '';
            if (!fits(name, limits.name) || (request.action === 'join' && !encryptedCode.test(invitation))) {
                return { scope: 'project', connection: denied };
            }
            const connection = connect(new Chat({ relay: destination }), request, approval, name, invitation, prefix, options.recording);
            return { scope: 'project', connection };
        }
    };
}
const denied = {
    start: receive => receive({ type: 'refused', code: 'denied' }),
    resume() { }, say: () => false, showInvitation() { }, close() { }
};
function connect(client, request, approval, name, invitation, prefix, recording) {
    let closed = false;
    let phase = 'connecting';
    let last = 0;
    let unsubscribe;
    let previousMembers;
    let previousKnocks;
    const ids = new Map();
    let stopRecording;
    let recordingShown = false;
    function sync(receive) {
        if (closed)
            return;
        const state = client.snapshot();
        const previous = phase;
        phase = state.phase;
        if (phase === 'out')
            return receive(state.refusal ? { type: 'refused', code: state.refusal } : { type: 'left' });
        if (phase === 'waiting')
            return receive({ type: 'waiting' });
        if (phase === 'reconnecting') {
            if (previous !== phase)
                receive({ type: 'disconnected' });
            return;
        }
        if (phase !== 'in')
            return;
        const { self, members, knocks } = state;
        if (!self || !state.encrypted)
            return receive({ type: 'refused', code: 'wrong-mode' });
        if (recording && previous !== 'in') {
            if (!state.recordingSupported || !client.setRecording)
                return receive({ type: 'refused', code: 'wrong-mode' });
            // Notify the new socket even if recording started before joining or while reconnecting.
            const publish = (active) => {
                if (!closed && phase === 'in')
                    client.setRecording(active);
            };
            stopRecording ?? (stopRecording = recording.subscribe(publish));
            if (recording.active())
                publish(true);
        }
        const active = members.some(member => member.online && member.recording === true);
        if (active !== recordingShown) {
            recordingShown = active;
            approval.showRecording?.(active);
        }
        const changed = previousMembers !== members;
        previousMembers = members;
        const messages = [];
        for (const message of state.messages.slice(-limits.messages)) {
            if (message.seq <= last)
                continue;
            last = message.seq;
            if (message.unreadable)
                return receive({ type: 'refused', code: 'unreadable' });
            const { id, from, text, seq, at } = message;
            const own = from.id === self;
            messages.push({ id: own ? ids.get(id) ?? id : id, from: { id: from.id, name: from.name }, text, seq, at });
            if (own)
                ids.delete(id);
        }
        if (previous !== 'in')
            receive({ type: 'welcome', self, members, messages });
        else {
            if (changed)
                receive({ type: 'members', members });
            for (const message of messages)
                receive({ type: 'said', message });
        }
        for (const item of state.pending) {
            const id = ids.get(item.id);
            if (item.rejected && id) {
                ids.delete(item.id);
                receive({ type: 'rejected', id });
            }
        }
        if (!closed && previousKnocks !== knocks) {
            previousKnocks = knocks;
            approval.review(knocks.map(({ id, name }) => ({ id, name })), (id, allow) => {
                if (closed || previousKnocks !== knocks || !knocks.some(k => k.id === id))
                    return;
                if (allow)
                    client.admit(id);
                else
                    client.deny(id);
            });
        }
    }
    return {
        start(receive) {
            unsubscribe = client.subscribe(() => {
                try {
                    sync(receive);
                }
                catch {
                    receive({ type: 'refused', code: 'invalid' });
                }
            });
            if (request.action === 'join')
                client.join(invitation, name);
            else
                client.create(name, { encrypted: true, title: request.title });
        },
        // Chat already reconnects with its own membership and sequence cursor.
        resume() { },
        say(id, text) {
            if (closed || !client.say(text))
                return false;
            const pending = client.snapshot().pending.at(-1);
            if (!pending)
                return false;
            ids.set(pending.id, id);
            return true;
        },
        showInvitation() {
            const code = client.invitation();
            if (closed || !code || !encryptedCode.test(code))
                throw Error('UNAVAILABLE');
            approval.showInvitation(prefix + code);
        },
        close() {
            if (closed)
                return;
            closed = true;
            unsubscribe?.();
            try {
                stopRecording?.();
            }
            finally {
                ids.clear();
                try {
                    client.leave();
                }
                finally {
                    client.dispose();
                }
            }
        }
    };
}
