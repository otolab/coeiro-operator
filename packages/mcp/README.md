# @coeiro-operator/mcp

COEIROINK音声合成のMCP（Model Context Protocol）サーバー

Claude Codeで音声対話機能を実現するMCPサーバーです。

## インストール

### 方法1: グローバルインストール（推奨）

```bash
# インストール
npm install -g @coeiro-operator/mcp

# MCPサーバーを登録
claude mcp add coeiro-operator
```

### 方法2: npxで直接実行

`claude_desktop_config.json`に直接追加：

```json
{
  "mcpServers": {
    "coeiro-operator": {
      "command": "npx",
      "args": ["-y", "--package", "@coeiro-operator/mcp", "coeiro-operator"]
    }
  }
}
```

※ `npx -y --package "@coeiro-operator/mcp" coeiro-operator`でパッケージを自動インストールして`coeiro-operator`コマンドを実行します

## 提供される機能

### 音声合成

- `say` - 日本語テキストを音声で読み上げ
- `operator_assign` - オペレータ（音声キャラクター）の割り当て
- `operator_release` - オペレータの解放
- `operator_status` - 現在のオペレータ状態確認
- `operator_available` - 利用可能なオペレータ一覧
- `operator_styles` - 音声スタイル一覧
- `queue_status` - 音声キューの状態確認
- `queue_clear` - 待機中の音声タスクを削除
- `playback_stop` - 再生中の発話を停止
- `wait_for_task_completion` - 音声キューが指定した残数になるまで待機（0なら処理中タスクも含めて空になるまで）

### ユーザー辞書

- `dictionary_register` - 単語の読み方を登録

### デバッグ

- `debug_logs` - デバッグログの取得

### MCP Skills

MCP サーバーから、利用シーン別の次の Skill を配布します。

- [`coeiro-operator-basics`](https://github.com/otolab/coeiro-operator/blob/main/packages/mcp/skills/coeiro-operator-basics/SKILL.md) - 日本語の読み上げとオペレータの基本
- [`coeiro-operator-mode`](https://github.com/otolab/coeiro-operator/blob/main/packages/mcp/skills/coeiro-operator-mode/SKILL.md) - 作業中の音声通知役として使う場合の振る舞い

Skills over MCP 拡張に対応するクライアントでは、サーバーの Skill 一覧から必要な Skill を確認して読み込めます。npm 配布物には `dist/skills/` 以下のファイルが含まれ、各ファイルの source of truth は上記の GitHub リンク先です。

オペレータの割り当て時にキャラクターの `greeting` が設定されていれば、挨拶は自動で音声キューに追加されます。一方、`operator_release` は割り当てを解放するだけで、`farewell` は発話しません。運用の詳細は上記 Skill を参照してください。

## MCP tool metadata と音声キュー

SDK v2 への移行により、`tools/list` の各 tool から `execution.taskSupport: "forbidden"` が省略されます。MCP 2025-11-25 仕様では、この field の省略も task-augmented execution 非対応を意味します。通常の `tools/call` による機能や、COEIRO Operator が MCP Tasks を提供しない点に変更はありません。

`say` の応答に含まれる task ID は、音声再生キューが発行するアプリ内 ID です。MCP の Tasks protocol とは別の仕組みで、`wait_for_task_completion` や `queue_status` も通常の `tools/call` で利用します。MCP 2026-07-28 の Tasks extension はこのサーバーでは実装していません。

`wait_for_task_completion` は個別 task ID ではなく共有キュー全体を待ちます。`remainingQueueLength: 0`（既定値）は処理中タスクを含めて idle まで待ち、1以上は未着手の待ち行列数が指定数以下になった時点で返ります（処理中タスクは数えません）。解除条件の判定前に並行 enqueue されたタスクは残数に含みますが、待機が返った後に追加されたタスクまでは待ちません。キューを予約・ロックする機能ではありません。

音声キューは未報告のタスクエラーを保持します。待機条件に先に達した呼び出しが未報告分を引き取り、最初のエラーをツールエラーとして返します。すでに idle の場合も同じです。正の残数で待っている間に処理中タスクが後から失敗した場合、そのエラーは次の完了待ちに残ります。timeout（既定30秒、1〜60秒）は現在状態を含む警告結果、呼び出し元によるキャンセルはキャンセルエラーとして返り、どちらも内部 waiter と listener を片付けます。timeout とキャンセルでは未報告エラーを消費しません。待機完了や idle は音声再生の成功を保証しません。

MCP 仕様に従う client は、field の省略を task execution 非対応として扱えます。JSON 内で `execution` の存在を直接調べている独自 client は、field がない場合も非対応として扱うようにしてください。リポジトリでは Claude Code / Claude Desktop を利用例として案内していますが、実際に接続している外部 client の種類・版や独自実装の利用状況までは把握していません。

## 使用例（Claude Codeでの会話）

```
ユーザー: こんにちはと音声で言って

Claude Code: [say ツールを使用して「こんにちは」を音声出力]

ユーザー: つくよみちゃんに切り替えて

Claude Code: [operator_assign ツールでtsukuyomiに切り替え]

ユーザー: ひそひそ声でお疲れ様と言って

Claude Code: [say ツールでstyleName: "ひそひそ"を指定して音声出力]
```

※ MCPツールはClaude Codeが自動的に判断して使用します

## 動作要件

- Node.js 20以上
- COEIROINK本体が起動済み（http://localhost:50032）
- Claude Code（MCPクライアント）

## 詳細

完全なドキュメントは [GitHub](https://github.com/otolab/coeiro-operator) を参照してください。

## ライセンス

MIT
