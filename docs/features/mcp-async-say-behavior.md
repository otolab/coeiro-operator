# Queue統一実装による CLI vs MCP 実行モード

## 概要

COEIRO Operatorは、SpeechQueueを基盤とした統一実装により、CLIツールとMCPサーバーで最適化された動作を提供します。すべての音声処理（ウォームアップ、音声合成、完了待機）がqueue経由で実行されます。

## Queue統一実装の設計

### 共通基盤：SpeechQueue
- **タスクタイプ**: `speech`, `warmup`, `completion_wait`
- **処理方式**: 順次キュー処理で一貫性を保証
- **柔軟性**: 同期・非同期実行を両方サポート

### CLI実行モード（queue統一版）
- **目的**: ユーザーが音声の完了を確認できる同期的な動作
- **メソッド**: `synthesizeText()` 
- **動作フロー**: 
  1. `enqueueWarmupAndWait()` - ドライバーウォームアップ
  2. `enqueueAndWait()` - 音声合成実行
  3. `enqueueCompletionWaitAndWait()` - 再生完了待機
- **特徴**: 全てqueue経由、同期的に完了を待機

### MCP実行モード（queue統一版）
- **目的**: Claude Codeの応答性を重視した非同期動作
- **メソッド**: `synthesizeTextAsync()` → `enqueue()`
- **動作フロー**: SpeechQueueにタスク投稿のみ
- **特徴**: 即座にレスポンス、ウォームアップ・完了待機なし

## 動作の特徴

### レスポンス時間
- **CLI**: 音声合成完了まで待機（数秒）
- **MCP**: 即座にレスポンス（< 100ms）

### レスポンス内容
- **CLI**: 完了後に結果を表示
- **MCP**: タスク投稿の確認のみ

### ログ出力
- 音声合成の完了ログは非同期で出力されます
- エラーが発生した場合も非同期でログに記録されます

## 利点

1. **高速なレスポンス**: Claude Codeの応答性向上
2. **並行実行**: 複数の音声合成タスクの同時実行が可能
3. **ユーザビリティ**: 長い音声でもツールがブロックされない
4. **システム安定性**: 音声合成エラーがMCPサーバーをブロックしない

## 注意点

- `say` の応答はキューへの追加を示すもので、再生完了を示すものではありません。
- `wait_for_task_completion` は個別 task ID ではなく音声キュー全体を対象にします。既定の `remainingQueueLength: 0` は処理中タスクも含めて idle まで待ちます。1以上を指定すると、未着手の待ち行列数が指定数以下になった時点で返ります。処理中タスクは数えないため、待機が返った後も処理が続き、後から失敗することがあります。
- 待機条件を判定する時点までに並行 enqueue されたタスクは残数に含まれます。待機はキューを予約・ロックしないため、戻った後に追加されたタスクの完了は保証しません。
- TaskQueue は未報告エラーを保持し、待機条件に達した呼び出しが未報告分を引き取ります。idle で呼んだ場合も同じ規則です。引き取ったエラーが複数ある場合、最初のエラーが `SayCoeiroink.waitForQueueLength` から呼び出し元へ伝播します。並行 wait がある場合、条件に先に達した呼び出しが未報告分を引き取ります。
- 既定タイムアウトは30秒です。timeout は現在状態を含む警告結果、呼び出し元によるキャンセルはキャンセルエラーとして返ります。どちらも内部 waiter・event listener・timer を片付け、未報告エラーは次に条件を満たした待機へ残します。
- キューが空であることは処理終了の確認であり、音声再生の成功保証ではありません。

## MCP Tasks protocol との違い

ここでいう「タスク」は COEIRO Operator 内部の SpeechQueue のタスクです。`say` は通常の MCP `tools/call` に対してアプリ内 task ID を含む tool result を返し、`wait_for_task_completion` や `queue_status` も通常の `tools/call` として提供します。MCP の task-augmented execution や `tasks/*` は使用していません。

SDK v2 移行後の `tools/list` では、v1 が返していた `execution.taskSupport: "forbidden"` が省略されます。MCP 2025-11-25 仕様では省略も forbidden を意味するため、通常の tool call と SpeechQueue の動作は変わりません。MCP 2026-07-28 仕様では Tasks は別 extension となっていますが、本サーバーはその extension を提供していません。

field の存在を前提とする独自 client からは JSON の形が変わって見えます。標準仕様に従う client は省略を task 非対応として扱えます。接続先の外部 client が field の存在を個別に確認しているかどうかは、このリポジトリからは確認できません。
