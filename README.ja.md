# TurboWarp Chat

<img src="assets/block-icon.svg" alt="" width="48" height="48">

[English](README.md) | 日本語

作品専用のチャットルームへの招待や参加、発言の送受信を画面から独立して扱います。 [#437](https://github.com/kubohiroya/turbowarp-plus-packages/issues/437) の開発用の初期構成です。機能本体は今後実装します。

## 現在の動作

「チャット API に接続している」は、ホストからこのインスタンスに API の提供元が渡されたかを調べます。単体の `dist/turbowarp-chat.js` を読み込むと、このブロックが1個登録され、照会結果は偽になります。通信やバックグラウンド処理は開始しません。開発用 ID `kubohiroyachat` と opcode `hasProvider` は暫定です。

## ビルドと検証

Node.js 26 と pnpm 11.28.8 を使用します。単体版、マニフェスト、型定義付きの ESM モジュールを生成します。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm check
```

## ホストへの接続例

ビルド後のローカルパッケージまたは `/bundle-module` を参照します。インポート時にブロックは登録されません。[ProjectChat の契約案](src/api.ts) に沿った実装をホスト側から渡し、その寿命もホスト側で管理します。

```ts
import {createExtension, type ProjectChat, type ScratchApi} from '@kubohiroya/turbowarp-chat';

export function register(scratch: ScratchApi, api: ProjectChat) {
  scratch.extensions.register(createExtension(scratch, api));
}
```

## 関連 Issue

[#442](https://github.com/kubohiroya/turbowarp-plus-packages/issues/442) · [#437](https://github.com/kubohiroya/turbowarp-plus-packages/issues/437) · [#440](https://github.com/kubohiroya/turbowarp-plus-packages/issues/440) · [#461](https://github.com/kubohiroya/turbowarp-plus-packages/issues/461) · [#447](https://github.com/kubohiroya/turbowarp-plus-packages/issues/447)

ビルド構成は [turbowarp-extension-template 0.13.5](https://github.com/kubohiroya/turbowarp-extension-template/tree/57bc0de6de4babb5211cc14da9110bed00e1c2a5) を基にしています。[MPL-2.0](LICENSE) で提供します。
