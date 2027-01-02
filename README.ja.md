# TurboWarp Chat

<img src="assets/block-icon.svg" alt="" width="48" height="48">

[English](README.md) | 日本語

招待制の作品用チャットルームを扱います。通信はホストが提供し、会話画面は任意です。[設計](https://github.com/kubohiroya/turbowarp-chat/issues/1) に基づく開発版で、拡張 ID `kubohiroyachat` と [日英21ブロック](src/block-definitions.json) の opcode は暫定です。

## 作品での使い方

1. 「部屋を作って待つ」または「招待で参加して待つ」で、ステージ外の画面で宛先と参加を確認します。招待の入力・表示・承認は本人が操作します。
2. 「送って確定を待つ」は自分の発言が中継で確定するまで待ちます。本文は前後空白を除いた1〜2,000文字、部屋名は1〜30文字です。失敗は呼び出したスクリプトの「直前のチャットエラー」で調べられます。
3. 「発言が確定したとき」で本文、送信者、ID、連番、時刻、自分の発言かを読みます。会話画面と組み合わせる場合は入力時にだけ送信し、確定通知の `post.id` を発言 ID、`post.from.id` を話者 ID、`post.own` を左右の指定に使います。受信した文字列はプレーンテキストとして表示します。
4. 参加者と直近500件の発言を JSON で参照できます。参加前の発言は対象外です。退出、全停止、再実行、作品切替で接続、待機、履歴、購読を破棄します。

イベントへの通知先は [Named Values](https://github.com/kubohiroya/turbowarp-named-values) のイベント用シンボルから選べます。メニューには編集中の対象で使えるものが並び、改名を反映します。値ブロックも使えます。通知の配送はホストが設定した `host.events` に限ります。

## ホストへの接続

ESM の読込時には拡張を登録しません。単体版をサンドボックス内で読み込んだ場合や、ホスト未設定の場合は接続要求に `UNAVAILABLE` を返します。API の有無は `hasProvider`、接続先の設定状況は `roomCapability(host)` の `chat.room` で照会できます。どちらも通信しません。VM ごとに [ProjectChat](src/api.ts) を1個作ります。

カタログから単体版を追加する場合は、信頼できるホストで次の準備を行います。拡張を読み込む前に、作品専用の中継とステージ外の確認画面を設定してください。非サンドボックス実行を許可しても、本人が参加を確認するまで通信しません。提供元を外すと接続と購読が終了します。接続先を変更するときは提供元を外し、新しい設定で拡張を読み込み直します。ESM で直接登録する場合はこの手順を省きます。

```ts
import {provideBrowserProjectChat} from '@kubohiroya/turbowarp-chat';
import {Chat} from '@kubohiroya/turbowarp-plus-editor-chat';

export function prepare(runtime: object, controls: HTMLElement,
  destination: string, collaborationDestination: string) {
  return provideBrowserProjectChat(runtime, {controls, Chat, destination, collaborationDestination});
}
```

ステージ外のホストに配置した要素を `controls` に渡します。「作品用チャットを確認」を押すと、別のウィンドウで接続先と共有範囲を確認し、表示名と参加時の招待コードを入力できます。表示言語はページの言語または `locale` に従います。開けない場合は再試行かキャンセルを選べます。招待コードの表示と入室審査もこのウィンドウに限ります。閉じると参加を取り消すか退出します。ホストを取り外す前に戻り値の関数を呼んでください。画面全体の録画や信頼できないスクリプトからは保護できません。

独自の同意画面を使う場合は `provideProjectChat(runtime, {relay: projectRelay(options)})` で `options.confirm` を指定します。

ESM で直接登録する例です。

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

[ChatHost](src/transport.ts) の `relay` には作品専用の中継を設定します。ホストは Extension Security Dialog と確認画面で宛先、表示名、参加情報、発言、時刻、自動送信、作品が読める履歴と保存範囲を明示します。共同編集用の招待や保存情報は利用せず、サーバー側でも領域を分けます。招待・参加トークンはステージ、録画、ログ、SB3 に含めません。確認前は接続せず、取消時は `null`、承認時は未接続の `ProjectConnection` を返します。参加中も常に `request.leave()` を呼べる操作を提供します。

- 通信アダプターは Plus Editor Chat の中継応答を復号・検証してから `Frame` に変換し、順に渡します。`start` から60秒以内に `welcome` が必要です。`say(id,text)` の受付後は送信者 ID と送信 ID が合う確定を待ち、15秒経過で `DELIVERY_UNKNOWN` を返します。取消や期限切れ後の遅延確定も1度表示します。
- `disconnected` 後は1秒後に `resume(after)` を呼びます。古い接続を破棄し最終連番より後の履歴を返してください。60秒で復旧しなければ終了し、欠落は `HISTORY_GAP` で通知します。拡張から別 ID で自動再投稿しません。公開用の発言 ID は参加ごとに変わります。
- 任意の `host.events` に作品の対象に対応するイベントポートを渡すと、明示した `bindRoomEvent` からのみイベントを発生させます。未配信時は `EVENT_FULL` または `EVENT_UNAVAILABLE` となり、履歴を再参照できます。

ESM の `projectRelay({destination, collaborationDestination, Chat, confirm})` の戻り値を `createProjectChat({relay})` に渡せます。Plus Editor Chat の公開クラス `Chat`、作品専用の WSS オリジン、共同編集用の接続先（設定時）を指定します。平文 WS はローカル試験用の 127.0.0.1 に限ります。暗号化した部屋が使える専用の中継を用意し、サーバー側で部屋と招待を分離してください。クライアントでの招待形式の検査だけでは分離できません。

信頼できるホストの `confirm(request, signal)` は取消時に `null`、承認時に表示名、参加用の作品招待、招待を表示する関数、入室審査を行う関数を含む [ProjectApproval](src/project-relay.ts) を返します。これらの操作画面は録画範囲外に置き、中断時に破棄します。作品から接続先を指定することはできません。確認ごとに新しいクライアントを作り、共同編集の部屋、プロフィール、保存済み参加情報は共有しません。再接続と未確定発言の同一 ID での再送はクライアントが担当します。両パッケージをビルドした後、`PLUS_CHAT_DIR=/path/to/turbowarp-plus-editor-chat node --test tests/relay.local.mjs` でローカル Worker と2クライアントを検証できます。

VM は `vm.clear()` 後も登録済みの拡張を再利用します。`RUNTIME_DISPOSED` では作品ごとの状態を破棄し、VM の購読は維持します。拡張の取り外しやホストの終了時に `extension.dispose()` を呼び出してください。

### 参加者への録画通知

Recorder を併用するホストは `provideBrowserProjectChat` のオプションに `recording: recorderHandle.recording` を指定します。対応する Plus Editor Chat のクライアントと作品専用中継を使用してください。旧版と組み合わせると、録画連携を設定した側は入室できません。再接続時も録画中なら状態を送り直します。参加中の誰かが録画している間、対応するホストの確認画面とステージ外の操作欄に知らせます。中継と参加者には録画状態が伝わります。作品の参加者一覧、発言履歴、通知データには加えません。外部の録画や非対応クライアントの録画は検知できません。

[作品切替の試験](tests/editor.browser.mjs) では、公式 Plus Editor ビルドをローカルで配信し、各パッケージのビルドを指定します。ループバックの Worker と独立した2画面で、参加確認、発言のイベント配送、全停止・緑の旗・作品切替時の解除を確認します。テスト用のホストが接続先を明示設定します。製品の既定接続先は変更しません。

```sh
SITE=http://127.0.0.1:8975/turbowarp-plus-editor/ PLUS_CHAT_DIR=/path/to/turbowarp-plus-editor-chat \
  EVENTS_DIR=/path/to/turbowarp-events NAMED_VALUES_DIR=/path/to/turbowarp-named-values \
  PLAYWRIGHT_PATH=/path/to/node_modules/playwright node --test tests/editor.browser.mjs
```

## ビルドと検証

Node.js 26 と pnpm 12.31.0 を使用します。単体版、マニフェスト、型定義付きの ESM モジュールを生成します。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check
```

テストは [模擬中継](tests/mock-relay.ts) で2環境を検証します。実VMの確認は `SCRATCH_VM_PATH` に scratch-vm のルート、`LOADER_DIR` に turbowarp-extension-loader の `dist/scratch-vm` を指定し、`node tests/project.vm.mjs` を実行します。実中継、確認画面、録画除外、配布 HTML との結合はホスト側で別途検証します。

ビルド済みの Plus Editor Chat と Chat UI を指定して、独立した2つの Chromium 環境とループバック上の Worker で単体版を検証できます。確認の取消、招待の拒否・承認、同名参加、再接続、相互送信と退出を確認します。別ウィンドウに招待を表示する前後のステージ画像と録画の再生フレームを検査します。既定では canvas を録画します。`RECORDER_DIR` にビルド済みの turbowarp-plus-editor-recorder のルートを指定すると、ヘッドレス Chromium で公開 API の `attachRecorder` から録画画面を開き、同じタブのステージ領域を録画します。会話本文と表示名はステージに表示すると録画に含まれ得ます。

```sh
export PLUS_CHAT_DIR=/path/to/turbowarp-plus-editor-chat
export CHAT_UI_DIR=/path/to/turbowarp-chat-ui
PLAYWRIGHT_PATH=/path/to/playwright node --test tests/standalone.browser.mjs
```

切り戻し時は `dispose()` で接続を終了してからホストの接続先設定・結線・固定版を戻します。元の作品とブロックを読める版、共同編集の履歴を保持します。

## 関連 Issue

[#442](https://github.com/kubohiroya/turbowarp-plus-packages/issues/442) · [#437](https://github.com/kubohiroya/turbowarp-plus-packages/issues/437) · [#440](https://github.com/kubohiroya/turbowarp-plus-packages/issues/440) · [#461](https://github.com/kubohiroya/turbowarp-plus-packages/issues/461) · [#447](https://github.com/kubohiroya/turbowarp-plus-packages/issues/447)

ビルド構成は [turbowarp-extension-template 0.13.5](https://github.com/kubohiroya/turbowarp-extension-template/tree/57bc0de6de4babb5211cc14da9110bed00e1c2a5) を基にしています。[MPL-2.0](LICENSE) で提供します。

### Plus Editor からの登録

ホストは拡張を読み込む前に `installEditorProjectChat(runtime, {document, Chat, destination, collaborationDestination, recording, events, locale})` を呼び、終了時に戻り値を呼びます。専用中継を指定しないビルドでは登録しません。共同編集と同じ接続先は拒否します。参加要求はメイン画面で「作品用チャットを確認」を選び、別窓で接続先と共有範囲を確認し「同意して接続」を押した後に初めて通信します。録画状態の連携にはメディアを渡しません。登録を取り消すと退出して確認窓を閉じ、ボタンを取り除きます。

共同編集との併用試験は Co-Creation の `node scripts/build.ts --test-page` と Plus Editor Chat のビルド後に、各リポジトリの絶対パスを `CO_CREATION_DIR`、`PLUS_CHAT_DIR` に設定し、ここで `node --test tests/co-creation.browser.mjs` を実行します。2人4タブで編集し、作品停止時に作品側だけ退出して、その後も編集結果が同期することを確認します。
