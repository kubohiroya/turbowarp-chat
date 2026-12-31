import { ChatExtension } from './extension.js';
import { type ChatHost } from './transport.js';
import type { ScratchApi } from './runtime-api.js';
/** Install before loading the standalone script. Only the project API crosses the VM boundary. */
export declare function provideProjectChat(runtime: object, host: ChatHost): () => void;
export declare function standalone(scratch: ScratchApi): ChatExtension;
