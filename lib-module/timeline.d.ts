import type { Member, Post } from './api.js';
import type { RelayMessage } from './transport.js';
export declare const limits: {
    readonly members: 20;
    readonly id: 200;
    readonly text: 2000;
    readonly title: 30;
    readonly name: 20;
    readonly messages: 500;
};
export declare function fits(value: string, limit: number): boolean;
export declare function readMembers(members: readonly Member[]): Map<string, Readonly<{
    id: string;
    name: string;
    online: boolean;
}>>;
/** A receiving session owns public post IDs. Never expose a sender's wire message ID. */
export declare class Timeline {
    readonly self: string;
    readonly session: `${string}-${string}-${string}-${string}-${string}`;
    readonly posts: Post[];
    last: number;
    constructor(self: string, previous: readonly RelayMessage[]);
    append({ seq, from, id, at, text }: RelayMessage, online: boolean): {
        gap: boolean;
        post: Readonly<{
            id: string;
            seq: number;
            at: number;
            text: string;
            own: boolean;
            from: Readonly<{
                id: string;
                name: string;
                online: boolean;
            }>;
        }>;
    } | undefined;
}
