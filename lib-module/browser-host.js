import { projectRelay } from './project-relay.js';
import { provideProjectChat } from './standalone.js';
import { fits, limits } from './timeline.js';
const copy = {
    en: {
        open: 'Review project chat', cancel: 'Cancel', confirm: 'Confirm', leave: 'Leave',
        create: 'Create a project room', join: 'Join a project room', name: 'Display name',
        invite: 'Invitation', admit: 'Admit', deny: 'Deny', hide: 'Hide invitation',
        recording: 'Recording in progress. Stage names and messages may be included.',
        sharing: 'Participants and the relay receive the recording status of connected recorders.',
        blocked: 'Allow pop-ups to review this request, or cancel.',
        notice: (count) => 'Participants receive the room title, names, participant IDs, presence, messages and times. The project can send automatically and read member details and the last ' + count + ' messages since joining. Leaving clears local chat history. Participants and the project may keep copies. Names and posts shown on stage may be recorded. Keep invitations private. Closing this window leaves the room.'
    },
    ja: {
        open: '作品用チャットを確認', cancel: 'キャンセル', confirm: '同意して接続', leave: '退出',
        create: '作品用の部屋を作る', join: '作品用の部屋に参加する', name: '表示名',
        invite: '招待コード', admit: '承認', deny: '拒否', hide: '招待コードを隠す',
        recording: '録画中です。ステージ上の表示名と発言が映ることがあります。',
        sharing: '連携する録画機能の録画状態を参加者と中継に知らせます。',
        blocked: 'ポップアップを許可してもう一度確認するか、キャンセルしてください。',
        notice: (count) => '部屋名、表示名、参加者 ID、参加状態、発言と時刻を参加者と共有します。作品は自動送信でき、参加者情報と参加後の直近' + count + '件の発言を読めます。退出すると手元のチャット履歴は消えます。参加者や作品が複製を保存する場合があります。ステージに表示した名前と発言が録画に残ることがあります。招待コードは公開しないでください。この画面を閉じると退出します。'
    }
};
function button(doc, text, action) {
    const control = doc.createElement('button');
    control.type = 'button';
    control.textContent = text;
    control.onclick = event => { if (event.isTrusted)
        action(); };
    return control;
}
/** Credentials never enter the editor document, even if the recording area moves. */
function confirmInWindow(options, request, signal) {
    const { controls } = options;
    const doc = controls.ownerDocument;
    const view = doc.defaultView;
    if (!view || !controls.isConnected || signal.aborted)
        return Promise.resolve(null);
    const lang = /^ja(?:-|$)/i.test(options.locale ?? doc.documentElement.lang) ? 'ja' : 'en';
    const text = copy[lang];
    return new Promise(resolve => {
        const panel = doc.createElement('span');
        const status = doc.createElement('span');
        status.setAttribute('role', 'status');
        let popup = null;
        let approved = false;
        const cancel = () => {
            if (approved)
                request.leave();
            else
                resolve(null);
        };
        const open = button(doc, text.open, () => {
            if (signal.aborted)
                return;
            if (popup) {
                if (popup.closed)
                    cancel();
                else
                    popup.focus();
                return;
            }
            popup = view.open('', '_blank', 'popup,width=450,height=560');
            if (!popup) {
                status.textContent = text.blocked;
                return;
            }
            status.textContent = '';
            popup.opener = null;
            const page = popup.document;
            popup.addEventListener('pagehide', cancel, { once: true });
            page.documentElement.lang = lang;
            page.title = request.action === 'create' ? text.create : text.join;
            const style = page.createElement('style');
            style.textContent = 'body{margin:1rem;font:1rem/1.5 system-ui;overflow-wrap:anywhere}h1{font-size:1.3rem}input,button{font:inherit;padding:.4rem}input,output{display:block;box-sizing:border-box;width:100%}button,label{margin:.4rem .5rem .4rem 0}output{user-select:all;font-family:monospace}';
            page.head.append(style);
            const heading = page.createElement('h1');
            heading.textContent = page.title;
            const endpoint = page.createElement('strong');
            endpoint.textContent = request.destination;
            const notice = page.createElement('p');
            notice.textContent = text.notice(request.readableHistory) + ' ' + text.sharing;
            page.body.append(heading, endpoint);
            if (request.title) {
                const title = page.createElement('bdi');
                title.textContent = request.title;
                page.body.append(page.createElement('br'), title);
            }
            page.body.append(notice);
            function field(label) {
                const wrap = page.createElement('label');
                const input = page.createElement('input');
                input.autocomplete = 'off';
                input.spellcheck = false;
                wrap.append(label, input);
                page.body.append(wrap);
                return input;
            }
            const name = field(text.name);
            const invitation = request.action === 'join' ? field(text.invite) : undefined;
            const yes = button(page, text.confirm, () => {
                if (approved || signal.aborted || !valid())
                    return;
                approved = true;
                const guest = name.value.trim();
                const code = invitation?.value.trim();
                name.value = '';
                if (invitation)
                    invitation.value = '';
                const recording = page.createElement('p');
                recording.setAttribute('role', 'status');
                const requests = page.createElement('div');
                const secret = page.createElement('div');
                const leave = button(page, text.leave, request.leave);
                page.body.replaceChildren(heading, endpoint, recording, leave, secret, requests);
                panel.replaceChildren(open, button(doc, text.leave, request.leave), status);
                resolve({
                    name: guest, ...(code ? { invitation: code } : {}),
                    showRecording(active) {
                        if (signal.aborted || popup?.closed)
                            return;
                        recording.textContent = status.textContent = active ? text.recording : '';
                    },
                    showInvitation(value) {
                        if (signal.aborted || popup?.closed)
                            return;
                        const output = page.createElement('output');
                        output.setAttribute('aria-label', text.invite);
                        output.textContent = value;
                        secret.replaceChildren(output, button(page, text.hide, () => secret.replaceChildren()));
                    },
                    review(knocks, decide) {
                        if (signal.aborted || popup?.closed)
                            return;
                        requests.replaceChildren();
                        for (const knock of knocks) {
                            const row = page.createElement('div');
                            const label = page.createElement('bdi');
                            label.textContent = knock.name;
                            row.append(label);
                            for (const allow of [true, false]) {
                                row.append(button(page, allow ? text.admit : text.deny, () => {
                                    if (!row.isConnected || signal.aborted)
                                        return;
                                    row.remove();
                                    decide(knock.id, allow);
                                }));
                            }
                            requests.append(row);
                        }
                    }
                });
            });
            const valid = () => fits(name.value.trim(), limits.name) && (!invitation || !!invitation.value.trim());
            const update = () => { yes.disabled = !valid(); };
            name.oninput = update;
            if (invitation)
                invitation.oninput = update;
            update();
            page.body.append(yes, button(page, text.cancel, cancel));
        });
        panel.append(open, button(doc, text.cancel, cancel), status);
        controls.append(panel);
        view.addEventListener('pagehide', cancel, { once: true });
        signal.addEventListener('abort', () => {
            view.removeEventListener('pagehide', cancel);
            panel.remove();
            resolve(null);
            if (popup && !popup.closed) {
                popup.removeEventListener('pagehide', cancel);
                popup.close();
            }
        }, { once: true });
    });
}
/** Install the trusted, opt-in project relay before the standalone extension loads. */
export function provideBrowserProjectChat(runtime, options) {
    const relay = projectRelay({ ...options, confirm: (request, signal) => confirmInWindow(options, request, signal) });
    return provideProjectChat(runtime, { relay, ...(options.events ? { events: options.events } : {}) });
}
/** A build-time endpoint is required. Register before any SB3 can load the standalone script. */
export function installEditorProjectChat(runtime, options) {
    const controls = options.document.createElement('aside');
    controls.dataset.projectChat = '';
    controls.style.cssText = 'position:fixed;left:8px;top:56px;max-width:calc(100vw - 16px);z-index:10000;background:white;color:#222;font:14px/1.5 system-ui';
    const revoke = provideBrowserProjectChat(runtime, { ...options, controls });
    options.document.body.append(controls);
    return () => {
        revoke();
        controls.remove();
    };
}
