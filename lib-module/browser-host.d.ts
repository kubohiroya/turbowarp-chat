import { type ProjectRelayOptions } from './project-relay.js';
import type { ChatHost } from './transport.js';
export interface BrowserChatOptions extends Omit<ProjectRelayOptions, 'confirm'> {
    /** Mount in trusted host chrome, outside the stage. */
    controls: HTMLElement;
    locale?: string;
    events?: ChatHost['events'];
}
/** Install the trusted, opt-in project relay before the standalone extension loads. */
export declare function provideBrowserProjectChat(runtime: object, options: BrowserChatOptions): () => void;
/** A build-time endpoint is required. Register before any SB3 can load the standalone script. */
export declare function installEditorProjectChat(runtime: object, options: Omit<BrowserChatOptions, 'controls'> & {
    document: Document;
}): () => void;
