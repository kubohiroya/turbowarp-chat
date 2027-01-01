import { describeExtension, isJapanese, listen, projectBoundaries, projectOpcode, startHats } from '@kubohiroya/turbowarp-runtime-adapter/extension';
import { eventMenu, eventMenus } from '@kubohiroya/turbowarp-runtime-adapter/ports';
import { extensionConfig } from './config.js';
import definitions from './block-definitions.json' with { type: 'json' };
const hats = {
    message: 'whenPost', joined: 'whenMember', left: 'whenMember', phase: 'whenPhase', error: 'whenError'
};
export class ChatExtension {
    constructor(scratch, api) {
        this.scratch = scratch;
        this.api = api;
        this.contexts = new WeakMap();
        this.errors = new WeakMap();
        this.waiting = new Set();
        this.disposed = false;
        this.stop = () => undefined;
        this.launch = (event) => {
            const runtime = this.scratch.vm?.runtime;
            if (!runtime)
                return;
            const local = hats[event.kind];
            const opcode = this.opcode(local);
            const match = event.kind === 'joined' || event.kind === 'left' ? { KIND: event.kind } : undefined;
            const attach = (thread) => {
                this.contexts.set(thread, event);
                if (event.kind === 'error')
                    this.errors.set(thread, event.code);
            };
            startHats(runtime, opcode, match, attach);
            if (event.kind === 'phase' && event.phase === 'out')
                this.unsubscribe = undefined;
        };
        this.reset = () => {
            this.unsubscribe?.();
            this.unsubscribe = undefined;
            this.errors = new WeakMap();
            this.contexts = new WeakMap();
            for (const controller of this.waiting)
                controller.abort();
            this.waiting.clear();
            this.api?.leave();
        };
        this.dispose = () => {
            if (this.disposed)
                return;
            this.disposed = true;
            this.stop();
            this.reset();
            this.api?.dispose();
        };
        this.menus = eventMenus([{ opcode: this.opcode('menu_events'), field: 'events' }]);
        const runtime = scratch.vm?.runtime;
        if (!runtime || !api)
            return;
        this.listen();
        this.stop = listen(runtime, projectBoundaries(this.reset));
    }
    listen() {
        if (!this.disposed && this.scratch.vm?.runtime) {
            this.unsubscribe ?? (this.unsubscribe = this.api?.subscribe(this.launch));
        }
    }
    opcode(local) {
        return projectOpcode(this.scratch, extensionConfig.id, local);
    }
    get japanese() { return isJapanese(this.scratch); }
    eventMenu() {
        this.menus(this.scratch.vm?.runtime);
        return eventMenu(this.scratch);
    }
    getInfo() {
        this.menus(this.scratch.vm?.runtime);
        const { japanese } = this;
        return {
            ...describeExtension(this.scratch, extensionConfig, definitions, 'チャット'),
            menus: Object.fromEntries(Object.entries(definitions.menus).map(([key, menu]) => [key, { ...menu, items: Array.isArray(menu.items)
                        ? menu.items.map(({ text, ja, value }) => ({ text: japanese ? ja : text, value })) : menu.items }]))
        };
    }
    hasProvider() { return !!this.api && !this.disposed; }
    inRoom() { return this.api?.phase() === 'in'; }
    phase(_, { thread }) {
        const event = this.contexts.get(thread);
        return event?.kind === 'phase' ? event.phase : this.api?.phase() ?? 'out';
    }
    members() { return JSON.stringify(this.api?.members() ?? []); }
    history() { return JSON.stringify(this.api?.history() ?? []); }
    count({ MODE }) {
        return this.api?.members().filter(member => MODE !== 'online' || member.online).length ?? 0;
    }
    self({ FIELD }, { thread }) {
        const result = this.api?.self();
        this.record(thread, result);
        return result?.ok ? result.value[FIELD === 'id' ? 'id' : 'name'] : '';
    }
    own(_, { thread }) {
        const event = this.contexts.get(thread);
        return event?.kind === 'message' && event.post.own;
    }
    postField({ FIELD }, { thread }) {
        const event = this.contexts.get(thread);
        if (event?.kind !== 'message')
            return '';
        switch (FIELD) {
            case 'sender': return event.post.from.name;
            case 'senderId': return event.post.from.id;
            case 'text':
            case 'id':
            case 'seq':
            case 'at': return event.post[FIELD];
            default: return '';
        }
    }
    memberField({ FIELD }, { thread }) {
        const event = this.contexts.get(thread);
        return event?.kind === 'joined' || event?.kind === 'left'
            ? event.member[FIELD === 'id' ? 'id' : 'name'] : '';
    }
    lastError(_, { thread }) { return this.errors.get(thread) ?? ''; }
    record(thread, result) {
        this.errors.set(thread, !result ? 'UNAVAILABLE' : result.ok ? '' : result.code);
    }
    async wait({ thread }, request) {
        if (!this.api || this.disposed)
            return this.record(thread);
        this.listen();
        const controller = new AbortController();
        this.waiting.add(controller);
        try {
            const result = await request(this.api, controller.signal);
            if (this.waiting.has(controller))
                this.record(thread, result);
        }
        finally {
            this.waiting.delete(controller);
        }
    }
    create({ TITLE }, util) {
        return this.wait(util, (api, signal) => api.create(this.scratch.Cast.toString(TITLE), signal));
    }
    join(_, util) { return this.wait(util, (api, signal) => api.join(signal)); }
    send({ TEXT }, util) {
        return this.wait(util, (api, signal) => api.send(this.scratch.Cast.toString(TEXT), signal));
    }
    showInvitation(_, { thread }) { this.record(thread, this.api?.showInvitation()); }
    bindRoomEvent({ KIND, EVENT }, { thread }) {
        this.record(thread, this.api?.bindRoomEvent(KIND, EVENT));
    }
    leave() {
        this.api?.leave();
        this.unsubscribe = undefined;
        this.contexts = new WeakMap();
        this.errors = new WeakMap();
    }
}
