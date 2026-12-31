// Draft contract for https://github.com/kubohiroya/turbowarp-plus-packages/issues/437. External references are supplied by the host.
export type Phase = 'out' | 'connecting' | 'waiting' | 'in' | 'reconnecting';
export type Member = Readonly<{id: string, name: string, online: boolean}>;
export type Post = Readonly<{id: string, seq: number, from: Member, text: string,
                      at: number, own: boolean}>;
export type Result<T> = {ok: true, value: T} | {ok: false, code: string};
export type Event = {kind: 'message', post: Post}
           | {kind: 'joined' | 'left', member: Member}
           | {kind: 'phase', phase: Phase}
           | {kind: 'error', code: string};

export interface ProjectChat<EventSymbol = unknown> {
  create(title: string, signal: AbortSignal): Promise<Result<void>>;
  join(signal: AbortSignal): Promise<Result<void>>;
  showInvitation(): Result<void>;
  phase(): Phase;
  self(): Result<Member>;
  members(): readonly Member[];
  send(text: string, signal: AbortSignal): Promise<Result<Post>>;
  history(): readonly Post[];
  bindRoomEvent(kind: Event['kind'], event: EventSymbol): Result<() => void>;
  subscribe(fn: (event: Event) => void): () => void;
  leave(): void;
  dispose(): void;
}
