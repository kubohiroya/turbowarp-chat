import { ChatExtension } from './extension.js';
import { createProjectChat } from './session.js';
import { roomCapability } from './transport.js';
const key = Symbol.for('@kubohiroya/turbowarp-chat/project/v1');
/** Install before loading the standalone script. Only the project API crosses the VM boundary. */
export function provideProjectChat(runtime, host) {
    if (!roomCapability(host).available)
        throw Error('UNAVAILABLE');
    if (Reflect.has(runtime, key))
        throw Error('BUSY');
    let revoke;
    const port = Object.freeze({
        acquire() {
            if (Reflect.get(runtime, key) !== port)
                return;
            revoke?.();
            const active = new AbortController();
            const api = createProjectChat(host);
            revoke = () => {
                active.abort();
                api.dispose();
            };
            return { api, signal: active.signal };
        }
    });
    Object.defineProperty(runtime, key, { value: port, configurable: true });
    return () => {
        if (Reflect.get(runtime, key) === port)
            Reflect.deleteProperty(runtime, key);
        revoke?.();
        revoke = undefined;
    };
}
export function standalone(scratch) {
    const runtime = scratch.extensions.unsandboxed && scratch.vm?.runtime;
    const port = runtime && Object.hasOwn(runtime, key) ? Reflect.get(runtime, key) : undefined;
    const grant = port?.acquire?.();
    const extension = new ChatExtension(scratch, grant?.api);
    if (grant) {
        const dispose = extension.dispose;
        extension.dispose = () => {
            grant.signal.removeEventListener('abort', dispose);
            dispose();
        };
        grant.signal.addEventListener('abort', dispose, { once: true });
    }
    return extension;
}
