import type { ScratchApi, TurboWarpExtension } from './runtime-api.js';
import type { ProjectChat } from './api.js';
export declare class ChatExtension implements TurboWarpExtension {
    private readonly scratch;
    readonly api?: ProjectChat | undefined;
    constructor(scratch: ScratchApi, api?: ProjectChat | undefined);
    getInfo(): {
        id: string;
        name: string;
        docsURI: string;
        blockIconURI: string;
        blocks: {
            opcode: string;
            blockType: string;
            text: string;
            arguments: {};
        }[];
    };
    hasProvider(): boolean;
}
