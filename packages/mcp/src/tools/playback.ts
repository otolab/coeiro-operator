import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { SayCoeiroink } from '@coeiro-operator/audio';
import type { ToolResponse } from '../types.js';
import { registerToolWithZodShape } from './register-tool.js';

/**
 * queue_statusツールの登録
 * 音声キューの状態を確認します
 */
export function registerQueueStatusTool(
  server: McpServer,
  sayCoeiroink: SayCoeiroink
): void {
  registerToolWithZodShape(
    server,
    'queue_status',
    {
      description:
        '共有音声キューの現在の状態を確認します。キュー長、処理中かどうか、次のタスクIDを返します。タスクの成功・失敗履歴は返さないため、キューが空でも正常再生の保証にはなりません。',
      inputSchema: {},
    },
    async (): Promise<ToolResponse> => {
      try {
        const status = sayCoeiroink.getSpeechQueueStatus();

        let statusText = '📊 音声キューステータス\n\n';
        statusText += `キュー長: ${status.queueLength} 個\n`;
        statusText += `処理状態: ${status.isProcessing ? '🔄 処理中' : '⏸️ 待機中'}\n`;

        if (status.nextTaskId !== null) {
          statusText += `次のタスクID: ${status.nextTaskId}\n`;
        } else {
          statusText += `次のタスク: なし\n`;
        }

        if (status.queueLength === 0 && !status.isProcessing) {
          statusText += '\n💡 キューは空で、待機中です。';
        } else if (status.isProcessing) {
          statusText += '\n⚡ 音声処理が実行中です。';
        }

        return {
          content: [
            {
              type: 'text',
              text: statusText,
            },
          ],
        };
      } catch (error) {
        throw new Error(`キューステータス取得エラー: ${(error as Error).message}`);
      }
    }
  );
}

/**
 * queue_clearツールの登録
 * 音声キューをクリアします
 */
export function registerQueueClearTool(
  server: McpServer,
  sayCoeiroink: SayCoeiroink
): void {
  registerToolWithZodShape(
    server,
    'queue_clear',
    {
      description:
        '待機中の音声タスクを削除します。taskIds を指定すると該当するタスクを対象にし、省略すると待機中のタスクをすべて削除します。再生中の音声は停止しません。',
      inputSchema: {
        taskIds: z
          .array(z.number())
          .optional()
          .describe('削除する待機中タスクのIDリスト（省略時はすべて削除）'),
      },
    },
    async (args): Promise<ToolResponse> => {
      const { taskIds } = args || {};

      try {
        const statusBefore = sayCoeiroink.getSpeechQueueStatus();
        const result = await sayCoeiroink.clearSpeechQueue(taskIds);

        let resultText: string;

        if (taskIds && taskIds.length > 0) {
          // 特定タスクの削除
          resultText = '🗑️ 指定されたタスクを削除しました\n\n';
          resultText += `削除されたタスク数: ${result.removedCount} 個\n`;
          resultText += `指定されたタスクID: ${taskIds.join(', ')}\n`;

          if (result.removedCount < taskIds.length) {
            resultText += `\n⚠️ 一部のタスクIDが見つかりませんでした。`;
          }
        } else {
          // 全タスクの削除
          resultText = '🗑️ キューをクリアしました\n\n';
          resultText += `削除されたタスク数: ${result.removedCount} 個\n`;
        }

        if (statusBefore.isProcessing) {
          resultText += '\n⚠️ 注意: 現在再生中の音声は継続されます。';
        }

        return {
          content: [
            {
              type: 'text',
              text: resultText,
            },
          ],
        };
      } catch (error) {
        throw new Error(`キュークリアエラー: ${(error as Error).message}`);
      }
    }
  );
}

/**
 * playback_stopツールの登録
 * 音声再生を停止します（チャンク境界で停止）
 */
export function registerPlaybackStopTool(
  server: McpServer,
  sayCoeiroink: SayCoeiroink
): void {
  registerToolWithZodShape(
    server,
    'playback_stop',
    {
      description:
        '再生中の音声を停止します。現在のチャンクは最後まで再生され、その次のチャンクから停止します。キューで待機中のタスクは削除しません。',
      inputSchema: {},
    },
    async (): Promise<ToolResponse> => {
      try {
        sayCoeiroink.stopPlayback();

        const status = sayCoeiroink.getSpeechQueueStatus();

        let resultText = '⏹️ 音声再生の停止を要求しました\n\n';
        resultText += '⚠️ 注意:\n';
        resultText += '- 現在再生中のチャンク（文）は最後まで再生されます\n';
        resultText += '- 次のチャンクからは再生されません\n';
        resultText += `- キューにある ${status.queueLength} 個のタスクは削除されていません\n\n`;
        resultText += '💡 タスクも削除する場合は queue_clear を使用してください';

        return {
          content: [
            {
              type: 'text',
              text: resultText,
            },
          ],
        };
      } catch (error) {
        throw new Error(`再生停止エラー: ${(error as Error).message}`);
      }
    }
  );
}

/**
 * wait_for_task_completionツールの登録
 * 音声タスクの完了を待機します
 */
export function registerWaitForTaskCompletionTool(
  server: McpServer,
  sayCoeiroink: SayCoeiroink
): void {
  registerToolWithZodShape(
    server,
    'wait_for_task_completion',
    {
      description:
        '個別の say タスクではなく共有音声キューを待機します。remainingQueueLength が 0（既定値）なら処理中タスクも含めて idle まで、1 以上なら未着手の待ち行列数が指定数以下になるまで待ちます（処理中タスクは数えません）。条件に先に達した待機が未報告エラーを引き取り、複数あれば最初の1件がツールエラーになります。timeout（既定30秒、1〜60秒）は現在状態を含む警告結果、呼び出し元によるキャンセルはキャンセルエラーになります。timeout とキャンセルでは待機を中止し、未報告エラーは次の完了待ちに残します。待機中はキューを予約せず、条件判定前に追加されたタスクも残数に含みます。待機完了は音声の正常再生を保証しません。',
      inputSchema: {
        timeout: z
          .number()
          .min(1000)
          .max(60000)
          .optional()
          .describe('待機時間の上限（ミリ秒、1,000〜60,000、既定値30,000。超過時は状態付き警告結果）'),
        remainingQueueLength: z
          .number()
          .min(0)
          .optional()
          .describe('待機を解除する未着手タスク数（既定値0は処理中も含むidle、1以上は処理中を数えない）'),
      },
    },
    async (args, { mcpReq: { signal } }): Promise<ToolResponse> => {
      const { timeout = 30000, remainingQueueLength = 0 } = args || {};

      if (signal.aborted) {
        throw createCallerCancellationError(signal);
      }

      const startTime = Date.now();
      const waitController = new AbortController();
      let timedOut = false;
      const abortForCaller = () => waitController.abort(signal.reason);
      const timeoutId = setTimeout(() => {
        timedOut = true;
        waitController.abort(new Error('Timeout'));
      }, timeout);
      signal.addEventListener('abort', abortForCaller, { once: true });

      try {
        await sayCoeiroink.waitForQueueLength(remainingQueueLength, {
          signal: waitController.signal,
        });

        const waitedSeconds = ((Date.now() - startTime) / 1000).toFixed(1);
        const finalStatus = sayCoeiroink.getSpeechQueueStatus();

        const completionMessage = remainingQueueLength === 0
          ? '💡 すべての音声処理が完了しました。'
          : `💡 未着手の待ち行列が目標数（${remainingQueueLength}個）以下になりました。`;

        return {
          content: [
            {
              type: 'text',
              text:
                `✅ 待機完了\n\n` +
                `待機時間: ${waitedSeconds}秒\n` +
                `最終ステータス:\n` +
                `  - キュー長: ${finalStatus.queueLength} 個\n` +
                `  - 処理状態: ${finalStatus.isProcessing ? '処理中' : '待機中'}\n\n` +
                completionMessage,
            },
          ],
        };
      } catch (error) {
        if (signal.aborted) {
          throw createCallerCancellationError(signal);
        }

        if (timedOut) {
          const currentStatus = sayCoeiroink.getSpeechQueueStatus();
          const timeoutMessage = remainingQueueLength === 0
            ? '⚠️ タスクがまだ完了していません。'
            : `⚠️ 未着手の待ち行列が目標数（${remainingQueueLength}個）まで減っていません。`;

          return {
            content: [
              {
                type: 'text',
                text:
                  `⏱️ タイムアウト（${timeout / 1000}秒）しました\n\n` +
                  `現在のステータス:\n` +
                  `  - キュー長: ${currentStatus.queueLength} 個\n` +
                  `  - 処理状態: ${currentStatus.isProcessing ? '処理中' : '待機中'}\n\n` +
                  timeoutMessage,
              },
            ],
          };
        }

        throw new Error(`タスク待機エラー: ${(error as Error).message}`);
      } finally {
        clearTimeout(timeoutId);
        signal.removeEventListener('abort', abortForCaller);
      }
    }
  );
}

function createCallerCancellationError(signal: AbortSignal): Error {
  const reason = signal.reason;
  const message = reason instanceof Error
    ? reason.message
    : reason === undefined
      ? '呼び出し元によって待機がキャンセルされました'
      : String(reason);
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}
