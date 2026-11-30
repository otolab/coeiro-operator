---
"@coeiro-operator/audio": patch
"@coeiro-operator/mcp": patch
---

`wait_for_task_completion` が失敗・timeout・caller cancellation を一貫して扱い、解除時に内部 waiter を片付けるようにします。

### 詳細
- idle 時も未報告のタスクエラーを完了待ちから報告します。
- timeout / 呼び出し元によるキャンセルで waiter、timer、event listener を解除し、未報告エラーは次の完了待ちに残します。
- `remainingQueueLength` が処理中タスクと並行 enqueue をどう扱うか明確にします。
