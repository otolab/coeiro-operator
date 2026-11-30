/**
 * src/queue/task-queue.test.ts: TaskQueueのテスト
 */

import { describe, test, expect, beforeEach } from 'vitest';
import { getEventListeners } from 'node:events';
import { TaskQueue } from './task-queue.js';
import type { BaseTask } from './types.js';

// テスト用タスク
interface TestTask extends BaseTask {
  type: 'test';
  data: string;
}

describe('TaskQueue', () => {
  let taskQueue: TaskQueue<TestTask>;
  let processedTasks: TestTask[] = [];

  beforeEach(() => {
    processedTasks = [];
    taskQueue = new TaskQueue<TestTask>(async (task) => {
      processedTasks.push(task);
      // 処理をシミュレート
      await new Promise(resolve => setTimeout(resolve, 10));
    });
  });

  test('タスクのエンキューと処理', async () => {
    const result = taskQueue.enqueue({
      type: 'test',
      data: 'テストデータ',
    });

    expect(result.success).toBe(true);
    expect(result.taskId).toBeDefined();
    expect(result.promise).toBeDefined();

    // タスクの完了を待つ
    await result.promise;

    expect(processedTasks).toHaveLength(1);
    expect(processedTasks[0].data).toBe('テストデータ');
  });

  test('複数タスクの順次処理', async () => {
    const results = [
      taskQueue.enqueue({ type: 'test', data: 'タスク1' }),
      taskQueue.enqueue({ type: 'test', data: 'タスク2' }),
      taskQueue.enqueue({ type: 'test', data: 'タスク3' }),
    ];

    // すべてのタスクの完了を待つ
    await Promise.all(results.map(r => r.promise));

    expect(processedTasks).toHaveLength(3);
    expect(processedTasks[0].data).toBe('タスク1');
    expect(processedTasks[1].data).toBe('タスク2');
    expect(processedTasks[2].data).toBe('タスク3');
  });

  test('エラーハンドリング', async () => {
    const errorQueue = new TaskQueue<TestTask>(async (task) => {
      if (task.data === 'エラー') {
        throw new Error('処理エラー');
      }
      processedTasks.push(task);
    });

    const result1 = errorQueue.enqueue({ type: 'test', data: '正常' });
    const result2 = errorQueue.enqueue({ type: 'test', data: 'エラー' });
    const result3 = errorQueue.enqueue({ type: 'test', data: '正常2' });

    // エラーが発生してもPromiseはrejectされる
    await expect(result2.promise).rejects.toThrow('処理エラー');

    // 他のタスクは正常に処理される
    await result1.promise;
    await result3.promise;

    expect(processedTasks).toHaveLength(2);

    // エラー情報を取得
    const { errors } = await errorQueue.waitForAllTasks();
    expect(errors).toHaveLength(1);
    expect(errors[0].error.message).toBe('処理エラー');
  });

  test('キューのクリア', async () => {
    const results = [
      taskQueue.enqueue({ type: 'test', data: 'タスク1' }),
      taskQueue.enqueue({ type: 'test', data: 'タスク2' }),
      taskQueue.enqueue({ type: 'test', data: 'タスク3' }),
    ];

    // 即座にクリア
    const clearResult = await taskQueue.clear();

    expect(clearResult.removedCount).toBeGreaterThanOrEqual(0);

    // Promiseはrejectされる
    for (const result of results) {
      await expect(result.promise).rejects.toThrow('Queue cleared');
    }
  });

  test('タスクの中断', async () => {
    let abortCalled = false;
    let processingStarted = false;

    const abortQueue = new TaskQueue<TestTask>(async (task) => {
      processingStarted = true;

      // abort関数を注入
      task.abort = async () => {
        abortCalled = true;
      };

      // abortedフラグをチェックして早期終了
      if (task.aborted) {
        return;
      }

      // 長い処理をシミュレート
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 100);

        // abortedフラグの監視
        const checkAborted = setInterval(() => {
          if (task.aborted) {
            clearInterval(checkAborted);
            clearTimeout(timer);
            reject(new Error('Task aborted'));
          }
        }, 10);
      }).catch(() => {
        // 中断による例外を処理
      });

      if (!task.aborted) {
        processedTasks.push(task);
      }
    });

    const result = abortQueue.enqueue({ type: 'test', data: 'タスク' });

    // 処理開始を待つ
    await new Promise(resolve => setTimeout(resolve, 20));

    // クリアして中断
    const clearResult = await abortQueue.clear();

    expect(processingStarted).toBe(true);
    expect(clearResult.aborted).toBe(true);
    expect(abortCalled).toBe(true);

    // Promiseがrejectされることを確認（Task abortedメッセージを期待）
    await expect(result.promise).rejects.toThrow('Task aborted');
  });

  test('ステータスの取得', async () => {
    taskQueue.enqueue({ type: 'test', data: 'タスク1' });
    taskQueue.enqueue({ type: 'test', data: 'タスク2' });

    // 処理開始を待つ
    await new Promise(resolve => setTimeout(resolve, 10));

    const status = taskQueue.getStatus();

    expect(status.queueLength).toBeLessThanOrEqual(2);
    expect(status.isProcessing).toBeDefined();
    expect(status.currentTaskId).toBeDefined();
  });

  test('remainingQueueLengthが0なら処理中のタスクも完了するまで待つこと', async () => {
    let markStarted!: () => void;
    let finishTask!: () => void;
    const started = new Promise<void>(resolve => {
      markStarted = resolve;
    });
    const taskGate = new Promise<void>(resolve => {
      finishTask = resolve;
    });
    const queue = new TaskQueue<TestTask>(async () => {
      markStarted();
      await taskGate;
    });

    const task = queue.enqueue({ type: 'test', data: '処理中' });
    await started;
    const waiting = queue.waitForQueueLength(0);
    let waitCompleted = false;
    void waiting.then(() => {
      waitCompleted = true;
    });

    await Promise.resolve();
    expect(waitCompleted).toBe(false);

    finishTask();
    await waiting;
    await task.promise;
    expect(queue.listenerCount('queueChanged')).toBe(0);
    expect(queue.getStatus()).toMatchObject({ queueLength: 0, isProcessing: false });
  });

  test('remainingQueueLengthが2なら処理中を除く未着手2件で解除すること', async () => {
    const taskError = new Error('処理中タスクが後から失敗しました');
    let markFirstStarted!: () => void;
    let finishFirst!: () => void;
    const firstStarted = new Promise<void>(resolve => {
      markFirstStarted = resolve;
    });
    const firstGate = new Promise<void>(resolve => {
      finishFirst = resolve;
    });
    const queue = new TaskQueue<TestTask>(async task => {
      if (task.data === 'タスク1') {
        markFirstStarted();
        await firstGate;
        throw taskError;
      }
    });

    const tasks = [
      queue.enqueue({ type: 'test', data: 'タスク1' }),
      queue.enqueue({ type: 'test', data: 'タスク2' }),
      queue.enqueue({ type: 'test', data: 'タスク3' }),
    ];
    await firstStarted;

    await queue.waitForQueueLength(2);
    expect(queue.getStatus()).toMatchObject({
      queueLength: 2,
      isProcessing: true,
      currentTaskId: tasks[0].taskId,
    });

    finishFirst();
    await expect(tasks[0].promise).rejects.toBe(taskError);
    await Promise.all(tasks.slice(1).map(task => task.promise));
    await expect(queue.waitForQueueLength(0)).resolves.toMatchObject({
      errors: [{ error: taskError }],
    });
  });

  test('待機中の並行enqueueも解除条件の判定時に残数へ含めること', async () => {
    let markFirstStarted!: () => void;
    let finishFirst!: () => void;
    let markThirdStarted!: () => void;
    let finishThird!: () => void;
    const firstStarted = new Promise<void>(resolve => {
      markFirstStarted = resolve;
    });
    const firstGate = new Promise<void>(resolve => {
      finishFirst = resolve;
    });
    const thirdStarted = new Promise<void>(resolve => {
      markThirdStarted = resolve;
    });
    const thirdGate = new Promise<void>(resolve => {
      finishThird = resolve;
    });
    const queue = new TaskQueue<TestTask>(async task => {
      if (task.data === 'タスク1') {
        markFirstStarted();
        await firstGate;
      } else if (task.data === 'タスク3') {
        markThirdStarted();
        await thirdGate;
      }
    });

    const tasks = [
      queue.enqueue({ type: 'test', data: 'タスク1' }),
      queue.enqueue({ type: 'test', data: 'タスク2' }),
      queue.enqueue({ type: 'test', data: 'タスク3' }),
    ];
    await firstStarted;

    const waiting = queue.waitForQueueLength(1);
    let waitCompleted = false;
    void waiting.then(() => {
      waitCompleted = true;
    });

    const parallelTask = queue.enqueue({ type: 'test', data: '並行enqueue' });
    await Promise.resolve();
    expect(waitCompleted).toBe(false);

    finishFirst();
    await thirdStarted;
    await waiting;
    expect(queue.getStatus()).toMatchObject({
      queueLength: 1,
      isProcessing: true,
      currentTaskId: tasks[2].taskId,
    });

    finishThird();
    await Promise.all([...tasks, parallelTask].map(task => task.promise));
  });

  test('呼び出し元によるキャンセルはlistenerを片付け、未報告エラーを次の完了待ちへ残すこと', async () => {
    const taskError = new Error('先行タスクが失敗しました');
    let markBlockedTaskStarted!: () => void;
    let finishBlockedTask!: () => void;
    const blockedTaskStarted = new Promise<void>(resolve => {
      markBlockedTaskStarted = resolve;
    });
    const blockedTaskGate = new Promise<void>(resolve => {
      finishBlockedTask = resolve;
    });
    const queue = new TaskQueue<TestTask>(async task => {
      if (task.data === '失敗') {
        throw taskError;
      }
      markBlockedTaskStarted();
      await blockedTaskGate;
    });

    const failedTask = queue.enqueue({ type: 'test', data: '失敗' });
    const taskRejection = expect(failedTask.promise).rejects.toBe(taskError);
    const blockedTask = queue.enqueue({ type: 'test', data: '処理中' });
    await blockedTaskStarted;
    await taskRejection;

    const controller = new AbortController();
    const cancellation = new Error('caller cancelled');
    const waiting = queue.waitForQueueLength(0, { signal: controller.signal });
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(1);
    controller.abort(cancellation);

    await expect(waiting).rejects.toBe(cancellation);
    expect(queue.listenerCount('queueChanged')).toBe(0);
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0);

    finishBlockedTask();
    await blockedTask.promise;
    await expect(queue.waitForQueueLength(0)).resolves.toMatchObject({
      errors: [{ error: taskError }],
    });
  });

  test('並行する待機では先に条件へ達した呼び出しが未報告エラーを受け取ること', async () => {
    const taskError = new Error('待機前のタスク失敗');
    let markBlockedTaskStarted!: () => void;
    let finishBlockedTask!: () => void;
    const blockedTaskStarted = new Promise<void>(resolve => {
      markBlockedTaskStarted = resolve;
    });
    const blockedTaskGate = new Promise<void>(resolve => {
      finishBlockedTask = resolve;
    });
    const queue = new TaskQueue<TestTask>(async task => {
      if (task.data === '失敗') {
        throw taskError;
      }
      markBlockedTaskStarted();
      await blockedTaskGate;
    });

    const failedTask = queue.enqueue({ type: 'test', data: '失敗' });
    const taskRejection = expect(failedTask.promise).rejects.toBe(taskError);
    const blockedTask = queue.enqueue({ type: 'test', data: '処理中' });
    await blockedTaskStarted;
    await taskRejection;

    const idleWait = queue.waitForQueueLength(0);
    const positiveThresholdWait = await queue.waitForQueueLength(1);
    expect(positiveThresholdWait.errors).toEqual([{ taskId: failedTask.taskId, error: taskError }]);

    finishBlockedTask();
    await blockedTask.promise;
    await expect(idleWait).resolves.toEqual({ errors: [] });
  });
});
