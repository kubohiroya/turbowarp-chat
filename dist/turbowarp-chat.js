// Name: TurboWarp Chat
// ID: kubohiroyachat
// Description: Manage project chat rooms, invitations and messages independently of the user interface.
// By: Hiroya Kubo
// License: MPL-2.0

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
	blocks: [{
		"opcode": "hasProvider",
		"blockType": "BOOLEAN",
		"text": "Chat API connected?",
		"description": "Checks whether the host supplied an API provider to this instance.",
		"arguments": {}
	}]
};
// src/extension.ts
var ChatExtension = class {
	constructor(scratch, api) {
		this.scratch = scratch;
		this.api = api;
	}
	getInfo() {
		const japanese = this.scratch.translate.language?.split("-")[0] === "ja";
		return {
			id: extensionConfig.id,
			name: japanese ? "チャット" : this.scratch.translate(block_definitions_default.extensionName),
			docsURI: extensionConfig.docsURI,
			blockIconURI: extensionConfig.blockIconURI,
			blocks: block_definitions_default.blocks.map((block) => ({
				opcode: block.opcode,
				blockType: this.scratch.BlockType.BOOLEAN,
				text: japanese ? "チャット API に接続している" : this.scratch.translate(block.text),
				arguments: block.arguments
			}))
		};
	}
	hasProvider() {
		return this.api != null;
	}
};
Object.freeze({
	formatVersion: 1,
	id: extensionConfig.id,
	unsandboxed: extensionConfig.unsandboxed ? "required" : "not-needed"
});
/** The host owns the provider and registers the extension explicitly. */
function createExtension(scratch, api) {
	return new ChatExtension(scratch, api);
}
// src/index.ts
if (extensionConfig.unsandboxed && !Scratch.extensions.unsandboxed) throw new Error(`${extensionConfig.name} must run unsandboxed.`);
Scratch.extensions.register(createExtension(Scratch));

})(Scratch);
