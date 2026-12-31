import {ChatExtension} from './extension.js';
import {createProjectChat} from './session.js';
import {roomCapability, type ChatHost} from './transport.js';
import type {ScratchApi} from './runtime-api.js';
import type {ProjectChat} from './api.js';

const key = Symbol.for('@kubohiroya/turbowarp-chat/project/v1');
interface Port {
  acquire(): {api: ProjectChat; signal: AbortSignal} | undefined;
}

/** Install before loading the standalone script. Only the project API crosses the VM boundary. */
export function provideProjectChat(runtime: object, host: ChatHost): () => void {
  if (!roomCapability(host).available) throw Error('UNAVAILABLE');
  if (Reflect.has(runtime, key)) throw Error('BUSY');
  let revoke: (() => void) | undefined;
  const port: Port = Object.freeze({
    acquire() {
      if (Reflect.get(runtime, key) !== port) return;
      revoke?.();
      const active = new AbortController();
      const api = createProjectChat(host);
      revoke = () => {
        active.abort();
        api.dispose();
      };
      return {api, signal: active.signal};
    }
  });
  Object.defineProperty(runtime, key, {value: port, configurable: true});
  return () => {
    if (Reflect.get(runtime, key) === port) Reflect.deleteProperty(runtime, key);
    revoke?.();
    revoke = undefined;
  };
}

export function standalone(scratch: ScratchApi) {
  const runtime = scratch.extensions.unsandboxed && scratch.vm?.runtime;
  const port: Port | undefined = runtime && Object.hasOwn(runtime, key) ? Reflect.get(runtime, key) : undefined;
  const grant = port?.acquire?.();
  const extension = new ChatExtension(scratch, grant?.api);
  if (grant) {
    const dispose = extension.dispose;
    extension.dispose = () => {
      grant.signal.removeEventListener('abort', dispose);
      dispose();
    };
    grant.signal.addEventListener('abort', dispose, {once: true});
  }
  return extension;
}
