/** Structural host contract; owners may extend it for optional TurboWarp capabilities. */
export interface TurboWarpExtension {
    getInfo(): Record<string, unknown>;
}
export interface ScratchTranslate {
    readonly language?: string;
    (text: string): string;
    (message: {
        default: string;
        description?: string;
    }, placeholders?: Record<string, string | number>): string;
}
export interface ScratchApi {
    extensions: {
        unsandboxed: boolean;
        register(extension: TurboWarpExtension): void;
        projectOpcode?(local: string): string;
    };
    BlockType: {
        EVENT?: string;
    } & Record<'COMMAND' | 'REPORTER' | 'BOOLEAN' | 'HAT', string>;
    ArgumentType: Record<'STRING' | 'NUMBER' | 'BOOLEAN', string>;
    Cast: {
        toString(value: unknown): string;
        toNumber(value: unknown): number;
        toBoolean(value: unknown): boolean;
    };
    translate: ScratchTranslate;
    vm?: {
        runtime: ChatRuntime;
        editingTarget?: {
            id: string;
        };
    };
}
export interface ExtensionModuleMetadata {
    readonly formatVersion: 1;
    readonly id: string;
    readonly unsandboxed: 'required' | 'optional' | 'not-needed';
}
interface ScriptTarget {
    blocks?: {
        getScripts(): readonly string[];
        getBlock(id: string): {
            opcode: string;
            fields?: Record<string, {
                value: unknown;
            }>;
        } | undefined;
    };
}
export interface ChatRuntime {
    getEditingTarget?(): {
        id: string;
    } | null | undefined;
    on?(event: string, listener: () => void): unknown;
    off?(event: string, listener: () => void): unknown;
    removeListener?(event: string, listener: () => void): unknown;
    startHats?(opcode: string, fields?: Record<string, string>): readonly object[];
    targets?: readonly ScriptTarget[];
    getThreadExecutionPort?(): {
        startScript(id: string, target: ScriptTarget): object;
    } | undefined;
}
export {};
