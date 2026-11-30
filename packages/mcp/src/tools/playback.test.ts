/**
 * Playback Tools Unit Tests
 * tools/playback.tsのユニットテスト
 */

import { describe, test, expect, beforeEach, vi } from 'vitest';
import { McpServer } from '@modelcontextprotocol/server';
import { getEventListeners } from 'node:events';
import type { SayCoeiroink } from '@coeiro-operator/audio';
import { TaskQueue } from '../../../audio/src/queue/task-queue.js';
import type { BaseTask } from '../../../audio/src/queue/types.js';
import {
  registerQueueStatusTool,
  registerQueueClearTool,
  registerPlaybackStopTool,
  registerWaitForTaskCompletionTool,
} from './playback.js';

interface PlaybackTestTask extends BaseTask {
  type: 'test';
}

function requestContext(signal = new AbortController().signal) {
  return { mcpReq: { signal } };
}

function createQueueBackedSay(queue: TaskQueue<PlaybackTestTask>): SayCoeiroink {
  return {
    getSpeechQueueStatus: () => queue.getStatus(),
    waitForQueueLength: async (targetLength: number, waitOptions: { signal?: AbortSignal }) => {
      const result = await queue.waitForQueueLength(targetLength, waitOptions);
      if (result.errors.length > 0) {
        throw result.errors[0].error;
      }
    },
  } as unknown as SayCoeiroink;
}

describe('Playback Tools', () => {
  let mockServer: McpServer;
  let mockSayCoeiroink: SayCoeiroink;
  let registeredTools: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    registeredTools = new Map();

    // モックサーバーの作成
    mockServer = {
      registerTool: vi.fn((name: string, schema: any, handler: any) => {
        registeredTools.set(name, { schema, handler });
      }),
    } as any;

    // SayCoeiroinkのモック
    mockSayCoeiroink = {
      getSpeechQueueStatus: vi.fn(),
      clearSpeechQueue: vi.fn(),
      stopPlayback: vi.fn(),
      waitForQueueLength: vi.fn(),
    } as any;
  });

  test('ツール説明にキュー操作の契約が含まれること', () => {
    registerQueueStatusTool(mockServer, mockSayCoeiroink);
    registerQueueClearTool(mockServer, mockSayCoeiroink);
    registerPlaybackStopTool(mockServer, mockSayCoeiroink);
    registerWaitForTaskCompletionTool(mockServer, mockSayCoeiroink);

    expect(registeredTools.get('queue_status').schema.description).toContain(
      '成功・失敗履歴は返さない'
    );
    expect(registeredTools.get('queue_clear').schema.description).toContain(
      '再生中の音声は停止しません'
    );
    expect(registeredTools.get('playback_stop').schema.description).toContain(
      '現在のチャンクは最後まで再生'
    );
    expect(registeredTools.get('wait_for_task_completion').schema.description).toContain(
      '個別の say タスクではなく共有音声キューを待機'
    );
    const waitDescription = registeredTools.get('wait_for_task_completion').schema.description;
    expect(waitDescription).toContain('処理中タスクも含めて idle');
    expect(waitDescription).toContain('条件に先に達した待機が未報告エラーを引き取り');
    expect(waitDescription).toContain('未報告エラーは次の完了待ちに残します');
    expect(waitDescription).not.toContain('待機処理は取り消されません');
    expect(waitDescription).not.toContain('待機を重ねないでください');
  });

  describe('registerQueueStatusTool', () => {
    test('ツールが正しく登録されること', () => {
      registerQueueStatusTool(mockServer, mockSayCoeiroink);

      expect(mockServer.registerTool).toHaveBeenCalledWith(
        'queue_status',
        expect.any(Object),
        expect.any(Function)
      );
    });

    test('キューステータスが取得できること', async () => {
      registerQueueStatusTool(mockServer, mockSayCoeiroink);

      vi.mocked(mockSayCoeiroink.getSpeechQueueStatus).mockReturnValue({
        queueLength: 3,
        isProcessing: true,
        nextTaskId: 12345,
        currentTaskId: 12344,
      });

      const tool = registeredTools.get('queue_status');
      const result = await tool.handler({}, requestContext());

      expect(result.content[0].text).toContain('キュー長: 3');
      expect(result.content[0].text).toContain('処理中');
      expect(result.content[0].text).toContain('12345');
    });

    test('キューが空の場合のステータスが表示されること', async () => {
      registerQueueStatusTool(mockServer, mockSayCoeiroink);

      vi.mocked(mockSayCoeiroink.getSpeechQueueStatus).mockReturnValue({
        queueLength: 0,
        isProcessing: false,
        nextTaskId: null,
        currentTaskId: null,
      });

      const tool = registeredTools.get('queue_status');
      const result = await tool.handler({}, requestContext());

      expect(result.content[0].text).toContain('キュー長: 0');
      expect(result.content[0].text).toContain('待機中');
    });
  });

  describe('registerQueueClearTool', () => {
    test('ツールが正しく登録されること', () => {
      registerQueueClearTool(mockServer, mockSayCoeiroink);

      expect(mockServer.registerTool).toHaveBeenCalledWith(
        'queue_clear',
        expect.any(Object),
        expect.any(Function)
      );
    });

    test('キュー全体がクリアされること', async () => {
      registerQueueClearTool(mockServer, mockSayCoeiroink);

      vi.mocked(mockSayCoeiroink.getSpeechQueueStatus).mockReturnValue({
        queueLength: 0,
        isProcessing: false,
        nextTaskId: null,
        currentTaskId: null,
      });
      vi.mocked(mockSayCoeiroink.clearSpeechQueue).mockResolvedValue({
        removedCount: 5,
      });

      const tool = registeredTools.get('queue_clear');
      const result = await tool.handler({}, requestContext());

      expect(mockSayCoeiroink.clearSpeechQueue).toHaveBeenCalledWith(undefined);
      expect(result.content[0].text).toContain('5');
    });

    test('特定のタスクIDのみがクリアされること', async () => {
      registerQueueClearTool(mockServer, mockSayCoeiroink);

      vi.mocked(mockSayCoeiroink.getSpeechQueueStatus).mockReturnValue({
        queueLength: 0,
        isProcessing: false,
        nextTaskId: null,
        currentTaskId: null,
      });
      vi.mocked(mockSayCoeiroink.clearSpeechQueue).mockResolvedValue({
        removedCount: 2,
      });

      const tool = registeredTools.get('queue_clear');
      const result = await tool.handler({ taskIds: [12345, 12346] }, requestContext());

      expect(mockSayCoeiroink.clearSpeechQueue).toHaveBeenCalledWith([12345, 12346]);
      expect(result.content[0].text).toContain('2');
    });

    test('クリアするタスクがない場合のメッセージが表示されること', async () => {
      registerQueueClearTool(mockServer, mockSayCoeiroink);

      vi.mocked(mockSayCoeiroink.getSpeechQueueStatus).mockReturnValue({
        queueLength: 0,
        isProcessing: false,
        nextTaskId: null,
        currentTaskId: null,
      });
      vi.mocked(mockSayCoeiroink.clearSpeechQueue).mockResolvedValue({
        removedCount: 0,
      });

      const tool = registeredTools.get('queue_clear');
      const result = await tool.handler({}, requestContext());

      expect(result.content[0].text).toContain('0');
    });
  });

  describe('registerPlaybackStopTool', () => {
    test('ツールが正しく登録されること', () => {
      registerPlaybackStopTool(mockServer, mockSayCoeiroink);

      expect(mockServer.registerTool).toHaveBeenCalledWith(
        'playback_stop',
        expect.any(Object),
        expect.any(Function)
      );
    });

    test('再生停止が成功すること', async () => {
      registerPlaybackStopTool(mockServer, mockSayCoeiroink);

      vi.mocked(mockSayCoeiroink.stopPlayback).mockReturnValue(undefined);
      vi.mocked(mockSayCoeiroink.getSpeechQueueStatus).mockReturnValue({
        queueLength: 0,
        isProcessing: false,
        nextTaskId: null,
        currentTaskId: null,
      });

      const tool = registeredTools.get('playback_stop');
      const result = await tool.handler({}, requestContext());

      expect(mockSayCoeiroink.stopPlayback).toHaveBeenCalled();
      expect(result.content[0].text).toContain('音声再生の停止を要求しました');
    });
  });

  describe('registerWaitForTaskCompletionTool', () => {
    test('ツールが正しく登録されること', () => {
      registerWaitForTaskCompletionTool(mockServer, mockSayCoeiroink);

      expect(mockServer.registerTool).toHaveBeenCalledWith(
        'wait_for_task_completion',
        expect.any(Object),
        expect.any(Function)
      );
    });

    test('全タスク完了まで待機すること（デフォルト）', async () => {
      registerWaitForTaskCompletionTool(mockServer, mockSayCoeiroink);

      vi.mocked(mockSayCoeiroink.getSpeechQueueStatus).mockReturnValue({
        queueLength: 3,
        isProcessing: true,
        nextTaskId: 12345,
        currentTaskId: 12344,
      });
      vi.mocked(mockSayCoeiroink.waitForQueueLength).mockResolvedValue();

      const tool = registeredTools.get('wait_for_task_completion');
      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
      let result: any;
      try {
        result = await tool.handler({}, requestContext());
        expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
      } finally {
        clearTimeoutSpy.mockRestore();
      }

      expect(mockSayCoeiroink.waitForQueueLength).toHaveBeenCalledWith(
        0,
        { signal: expect.any(AbortSignal) }
      );
      expect(result.content[0].text).toContain('待機完了');
    });

    test('指定したキュー長まで待機すること', async () => {
      registerWaitForTaskCompletionTool(mockServer, mockSayCoeiroink);

      vi.mocked(mockSayCoeiroink.getSpeechQueueStatus).mockReturnValue({
        queueLength: 5,
        isProcessing: true,
        nextTaskId: 12345,
        currentTaskId: 12344,
      });
      vi.mocked(mockSayCoeiroink.waitForQueueLength).mockResolvedValue();

      const tool = registeredTools.get('wait_for_task_completion');
      const result = await tool.handler(
        { remainingQueueLength: 2, timeout: 10000 },
        requestContext()
      );

      expect(mockSayCoeiroink.waitForQueueLength).toHaveBeenCalledWith(
        2,
        { signal: expect.any(AbortSignal) }
      );
      expect(result.content[0].text).toContain('待機完了');
    });

    test('idle前に発生した未報告エラーも完了待ちのエラーとして伝播すること', async () => {
      registerWaitForTaskCompletionTool(mockServer, mockSayCoeiroink);

      const previousTaskError = new Error('前の音声タスクに失敗しました');
      vi.mocked(mockSayCoeiroink.waitForQueueLength).mockRejectedValueOnce(previousTaskError);

      const tool = registeredTools.get('wait_for_task_completion');
      await expect(tool.handler({}, requestContext())).rejects.toThrow(
        `タスク待機エラー: ${previousTaskError.message}`
      );
      expect(mockSayCoeiroink.waitForQueueLength).toHaveBeenCalledWith(
        0,
        { signal: expect.any(AbortSignal) }
      );
    });

    test('実タイマーのtimeout後はwaiterとlistenerを片付け、再試行で増やさないこと', async () => {
      const taskError = new Error('待機前のタスク失敗');
      let markBlockedTaskStarted!: () => void;
      let finishBlockedTask!: () => void;
      const blockedTaskStarted = new Promise<void>(resolve => {
        markBlockedTaskStarted = resolve;
      });
      const blockedTaskGate = new Promise<void>(resolve => {
        finishBlockedTask = resolve;
      });
      const queue = new TaskQueue<PlaybackTestTask>(async task => {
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

      mockSayCoeiroink = createQueueBackedSay(queue);
      registerWaitForTaskCompletionTool(mockServer, mockSayCoeiroink);
      const tool = registeredTools.get('wait_for_task_completion');
      const callerController = new AbortController();
      const callerSignal = callerController.signal;
      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');

      try {
        const firstResult = await tool.handler(
          { timeout: 1000 },
          requestContext(callerSignal)
        );
        expect(firstResult.content[0].text).toContain('タイムアウト');
        expect(queue.listenerCount('queueChanged')).toBe(0);
        expect(getEventListeners(callerSignal, 'abort')).toHaveLength(0);

        const retryResult = await tool.handler(
          { timeout: 1000 },
          requestContext(callerSignal)
        );
        expect(retryResult.content[0].text).toContain('タイムアウト');
        expect(queue.listenerCount('queueChanged')).toBe(0);
        expect(clearTimeoutSpy).toHaveBeenCalledTimes(2);

        finishBlockedTask();
        await blockedTask.promise;

        await expect(tool.handler({}, requestContext(callerSignal))).rejects.toThrow(
          `タスク待機エラー: ${taskError.message}`
        );
        expect(queue.listenerCount('queueChanged')).toBe(0);
        expect(getEventListeners(callerSignal, 'abort')).toHaveLength(0);
        expect(clearTimeoutSpy).toHaveBeenCalledTimes(3);
      } finally {
        clearTimeoutSpy.mockRestore();
        finishBlockedTask();
        await blockedTask.promise;
      }
    });

    test('呼び出し元によるキャンセルはtimeoutと区別され、waiterを片付けること', async () => {
      let markStarted!: () => void;
      let finishTask!: () => void;
      const started = new Promise<void>(resolve => {
        markStarted = resolve;
      });
      const taskGate = new Promise<void>(resolve => {
        finishTask = resolve;
      });
      const queue = new TaskQueue<PlaybackTestTask>(async () => {
        markStarted();
        await taskGate;
      });
      const task = queue.enqueue({ type: 'test' });
      await started;

      mockSayCoeiroink = createQueueBackedSay(queue);
      registerWaitForTaskCompletionTool(mockServer, mockSayCoeiroink);
      const tool = registeredTools.get('wait_for_task_completion');
      const controller = new AbortController();
      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
      let result: Promise<unknown>;

      try {
        result = tool.handler(
          { timeout: 60000 },
          requestContext(controller.signal)
        );
        expect(queue.listenerCount('queueChanged')).toBe(1);
        expect(getEventListeners(controller.signal, 'abort')).toHaveLength(1);

        controller.abort(new Error('caller cancelled'));
        await expect(result).rejects.toMatchObject({
          name: 'AbortError',
          message: 'caller cancelled',
        });
        expect(queue.listenerCount('queueChanged')).toBe(0);
        expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0);
        expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
        expect(registeredTools.get('wait_for_task_completion').schema.description)
          .toContain('キャンセルエラー');
      } finally {
        clearTimeoutSpy.mockRestore();
        finishTask();
        await task.promise;
      }
    });
  });
});
