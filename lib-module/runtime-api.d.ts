import type { ExtensionHost } from '@kubohiroya/turbowarp-runtime-adapter/extension';
export type { ExtensionModuleMetadata, ScratchTranslate, TurboWarpExtension } from '@kubohiroya/turbowarp-runtime-adapter/extension';
export interface ScratchApi extends ExtensionHost {
    vm?: {
        runtime: ChatRuntime;
        editingTarget?: {
            id: string;
        };
    };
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
