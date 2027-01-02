# TurboWarp Chat

<img src="assets/block-icon.svg" alt="" width="48" height="48">

English | [日本語](README.ja.md)

Use invitation-only rooms from a project, with a host-supplied transport and an optional conversation view. This [development build](https://github.com/kubohiroya/turbowarp-chat/issues/1) has a provisional ID `kubohiroyachat` and [21 bilingual blocks](src/block-definitions.json) with provisional opcodes.

## Using the blocks

1. Create a room or join by invitation. Review the destination and consent off stage. The host handles invitation entry, display and admission.
2. Send and wait for confirmation waits for the relay to confirm your post. Trimmed messages take 1–2,000 characters, room titles 1–30. Read the last chat error on the calling thread.
3. The confirmed-post hat exposes the text, author, ID, sequence, timestamp and ownership. To connect a conversation view, send only on explicit input. Display confirmed posts using `post.id` as the line ID, `post.from.id` as the speaker ID and `post.own` for alignment. Render received strings as plain text.
4. Read members and the last 500 posts since joining as JSON. Leaving, stopping all, restarting or switching projects releases connections, waits, history and subscriptions.

The event binding menu uses [Named Values](https://github.com/kubohiroya/turbowarp-named-values) to list event symbols visible to the edited target and follow renames. The menu also accepts a reporter. Only the configured `host.events` port forwards notifications.

## Host integration

Importing the ESM entry performs no registration. A sandboxed standalone script or a VM without a project host returns `UNAVAILABLE` on connection requests. Use `hasProvider` to check for an injected API and `roomCapability(host)` for the configured `chat.room` endpoint. Both are passive. Create one [ProjectChat](src/api.ts) per VM.

For a standalone catalog installation, configure the trusted host with the project relay and off-stage confirmation controls before loading the extension. Even when unsandboxed execution is allowed, no connection opens until the person confirms. Removing the provider closes the connection and releases subscriptions. To switch endpoints, remove the provider and reload the extension with the new settings. Skip this step for direct ESM registration.

```ts
import {provideBrowserProjectChat} from '@kubohiroya/turbowarp-chat';
import {Chat} from '@kubohiroya/turbowarp-plus-editor-chat';

export function prepare(runtime: object, controls: HTMLElement,
  destination: string, collaborationDestination: string) {
  return provideBrowserProjectChat(runtime, {controls, Chat, destination, collaborationDestination});
}
```

Mount `controls` in the trusted host outside the stage. Select “Review project chat” to check the destination and sharing terms in a separate window. Enter a display name and, for joins, an invitation there. The window uses the document language or `locale`. If blocked, retry or cancel. Only this window displays invitations and admission requests. Closing it cancels or leaves. Call the returned function before unmounting the host. This isolation does not protect against full-screen recording or untrusted scripts.

For custom consent controls, supply `options.confirm` via `provideProjectChat(runtime, {relay: projectRelay(options)})`.

For direct ESM registration, use the following example.

```ts
import {createExtension, createProjectChat, roomCapability,
  type ChatHost, type ScratchApi} from '@kubohiroya/turbowarp-chat';

export function register(scratch: ScratchApi, host: ChatHost) {
  const capability = roomCapability(host);
  const api = createProjectChat(host);
  const extension = createExtension(scratch, api);
  scratch.extensions.register(extension);
  return {api, capability, dispose: extension.dispose};
}
```

Configure [ChatHost](src/transport.ts) with a project-only relay. In the Extension Security Dialog and confirmation UI disclose the destination, display name, membership, posts, timestamps, automatic sending, readable history and retention. Reject collaboration invitations and saved credentials, and isolate the namespaces on the server. Keep invitations and tokens off stage and out of recordings, logs and SB3 files. Do not connect during confirmation. Return `null` on cancellation or an unopened `ProjectConnection` on approval. Always offer a control that calls `request.leave()`.

- The transport adapter decrypts and validates Plus Editor Chat relay responses and supplies ordered `Frame` values. A `welcome` is due within 60 seconds of `start`. After `say(id,text)` is accepted, the sender ID and message ID must match a confirmation. The wait returns `DELIVERY_UNKNOWN` after 15 seconds. Late confirmations after timeout or cancellation still appear once.
- One second after `disconnected`, the session calls `resume(after)`. Retire the old connection and replay posts after the last sequence. Recovery expires after 60 seconds. Gaps produce `HISTORY_GAP`. The extension never retries a post with a new ID. Public post IDs change on rejoining.
- Pass the project's target event port as optional `host.events`. Only explicit `bindRoomEvent` subscriptions forward events. On `EVENT_FULL` or `EVENT_UNAVAILABLE`, read history again.

The ESM helper `projectRelay({destination, collaborationDestination, Chat, confirm})` creates a relay for `createProjectChat({relay})`. Supply the public `Chat` class from Plus Editor Chat, a separate project-only WSS origin, and the collaboration endpoint when configured. Plain WS is accepted only on 127.0.0.1 for local tests. Use a dedicated server namespace with encrypted rooms enabled. Client-side invitation checks alone cannot isolate rooms on a shared server.

The trusted host's `confirm(request, signal)` returns `null` or a [ProjectApproval](src/project-relay.ts) containing the chosen name, a project invitation for joins, and callbacks to display the invitation and review admission requests. Keep these controls outside the recorded area and remove them on abort. Projects cannot choose endpoints. Each approval starts with a fresh client, with no shared rooms, profile or saved membership. The client handles reconnection and reuses pending message IDs. To exercise two clients on a local Worker after building both packages, run `PLUS_CHAT_DIR=/path/to/turbowarp-plus-editor-chat node --test tests/relay.local.mjs`.

The VM retains registered extensions across `vm.clear()`. On `RUNTIME_DISPOSED`, clear the current project's state and keep the VM listeners active. Call `extension.dispose()` when detaching the extension or shutting down the host.

### Recording notices

A host using Recorder can supply `recording: recorderHandle.recording` to `provideBrowserProjectChat`. Use a compatible Plus Editor Chat client and dedicated project relay. A host that asks for recording support refuses to join through older versions. The current recording state is sent again on reconnection. While any participant reports recording, compatible hosts show a notice in both the confirmation window and the off-stage controls. The relay and members see the status. Project-visible members, history and notifications omit it. External recorders and unsupported clients cannot be detected.

For the [project switching test](tests/editor.browser.mjs), serve the official Plus Editor build locally and supply the built packages. Two browser contexts and a loopback Worker exercise consent, message delivery to Events and cleanup on stop, green flag and project change. The test configures the host explicitly. Product defaults stay unchanged.

```sh
SITE=http://127.0.0.1:8975/turbowarp-plus-editor/ PLUS_CHAT_DIR=/path/to/turbowarp-plus-editor-chat \
  EVENTS_DIR=/path/to/turbowarp-events NAMED_VALUES_DIR=/path/to/turbowarp-named-values \
  PLAYWRIGHT_PATH=/path/to/node_modules/playwright node --test tests/editor.browser.mjs
```

## Build and test

Use Node.js 26 and pnpm 12.31.0. The build produces the standalone extension, its manifest, and the typed ESM entry in `lib-module/`.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check
```

Tests exercise two clients with an [in-memory relay](tests/mock-relay.ts). For the optional VM test set `SCRATCH_VM_PATH` to the scratch-vm root and `LOADER_DIR` to the turbowarp-extension-loader `dist/scratch-vm` directory, then run `node tests/project.vm.mjs`. Verify a real relay, confirmation UI, recording exclusion and distributed HTML separately in the host.

With Plus Editor Chat and Chat UI built, exercise two separate Chromium contexts and a loopback Worker. The test covers cancellation, refusal, admission, equal names, reconnection, two-way messages and leaving. The test compares stage images and decoded frames while a separate window shows the invitation. By default it records a canvas. Set `RECORDER_DIR` to the root of a built turbowarp-plus-editor-recorder package to exercise its public `attachRecorder` API and stage recording controls in headless Chromium. Stage recordings may include displayed names and posts.

```sh
export PLUS_CHAT_DIR=/path/to/turbowarp-plus-editor-chat
export CHAT_UI_DIR=/path/to/turbowarp-chat-ui
PLAYWRIGHT_PATH=/path/to/playwright node --test tests/standalone.browser.mjs
```

To roll back, call `dispose()` before restoring host configuration, wiring and pinned version. Keep original projects, a compatible block reader and collaboration history.

## Tracking

[#442](https://github.com/kubohiroya/turbowarp-plus-packages/issues/442) · [#437](https://github.com/kubohiroya/turbowarp-plus-packages/issues/437) · [#440](https://github.com/kubohiroya/turbowarp-plus-packages/issues/440) · [#461](https://github.com/kubohiroya/turbowarp-plus-packages/issues/461) · [#447](https://github.com/kubohiroya/turbowarp-plus-packages/issues/447)

Build tooling adapted from [turbowarp-extension-template 0.13.5](https://github.com/kubohiroya/turbowarp-extension-template/tree/57bc0de6de4babb5211cc14da9110bed00e1c2a5). [MPL-2.0](LICENSE).

### Registration in Plus Editor

Call `installEditorProjectChat(runtime, {document, Chat, destination, collaborationDestination, recording, events, locale})` before loading extensions and invoke the returned disposer on teardown. Omit registration in builds without a dedicated relay. The collaboration endpoint is rejected. Registration does not connect. Choose **Review project chat**, check the destination and sharing information in a separate window and choose **Confirm** to connect. The recording port shares activity only. Disposal leaves the room, closes the window and removes the controls.

For the coexistence test, build Plus Editor Chat and run `node scripts/build.ts --test-page` in Co-Creation. Set `CO_CREATION_DIR` and `PLUS_CHAT_DIR` to their absolute paths, then run `node --test tests/co-creation.browser.mjs` here. Two people edit across four tabs. Stopping the project leaves its chat while subsequent edits still converge.
