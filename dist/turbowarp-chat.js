// Name: TurboWarp Chat
// ID: kubohiroyachat
// Description: Manage project chat rooms, invitations and messages independently of the user interface.
// By: Hiroya Kubo
// License: MPL-2.0
// Unsandboxed: optional

(function (Scratch) {
  'use strict';

// src/config.ts
var extensionConfig = Object.freeze({
	id: "kubohiroyachat",
	slug: "turbowarp-chat",
	name: "TurboWarp Chat",
	description: "Manage project chat rooms, invitations and messages independently of the user interface.",
	author: "Hiroya Kubo",
	license: "MPL-2.0",
	unsandboxed: false,
	docsURI: "https://github.com/kubohiroya/turbowarp-chat#readme",
	blockIconURI: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0OCA0OCI+PHJlY3Qgd2lkdGg9IjQ4IiBoZWlnaHQ9IjQ4IiByeD0iMTIiIGZpbGw9IiMzMDU1QTgiLz48ZyBzdHJva2U9IndoaXRlIiBmaWxsPSJub25lIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiIHN0cm9rZS13aWR0aD0iMyI+PHBhdGggZD0iTTggMTBoMjN2MTZIMTlsLTcgNnYtNkg4WiBNMzYgMThoNHYxN2gtNHY1bC03LTVIMTl2LTQiLz48L2c+PC9zdmc+Cg=="
});
var block_definitions_default = {
	extensionName: "Chat",
	blocks: [
		{
			"opcode": "hasProvider",
			"blockType": "BOOLEAN",
			"text": "Chat API connected?",
			"ja": "チャット API に接続している",
			"arguments": {}
		},
		{
			"opcode": "create",
			"blockType": "COMMAND",
			"text": "create room [TITLE] and wait",
			"ja": "部屋 [TITLE] を作って待つ",
			"arguments": { "TITLE": {
				"type": "STRING",
				"defaultValue": "team"
			} }
		},
		{
			"opcode": "join",
			"blockType": "COMMAND",
			"text": "join by invitation and wait",
			"ja": "招待で参加して待つ",
			"arguments": {}
		},
		{
			"opcode": "showInvitation",
			"blockType": "COMMAND",
			"text": "show invitation",
			"ja": "招待画面を開く",
			"arguments": {}
		},
		{
			"opcode": "leave",
			"blockType": "COMMAND",
			"text": "leave room",
			"ja": "退出する",
			"arguments": {}
		},
		{
			"opcode": "inRoom",
			"blockType": "BOOLEAN",
			"text": "in room?",
			"ja": "参加している",
			"arguments": {}
		},
		{
			"opcode": "phase",
			"blockType": "REPORTER",
			"text": "connection state",
			"ja": "接続状態",
			"arguments": {}
		},
		{
			"opcode": "self",
			"blockType": "REPORTER",
			"text": "my [FIELD]",
			"ja": "自分の [FIELD]",
			"arguments": { "FIELD": {
				"type": "STRING",
				"menu": "member"
			} }
		},
		{
			"opcode": "count",
			"blockType": "REPORTER",
			"text": "count [MODE] members",
			"ja": "[MODE] の人数",
			"arguments": { "MODE": {
				"type": "STRING",
				"menu": "count"
			} }
		},
		{
			"opcode": "members",
			"blockType": "REPORTER",
			"text": "members JSON",
			"ja": "参加者 JSON",
			"arguments": {}
		},
		{
			"opcode": "send",
			"blockType": "COMMAND",
			"text": "send [TEXT] and wait for confirmation",
			"ja": "[TEXT] を送って確定を待つ",
			"arguments": { "TEXT": {
				"type": "STRING",
				"defaultValue": "hello"
			} }
		},
		{
			"opcode": "whenPost",
			"blockType": "EVENT",
			"text": "when a post is confirmed",
			"ja": "発言が確定したとき",
			"arguments": {}
		},
		{
			"opcode": "postField",
			"blockType": "REPORTER",
			"text": "post [FIELD]",
			"ja": "発言の [FIELD]",
			"arguments": { "FIELD": {
				"type": "STRING",
				"menu": "post"
			} }
		},
		{
			"opcode": "own",
			"blockType": "BOOLEAN",
			"text": "my post?",
			"ja": "自分の発言",
			"arguments": {}
		},
		{
			"opcode": "whenMember",
			"blockType": "EVENT",
			"text": "when a member [KIND]",
			"ja": "参加者が [KIND] したとき",
			"arguments": { "KIND": {
				"type": "STRING",
				"menu": "change"
			} }
		},
		{
			"opcode": "memberField",
			"blockType": "REPORTER",
			"text": "member [FIELD]",
			"ja": "参加者の [FIELD]",
			"arguments": { "FIELD": {
				"type": "STRING",
				"menu": "member"
			} }
		},
		{
			"opcode": "whenPhase",
			"blockType": "EVENT",
			"text": "when connection state changes",
			"ja": "接続状態が変わったとき",
			"arguments": {}
		},
		{
			"opcode": "history",
			"blockType": "REPORTER",
			"text": "post history JSON",
			"ja": "発言履歴 JSON",
			"arguments": {}
		},
		{
			"opcode": "lastError",
			"blockType": "REPORTER",
			"text": "last chat error",
			"ja": "直前のチャットエラー",
			"arguments": {}
		},
		{
			"opcode": "whenError",
			"blockType": "EVENT",
			"text": "when a chat error occurs",
			"ja": "チャットエラーが発生したとき",
			"arguments": {}
		},
		{
			"opcode": "bindRoomEvent",
			"blockType": "COMMAND",
			"text": "emit [EVENT] on [KIND]",
			"ja": "[KIND] 時にイベント [EVENT] を送る",
			"arguments": {
				"EVENT": {
					"type": "STRING",
					"menu": "events"
				},
				"KIND": {
					"type": "STRING",
					"menu": "kind"
				}
			}
		}
	],
	menus: {
		"member": {
			"acceptReporters": false,
			"items": [{
				"value": "id",
				"text": "ID",
				"ja": "ID"
			}, {
				"value": "name",
				"text": "name",
				"ja": "名前"
			}]
		},
		"count": {
			"acceptReporters": false,
			"items": [{
				"value": "all",
				"text": "all",
				"ja": "全員"
			}, {
				"value": "online",
				"text": "online",
				"ja": "オンライン"
			}]
		},
		"post": {
			"acceptReporters": false,
			"items": [
				{
					"value": "text",
					"text": "text",
					"ja": "本文"
				},
				{
					"value": "sender",
					"text": "sender",
					"ja": "送信者"
				},
				{
					"value": "senderId",
					"text": "sender ID",
					"ja": "送信者ID"
				},
				{
					"value": "id",
					"text": "post ID",
					"ja": "発言ID"
				},
				{
					"value": "seq",
					"text": "sequence",
					"ja": "連番"
				},
				{
					"value": "at",
					"text": "time (ms)",
					"ja": "時刻 (ms)"
				}
			]
		},
		"change": {
			"acceptReporters": false,
			"items": [{
				"value": "joined",
				"text": "joins",
				"ja": "入室"
			}, {
				"value": "left",
				"text": "leaves",
				"ja": "退出"
			}]
		},
		"kind": {
			"acceptReporters": false,
			"items": [
				{
					"value": "message",
					"text": "confirmed post",
					"ja": "発言確定"
				},
				{
					"value": "joined",
					"text": "join",
					"ja": "入室"
				},
				{
					"value": "left",
					"text": "leave",
					"ja": "退出"
				},
				{
					"value": "phase",
					"text": "state change",
					"ja": "状態変化"
				},
				{
					"value": "error",
					"text": "error",
					"ja": "エラー"
				}
			]
		},
		"events": {
			"acceptReporters": true,
			"items": "eventMenu"
		}
	}
};
// src/extension.ts
var symbolsKey = Symbol.for("@kubohiroya/turbowarp-named-values/symbols/v1");
var resetEvents = [
	"PROJECT_STOP_ALL",
	"PROJECT_LOADED",
	"PROJECT_START",
	"RUNTIME_DISPOSED"
];
var hats = {
	message: "whenPost",
	joined: "whenMember",
	left: "whenMember",
	phase: "whenPhase",
	error: "whenError"
};
var ChatExtension = class {
	constructor(scratch, api) {
		this.scratch = scratch;
		this.api = api;
		this.contexts = /* @__PURE__ */ new WeakMap();
		this.errors = /* @__PURE__ */ new WeakMap();
		this.waiting = /* @__PURE__ */ new Set();
		this.disposed = false;
		this.launch = (event) => {
			const runtime = this.scratch.vm?.runtime;
			if (!runtime) return;
			const local = hats[event.kind];
			const opcode = this.opcode(local);
			const match = event.kind === "joined" || event.kind === "left" ? { KIND: event.kind } : void 0;
			const attach = (thread) => {
				this.contexts.set(thread, event);
				if (event.kind === "error") this.errors.set(thread, event.code);
			};
			const engine = runtime.getThreadExecutionPort?.();
			if (engine && runtime.targets) for (const target of runtime.targets) for (const id of target.blocks?.getScripts() ?? []) {
				const block = target.blocks?.getBlock(id);
				if (block?.opcode !== opcode || match && block.fields?.KIND?.value !== match.KIND) continue;
				attach(engine.startScript(id, target));
			}
			else runtime.startHats?.(opcode, match)?.forEach(attach);
			if (event.kind === "phase" && event.phase === "out") this.unsubscribe = void 0;
		};
		this.reset = () => {
			this.unsubscribe?.();
			this.unsubscribe = void 0;
			this.errors = /* @__PURE__ */ new WeakMap();
			this.contexts = /* @__PURE__ */ new WeakMap();
			for (const controller of this.waiting) controller.abort();
			this.waiting.clear();
			this.api?.leave();
		};
		this.dispose = () => {
			if (this.disposed) return;
			this.disposed = true;
			const runtime = this.scratch.vm?.runtime;
			const off = runtime?.off ?? runtime?.removeListener;
			for (const event of resetEvents) off?.call(runtime, event, this.reset);
			this.reset();
			this.api?.dispose();
		};
		const runtime = scratch.vm?.runtime;
		if (!runtime || !api) return;
		this.listen();
		for (const event of resetEvents) runtime.on?.(event, this.reset);
	}
	listen() {
		if (!this.disposed && this.scratch.vm?.runtime) this.unsubscribe ?? (this.unsubscribe = this.api?.subscribe(this.launch));
	}
	opcode(local) {
		return this.scratch.extensions.projectOpcode?.(local) ?? extensionConfig.id + "_" + local;
	}
	get japanese() {
		return this.scratch.translate.language?.split("-")[0] === "ja";
	}
	symbols() {
		const runtime = this.scratch.vm?.runtime;
		const symbols = runtime && Reflect.get(runtime, symbolsKey);
		if (symbols?.registerMenu && this.provider !== symbols) {
			this.provider = symbols;
			symbols.registerMenu({
				opcode: this.opcode("menu_events"),
				field: "events",
				use: "event"
			});
		}
		return symbols;
	}
	eventMenu() {
		const symbols = this.symbols();
		const vm = this.scratch.vm;
		const target = vm?.editingTarget ?? vm?.runtime.getEditingTarget?.();
		const items = target && symbols?.menuItems?.(target.id, "event");
		return items?.length ? items : [{
			text: this.japanese ? "イベントなし" : "(no events)",
			value: ""
		}];
	}
	getInfo() {
		this.symbols();
		const japanese = this.japanese;
		return {
			id: extensionConfig.id,
			name: japanese ? "チャット" : this.scratch.translate(block_definitions_default.extensionName),
			docsURI: extensionConfig.docsURI,
			blockIconURI: extensionConfig.blockIconURI,
			menus: Object.fromEntries(Object.entries(block_definitions_default.menus).map(([key, menu]) => [key, {
				...menu,
				items: Array.isArray(menu.items) ? menu.items.map(({ text, ja, value }) => ({
					text: japanese ? ja : text,
					value
				})) : menu.items
			}])),
			blocks: block_definitions_default.blocks.map((block) => ({
				opcode: block.opcode,
				...block.blockType === "EVENT" ? { isEdgeActivated: false } : {},
				blockType: this.scratch.BlockType[block.blockType] ?? "event",
				text: japanese ? block.ja : this.scratch.translate(block.text),
				arguments: Object.fromEntries(Object.entries(block.arguments).map(([key, arg]) => [key, {
					...arg,
					type: this.scratch.ArgumentType.STRING
				}]))
			}))
		};
	}
	hasProvider() {
		return !!this.api && !this.disposed;
	}
	inRoom() {
		return this.api?.phase() === "in";
	}
	phase(_, { thread }) {
		const event = this.contexts.get(thread);
		return event?.kind === "phase" ? event.phase : this.api?.phase() ?? "out";
	}
	members() {
		return JSON.stringify(this.api?.members() ?? []);
	}
	history() {
		return JSON.stringify(this.api?.history() ?? []);
	}
	count({ MODE }) {
		return this.api?.members().filter((member) => MODE !== "online" || member.online).length ?? 0;
	}
	self({ FIELD }, { thread }) {
		const result = this.api?.self();
		this.record(thread, result);
		return result?.ok ? result.value[FIELD === "id" ? "id" : "name"] : "";
	}
	own(_, { thread }) {
		const event = this.contexts.get(thread);
		return event?.kind === "message" && event.post.own;
	}
	postField({ FIELD }, { thread }) {
		const event = this.contexts.get(thread);
		if (event?.kind !== "message") return "";
		switch (FIELD) {
			case "sender": return event.post.from.name;
			case "senderId": return event.post.from.id;
			case "text":
			case "id":
			case "seq":
			case "at": return event.post[FIELD];
			default: return "";
		}
	}
	memberField({ FIELD }, { thread }) {
		const event = this.contexts.get(thread);
		return event?.kind === "joined" || event?.kind === "left" ? event.member[FIELD === "id" ? "id" : "name"] : "";
	}
	lastError(_, { thread }) {
		return this.errors.get(thread) ?? "";
	}
	record(thread, result) {
		this.errors.set(thread, !result ? "UNAVAILABLE" : result.ok ? "" : result.code);
	}
	async wait({ thread }, request) {
		if (!this.api || this.disposed) return this.record(thread);
		this.listen();
		const controller = new AbortController();
		this.waiting.add(controller);
		try {
			const result = await request(this.api, controller.signal);
			if (this.waiting.has(controller)) this.record(thread, result);
		} finally {
			this.waiting.delete(controller);
		}
	}
	create({ TITLE }, util) {
		return this.wait(util, (api, signal) => api.create(this.scratch.Cast.toString(TITLE), signal));
	}
	join(_, util) {
		return this.wait(util, (api, signal) => api.join(signal));
	}
	send({ TEXT }, util) {
		return this.wait(util, (api, signal) => api.send(this.scratch.Cast.toString(TEXT), signal));
	}
	showInvitation(_, { thread }) {
		this.record(thread, this.api?.showInvitation());
	}
	bindRoomEvent({ KIND, EVENT }, { thread }) {
		this.record(thread, this.api?.bindRoomEvent(KIND, EVENT));
	}
	leave() {
		this.api?.leave();
		this.unsubscribe = void 0;
		this.contexts = /* @__PURE__ */ new WeakMap();
		this.errors = /* @__PURE__ */ new WeakMap();
	}
};
// src/standalone.ts
var key = Symbol.for("@kubohiroya/turbowarp-chat/project/v1");
function standalone(scratch) {
	const runtime = scratch.extensions.unsandboxed && scratch.vm?.runtime;
	const grant = (runtime && Object.hasOwn(runtime, key) ? Reflect.get(runtime, key) : void 0)?.acquire?.();
	const extension = new ChatExtension(scratch, grant?.api);
	if (grant) {
		const dispose = extension.dispose;
		extension.dispose = () => {
			grant.signal.removeEventListener("abort", dispose);
			dispose();
		};
		grant.signal.addEventListener("abort", dispose, { once: true });
	}
	return extension;
}
// src/index.ts
if (extensionConfig.unsandboxed && !Scratch.extensions.unsandboxed) throw new Error(`${extensionConfig.name} must run unsandboxed.`);
Scratch.extensions.register(standalone(Scratch));

})(Scratch);
