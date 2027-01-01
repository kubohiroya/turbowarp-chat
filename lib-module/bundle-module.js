import { extensionConfig } from './config.js';
import { ChatExtension } from './extension.js';
export { ChatExtension };
export const bundleModuleMetadata = Object.freeze({
    formatVersion: 1,
    id: extensionConfig.id,
    unsandboxed: extensionConfig.unsandboxed ? 'required' : 'not-needed'
});
/** The host owns the provider and registers the extension explicitly. */
export function createExtension(scratch, api) {
    return new ChatExtension(scratch, api);
}
export { createProjectChat } from './session.js';
export { roomCapability } from './transport.js';
export { projectRelay } from './project-relay.js';
export { provideProjectChat } from './standalone.js';
export { provideBrowserProjectChat } from './browser-host.js';
