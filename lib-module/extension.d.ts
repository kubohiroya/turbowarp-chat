import type { ScratchApi, TurboWarpExtension } from './runtime-api.js';
import type { Event, ProjectChat } from './api.js';
type Utility = {
    thread: object;
};
type Field = {
    FIELD: string;
};
export declare class ChatExtension implements TurboWarpExtension {
    private readonly scratch;
    readonly api?: ProjectChat | undefined;
    private contexts;
    private errors;
    private readonly waiting;
    private unsubscribe;
    private disposed;
    private readonly menus;
    private stop;
    constructor(scratch: ScratchApi, api?: ProjectChat | undefined);
    private listen;
    private launch;
    private reset;
    dispose: () => void;
    private opcode;
    private get japanese();
    eventMenu(): {
        text: string;
        value: string;
    }[];
    getInfo(): {
        menus: {
            [k: string]: {
                items: string | {
                    text: string;
                    value: string;
                }[];
                acceptReporters: boolean;
            } | {
                items: string | {
                    text: string;
                    value: string;
                }[];
                acceptReporters: boolean;
            } | {
                items: string | {
                    text: string;
                    value: string;
                }[];
                acceptReporters: boolean;
            } | {
                items: string | {
                    text: string;
                    value: string;
                }[];
                acceptReporters: boolean;
            } | {
                items: string | {
                    text: string;
                    value: string;
                }[];
                acceptReporters: boolean;
            } | {
                items: string | {
                    text: string;
                    value: string;
                }[];
                acceptReporters: boolean;
            };
        };
        id: string;
        name: string;
        docsURI: string | undefined;
        blockIconURI: string | undefined;
        blocks: {
            blockType: string;
            text: string;
            arguments: Record<string, import("@kubohiroya/turbowarp-runtime-adapter/extension").DescribedArgument>;
            branchCount?: number;
            isEdgeActivated?: boolean;
            opcode: string;
        }[];
    };
    hasProvider(): boolean;
    inRoom(): boolean;
    phase(_: unknown, { thread }: Utility): import("./api.js").Phase;
    members(): string;
    history(): string;
    count({ MODE }: {
        MODE: string;
    }): number;
    self({ FIELD }: Field, { thread }: Utility): string;
    own(_: unknown, { thread }: Utility): boolean;
    postField({ FIELD }: Field, { thread }: Utility): string | number;
    memberField({ FIELD }: Field, { thread }: Utility): string;
    lastError(_: unknown, { thread }: Utility): string;
    private record;
    private wait;
    create({ TITLE }: {
        TITLE: string;
    }, util: Utility): Promise<void>;
    join(_: unknown, util: Utility): Promise<void>;
    send({ TEXT }: {
        TEXT: string;
    }, util: Utility): Promise<void>;
    showInvitation(_: unknown, { thread }: Utility): void;
    bindRoomEvent({ KIND, EVENT }: {
        KIND: Event['kind'];
        EVENT: unknown;
    }, { thread }: Utility): void;
    leave(): void;
}
export {};
