import { fits, limits, readMembers, Timeline } from './timeline.js';
import { refusal, roomCapability } from './transport.js';
const success = (value) => ({ ok: true, value });
const failure = (code) => ({ ok: false, code });
function safely(fn) {
    try {
        fn();
    }
    catch { /* Host callbacks must not interrupt cleanup or expose credentials. */ }
}
const systemClock = {
    after(ms, callback) {
        const timer = setTimeout(callback, ms);
        return () => clearTimeout(timer);
    }
};
export function createProjectChat(host = {}) {
    const clock = host.clock ?? systemClock;
    const listeners = new Set();
    const bindings = new Map();
    const pending = new Map();
    let members = new Map();
    let run;
    let phase = 'out';
    let disposed = false;
    let closing = false;
    function emit(event, forward = true) {
        const owner = run;
        Object.freeze(event);
        for (const fn of [...listeners]) {
            if (owner !== run)
                return;
            if (listeners.has(fn))
                safely(() => fn(event));
        }
        const source = bindings.get(event.kind);
        if (!forward || owner !== run || !host.events || !source?.size)
            return;
        let code = '';
        try {
            const result = host.events.tryEmit(source, event);
            if (result.full)
                code = 'EVENT_FULL';
            else if (result.unavailable)
                code = 'EVENT_UNAVAILABLE';
        }
        catch {
            code = 'EVENT_UNAVAILABLE';
        }
        if (code)
            emit({ kind: 'error', code }, event.kind !== 'error');
    }
    function change(next) {
        if (phase === next)
            return;
        phase = next;
        emit({ kind: 'phase', phase });
    }
    function stop(error, clear = true) {
        if (closing)
            return;
        closing = true;
        const previous = run;
        run = undefined;
        members.clear();
        if (previous) {
            previous.deadline?.();
            previous.retry?.();
            previous.lifetime.abort();
            previous.ready(failure(error ?? 'CANCELLED'));
            safely(() => previous.connection?.close());
            delete previous.connection;
            delete previous.timeline;
            delete previous.deadline;
            delete previous.retry;
        }
        for (const done of pending.values())
            done(failure('CANCELLED'));
        change('out');
        if (error)
            emit({ kind: 'error', code: error });
        if (clear || disposed) {
            listeners.clear();
            for (const group of bindings.values())
                for (const release of group.values())
                    release();
            bindings.clear();
        }
        closing = false;
    }
    function update(owner, next, first) {
        const previous = members;
        members = next;
        if (first)
            return;
        for (const member of previous.values()) {
            if (owner === run && !next.has(member.id))
                emit({ kind: 'left', member });
        }
        for (const member of next.values()) {
            if (owner === run && !previous.has(member.id))
                emit({ kind: 'joined', member });
        }
    }
    function receive(owner, frame) {
        if (owner !== run)
            return;
        const timeline = owner.timeline;
        const accept = (message) => {
            if (owner !== run || !timeline)
                return;
            const entry = timeline.append(message, members.get(message.from.id)?.online ?? false);
            if (!entry)
                return;
            if (entry.post.own)
                pending.get(message.id)?.(success(entry.post));
            if (entry.gap)
                emit({ kind: 'error', code: 'HISTORY_GAP' });
            if (owner === run)
                emit({ kind: 'message', post: entry.post });
        };
        switch (frame.type) {
            case 'waiting':
                if (!timeline)
                    change('waiting');
                break;
            case 'welcome': {
                const next = readMembers(frame.members);
                if (!next.has(frame.self) || (timeline && timeline.self !== frame.self) ||
                    !Array.isArray(frame.messages) || frame.messages.length > limits.messages) {
                    return stop('INVALID_FRAME');
                }
                owner.retry?.();
                owner.deadline?.();
                if (!timeline) {
                    owner.timeline = new Timeline(frame.self, frame.messages);
                    owner.ready(success(undefined));
                }
                update(owner, next, !timeline);
                if (timeline)
                    [...frame.messages].sort((a, b) => a.seq - b.seq).forEach(accept);
                if (owner === run)
                    change('in');
                break;
            }
            case 'members':
                if (timeline && phase === 'in') {
                    const next = readMembers(frame.members);
                    if (!next.has(timeline.self))
                        return stop('NOT_MEMBER');
                    update(owner, next, false);
                }
                break;
            case 'said':
                if (phase === 'in')
                    accept(frame.message);
                break;
            case 'rejected':
                pending.get(frame.id)?.(failure('REJECTED'));
                break;
            case 'refused':
                stop(refusal(frame.code), !!timeline);
                break;
            case 'left':
                stop();
                break;
            case 'disconnected':
                if (!timeline)
                    return stop('CONNECTION_FAILED', false);
                if (phase !== 'reconnecting') {
                    const me = members.get(timeline.self);
                    members.set(me.id, Object.freeze({ ...me, online: false }));
                    owner.deadline = clock.after(60000, () => { if (run === owner)
                        stop('EXPIRED'); });
                    change('reconnecting');
                }
                if (owner !== run)
                    return;
                owner.retry?.();
                owner.retry = clock.after(1000, () => {
                    if (owner !== run || phase !== 'reconnecting')
                        return;
                    try {
                        owner.connection?.resume(timeline.last);
                    }
                    catch {
                        stop('CONNECTION_FAILED');
                    }
                });
        }
    }
    function enter(title, signal) {
        const relay = host.relay;
        if (disposed || !relay || !roomCapability(host).available)
            return Promise.resolve(failure('UNAVAILABLE'));
        if (run || closing)
            return Promise.resolve(failure('BUSY'));
        if (signal.aborted)
            return Promise.resolve(failure('CANCELLED'));
        if (title !== undefined && !fits(title, limits.title))
            return Promise.resolve(failure('INVALID_TITLE'));
        return new Promise(resolve => {
            const lifetime = new AbortController();
            const cancel = () => { if (run === owner)
                stop('CANCELLED', false); };
            const owner = { lifetime, ready(result) {
                    signal.removeEventListener('abort', cancel);
                    resolve(result);
                } };
            run = owner;
            signal.addEventListener('abort', cancel, { once: true });
            change('connecting');
            const confirm = async () => {
                if (owner !== run)
                    return;
                const granted = await relay.confirm(Object.freeze({
                    ...(title === undefined ? { action: 'join' } : { action: 'create', title }),
                    destination: relay.destination, automaticSending: true, readableHistory: limits.messages,
                    leave: () => { if (owner === run)
                        stop(); }
                }), lifetime.signal);
                if (owner !== run)
                    return;
                if (!granted)
                    return cancel();
                if (granted.scope !== 'project')
                    return stop('DENIED', false);
                owner.connection = granted.connection;
                owner.deadline = clock.after(60000, () => { if (run === owner)
                    stop('EXPIRED', false); });
                granted.connection.start(frame => {
                    try {
                        receive(owner, frame);
                    }
                    catch {
                        if (owner === run)
                            stop('INVALID_FRAME');
                    }
                }, lifetime.signal);
            };
            void confirm().catch(() => { if (owner === run)
                stop('CONNECTION_FAILED', false); });
        });
    }
    return {
        create: (title, signal) => enter(title.trim(), signal),
        join: signal => enter(undefined, signal),
        phase: () => phase,
        members: () => [...members.values()],
        self() {
            const me = run?.timeline && members.get(run.timeline.self);
            return me ? success(me) : failure('NOT_CONNECTED');
        },
        history: () => run?.timeline?.posts.slice() ?? [],
        showInvitation() {
            if (phase !== 'in' || !run?.connection)
                return failure('NOT_CONNECTED');
            try {
                run.connection.showInvitation();
                return success(undefined);
            }
            catch {
                return failure('UNAVAILABLE');
            }
        },
        async send(value, signal) {
            if (!run?.connection || phase !== 'in')
                return failure('NOT_CONNECTED');
            if (signal.aborted)
                return failure('CANCELLED');
            const text = value.trim();
            if (!fits(text, limits.text))
                return failure('INVALID_TEXT');
            const id = crypto.randomUUID();
            const connection = run.connection;
            return new Promise(resolve => {
                const cancel = () => done(failure('CANCELLED'));
                const done = result => {
                    if (!pending.delete(id))
                        return;
                    signal.removeEventListener('abort', cancel);
                    timeout();
                    resolve(result);
                    if (!result.ok && result.code !== 'CANCELLED')
                        emit({ kind: 'error', code: result.code });
                };
                const timeout = clock.after(15000, () => done(failure('DELIVERY_UNKNOWN')));
                pending.set(id, done);
                signal.addEventListener('abort', cancel, { once: true });
                try {
                    if (!connection.say(id, text))
                        done(failure('REJECTED'));
                }
                catch {
                    done(failure('DELIVERY_UNKNOWN'));
                }
            });
        },
        subscribe(fn) {
            if (!disposed)
                listeners.add(fn);
            return () => { listeners.delete(fn); };
        },
        bindRoomEvent(kind, event) {
            if (disposed || !host.events)
                return failure('EVENT_UNAVAILABLE');
            const group = bindings.get(kind) ?? new Map();
            bindings.set(kind, group);
            try {
                const result = host.events.bind(group, event);
                if (!result.ok)
                    return failure('EVENT_UNAVAILABLE');
                const unbind = result.value;
                const release = () => {
                    if (group.delete(unbind))
                        safely(unbind);
                };
                if (!group.has(unbind))
                    group.set(unbind, release);
                return success(group.get(unbind));
            }
            catch {
                return failure('EVENT_UNAVAILABLE');
            }
        },
        leave: () => stop(),
        dispose() {
            if (!disposed) {
                disposed = true;
                stop();
            }
        }
    };
}
