import { ChatExtension } from './extension.js';
import type { ProjectChat } from './api.js';
import type { ExtensionModuleMetadata, ScratchApi } from './runtime-api.js';
export type * from './api.js';
export type * from './runtime-api.js';
export { ChatExtension };
export declare const bundleModuleMetadata: ExtensionModuleMetadata;
/** The host owns the provider and registers the extension explicitly. */
export declare function createExtension(scratch: ScratchApi, api?: ProjectChat): ChatExtension;
export { createProjectChat } from './session.js';
export { roomCapability } from './transport.js';
export type * from './transport.js';
export { projectRelay, type ProjectApproval, type ProjectRelayOptions } from './project-relay.js';
export { provideProjectChat } from './standalone.js';
export { installEditorProjectChat, provideBrowserProjectChat, type BrowserChatOptions } from './browser-host.js';
