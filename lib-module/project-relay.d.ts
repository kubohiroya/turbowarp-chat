import type { Member, Phase } from './api.js';
import type { ChatHost, Confirmation, RelayMessage } from './transport.js';
type Knock = Readonly<{
    id: string;
    name: string;
}>;
/** Structural subset of Plus Editor Chat's public Chat API. Each run gets a fresh client. */
interface Client {
    create(name: string, options: {
        encrypted: true;
        title: string;
    }): void;
    join(invitation: string, name: string): void;
    invitation(): string | undefined;
    admit(id: string): void;
    deny(id: string): void;
    say(text: string): boolean;
    subscribe(fn: () => void): () => void;
    snapshot(): {
        phase: Phase;
        self?: string;
        refusal?: string;
        encrypted?: boolean;
        members: readonly Member[];
        knocks: readonly Knock[];
        messages: readonly (RelayMessage & {
            unreadable?: boolean;
        })[];
        pending: readonly {
            id: string;
            rejected: boolean;
        }[];
    };
    leave(): void;
    dispose(): void;
}
export interface ProjectApproval {
    name: string;
    invitation?: string;
    showInvitation(code: string): void;
    /** Replace the pending requests displayed outside the stage, including when empty. */
    review(requests: readonly Knock[], decide: (id: string, allow: boolean) => void): void;
}
export interface ProjectRelayOptions {
    destination: string;
    collaborationDestination?: string;
    Chat: new (options: {
        relay: string;
    }) => Client;
    /** Supply trusted off-stage controls and remove them when the signal aborts. */
    confirm(request: Confirmation, signal: AbortSignal): Promise<ProjectApproval | null>;
}
export declare function projectRelay(options: ProjectRelayOptions): NonNullable<ChatHost['relay']>;
export {};
