import type { Member, Result } from './api.js';
/** Narrow, decrypted projection of the Plus Editor Chat relay protocol.
 * Invitations, admission UI, room credentials and the socket stay in the host. */
export interface RelayMessage {
    seq: number;
    id: string;
    from: Pick<Member, 'id' | 'name'>;
    at: number;
    text: string;
}
export type Frame = {
    type: 'welcome';
    self: string;
    members: readonly Member[];
    messages: readonly RelayMessage[];
} | {
    type: 'waiting' | 'left' | 'disconnected';
} | {
    type: 'refused';
    code: string;
} | {
    type: 'members';
    members: readonly Member[];
} | {
    type: 'said';
    message: RelayMessage;
} | {
    type: 'rejected';
    id: string;
};
export interface ProjectConnection {
    /** The only operation that opens the initial connection. */
    start(receive: (frame: Frame) => void, signal: AbortSignal): void;
    /** Retire any previous socket and request a welcome with messages after this sequence. */
    resume(after: number): void;
    say(id: string, text: string): boolean;
    showInvitation(): void;
    close(): void;
}
export type Confirmation = Readonly<{
    action: 'create' | 'join';
    title?: string;
    destination: string;
    automaticSending: true;
    readableHistory: number;
    leave(): void;
}>;
export interface ChatHost {
    /** A preconfigured project-only endpoint. Never supplied by the project. */
    relay?: {
        scope: 'project';
        destination: string;
        /** Show the destination, display name and disclosures. Reject non-project invitations.
         * Do not connect here. Return null on user cancellation. */
        confirm(request: Confirmation, signal: AbortSignal): Promise<{
            scope: 'project';
            connection: ProjectConnection;
        } | null>;
    };
    events?: {
        bind(source: object, event: unknown): Result<() => void>;
        tryEmit(source: object, data: unknown): {
            accepted: number;
            full: number;
            unavailable: number;
        };
    };
    clock?: {
        after(ms: number, callback: () => void): () => void;
    };
}
export declare function roomCapability(host: ChatHost): {
    id: string;
    available: boolean;
};
export declare function refusal(code: string): "ROOM_FULL" | "DENIED" | "EXPIRED" | "ROOM_NOT_FOUND" | "NOT_MEMBER" | "REFUSED";
