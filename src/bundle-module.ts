import {extensionConfig} from './config.js';
import {ChatExtension} from './extension.js';
import type {ProjectChat} from './api.js';
import type {ExtensionModuleMetadata, ScratchApi} from './runtime-api.js';

export type * from './api.js';
export type * from './runtime-api.js';
export {ChatExtension};

export const bundleModuleMetadata: ExtensionModuleMetadata = Object.freeze({
  formatVersion: 1,
  id: extensionConfig.id,
  unsandboxed: extensionConfig.unsandboxed ? 'required' : 'not-needed'
});

/** The host owns the provider and registers the extension explicitly. */
export function createExtension(scratch: ScratchApi, api?: ProjectChat): ChatExtension {
  return new ChatExtension(scratch, api);
}

export {createProjectChat} from './session.js';
export {roomCapability} from './transport.js';
export type * from './transport.js';
export {projectRelay, type ProjectApproval, type ProjectRelayOptions} from './project-relay.js';
export {provideProjectChat} from './standalone.js';
export {provideBrowserProjectChat, type BrowserChatOptions} from './browser-host.js';
