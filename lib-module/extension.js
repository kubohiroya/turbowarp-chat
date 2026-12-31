import { extensionConfig } from './config.js';
import definitions from './block-definitions.json' with { type: 'json' };
const symbolsKey = Symbol.for('@kubohiroya/turbowarp-named-values/symbols/v1');
const resetEvents = ['PROJECT_STOP_ALL', 'PROJECT_LOADED', 'PROJECT_START'];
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
            // A separate thread per delivery preserves context across overlapping scripts.
            const engine = runtime.getThreadExecutionPort?.();
            if (engine && runtime.targets) {
                for (const target of runtime.targets) {
                    for (const id of target.blocks?.getScripts() ?? []) {
                        const block = target.blocks?.getBlock(id);
                        if (block?.opcode !== opcode || (match && block.fields?.KIND?.value !== match.KIND))
                            continue;
                        attach(engine.startScript(id, target));
                    }
                }
            }
            else {
                runtime.startHats?.(opcode, match)?.forEach(attach);
            }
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
            const runtime = this.scratch.vm?.runtime;
            const off = runtime?.off ?? runtime?.removeListener;
            for (const event of resetEvents)
                off?.call(runtime, event, this.reset);
            off?.call(runtime, 'RUNTIME_DISPOSED', this.dispose);
            this.reset();
            this.api?.dispose();
        };
        const runtime = scratch.vm?.runtime;
        if (!runtime || !api)
            return;
        this.listen();
        for (const event of resetEvents)
            runtime.on?.(event, this.reset);
        runtime.on?.('RUNTIME_DISPOSED', this.dispose);
    }
    listen() {
        if (!this.disposed && this.scratch.vm?.runtime) {
            this.unsubscribe ?? (this.unsubscribe = this.api?.subscribe(this.launch));
        }
    }
    opcode(local) {
        return this.scratch.extensions.projectOpcode?.(local) ?? extensionConfig.id + '_' + local;
    }
    get japanese() { return this.scratch.translate.language?.split('-')[0] === 'ja'; }
    symbols() {
        const runtime = this.scratch.vm?.runtime;
        const symbols = runtime && Reflect.get(runtime, symbolsKey);
        if (symbols?.registerMenu && this.provider !== symbols) {
            this.provider = symbols;
            symbols.registerMenu({ opcode: this.opcode('menu_events'), field: 'events', use: 'event' });
        }
        return symbols;
    }
    eventMenu() {
        const symbols = this.symbols();
        const vm = this.scratch.vm;
        const target = vm?.editingTarget ?? vm?.runtime.getEditingTarget?.();
        const items = target && symbols?.menuItems?.(target.id, 'event');
        return items?.length ? items : [{ text: this.japanese ? 'イベントなし' : '(no events)', value: '' }];
    }
    getInfo() {
        this.symbols();
        const japanese = this.japanese;
        return {
            id: extensionConfig.id,
            name: japanese ? 'チャット' : this.scratch.translate(definitions.extensionName),
            docsURI: extensionConfig.docsURI,
            blockIconURI: extensionConfig.blockIconURI,
            menus: Object.fromEntries(Object.entries(definitions.menus).map(([key, menu]) => [key, { ...menu, items: Array.isArray(menu.items)
                        ? menu.items.map(({ text, ja, value }) => ({ text: japanese ? ja : text, value })) : menu.items }])),
            blocks: definitions.blocks.map(block => ({
                opcode: block.opcode,
                ...(block.blockType === 'EVENT' ? { isEdgeActivated: false } : {}),
                blockType: this.scratch.BlockType[block.blockType] ?? 'event',
                text: japanese ? block.ja : this.scratch.translate(block.text),
                arguments: Object.fromEntries(Object.entries(block.arguments).map(([key, arg]) => [key, { ...arg, type: this.scratch.ArgumentType.STRING }]))
            }))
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
