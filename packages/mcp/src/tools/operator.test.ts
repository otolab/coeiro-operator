/**
 * Operator Tools Unit Tests
 * tools/operator.tsのユニットテスト
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { McpServer } from '@modelcontextprotocol/server';
import { logger } from '@coeiro-operator/common';
import type { OperatorManager, CharacterInfoService, TerminalBackground, Character } from '@coeiro-operator/core';
import type { SayCoeiroink } from '@coeiro-operator/audio';
import {
  registerOperatorAssignTool,
  registerOperatorReleaseTool,
  registerOperatorStatusTool,
  registerOperatorAvailableTool,
  registerOperatorStylesTool,
} from './operator.js';

describe('Operator Tools', () => {
  let mockServer: McpServer;
  let mockSayCoeiroink: SayCoeiroink;
  let mockOperatorManager: OperatorManager;
  let mockCharacterInfoService: CharacterInfoService;
  let mockTerminalBackground: TerminalBackground;
  let registeredTools: Map<string, any>;
  const availableCharacters = ['tsukuyomi', 'mana', 'zundamon'];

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
      synthesize: vi.fn().mockReturnValue({ taskId: 1, queueLength: 1 }),
    } as any;

    // OperatorManagerのモック
    mockOperatorManager = {
      assignSpecificOperator: vi.fn(),
      assignRandomOperator: vi.fn(),
      releaseOperator: vi.fn(),
      showCurrentOperator: vi.fn(),
      getAvailableOperators: vi.fn(),
    } as any;

    // CharacterInfoServiceのモック
    mockCharacterInfoService = {
      getCharacterInfo: vi.fn(),
    } as any;

    // TerminalBackgroundのモック
    mockTerminalBackground = {
      isEnabled: vi.fn(),
      switchCharacter: vi.fn(),
      clearBackground: vi.fn(),
    } as any;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('registerOperatorAssignTool', () => {
    test('ツールが正しく登録されること', () => {
      registerOperatorAssignTool(
        mockServer,
        mockSayCoeiroink,
        mockOperatorManager,
        mockCharacterInfoService,
        mockTerminalBackground,
        availableCharacters
      );

      expect(mockServer.registerTool).toHaveBeenCalledWith(
        'operator_assign',
        expect.any(Object),
        expect.any(Function)
      );
    });

    test('ツール説明に挨拶の自動キュー投入と非同期性が含まれること', () => {
      registerOperatorAssignTool(
        mockServer,
        mockSayCoeiroink,
        mockOperatorManager,
        mockCharacterInfoService,
        mockTerminalBackground,
        availableCharacters
      );

      expect(registeredTools.get('operator_assign').schema.description).toContain(
        '挨拶が設定されている場合、割り当て後に音声キューへ追加'
      );
      expect(registeredTools.get('operator_assign').schema.description).toContain(
        '再生完了は待ちません'
      );
    });

    test('オペレータ割り当てが成功すること', async () => {
      registerOperatorAssignTool(
        mockServer,
        mockSayCoeiroink,
        mockOperatorManager,
        mockCharacterInfoService,
        mockTerminalBackground,
        availableCharacters
      );

      const mockAssignResult = {
        characterId: 'tsukuyomi',
        characterName: 'つくよみちゃん',
        currentStyle: {
          styleId: 'normal',
          styleName: 'ノーマル',
          personality: '素直で優しい',
          speakingStyle: '丁寧語',
        },
        speakerConfig: {
          speakerId: 'speaker-123',
          styleId: 0,
        },
      };

      const mockCharacter: Character = {
        characterId: 'tsukuyomi',
        speakerId: 'speaker-123',
        speakerName: 'つくよみちゃん',
        defaultStyleId: 0,
        greeting: 'こんにちは',
        farewell: 'さようなら',
        personality: '素直で優しい',
        speakingStyle: '丁寧語',
        styles: {
          0: {
            styleName: 'ノーマル',
            personality: '素直で優しい',
            speakingStyle: '丁寧語',
            disabled: false,
          },
        },
      };

      vi.mocked(mockOperatorManager.assignSpecificOperator).mockResolvedValue(mockAssignResult);
      vi.mocked(mockCharacterInfoService.getCharacterInfo).mockResolvedValue(mockCharacter);
      vi.mocked(mockTerminalBackground.isEnabled).mockResolvedValue(false);

      const tool = registeredTools.get('operator_assign');
      const result = await tool.handler({ characterId: 'tsukuyomi' });

      expect(result.content[0].text).toContain('つくよみちゃん');
      expect(result.content[0].text).toContain('ノーマル');
    });

    test('オペレータ割り当てでエラーが発生すること', async () => {
      registerOperatorAssignTool(
        mockServer,
        mockSayCoeiroink,
        mockOperatorManager,
        mockCharacterInfoService,
        mockTerminalBackground,
        availableCharacters
      );

      vi.mocked(mockOperatorManager.assignSpecificOperator).mockRejectedValue(
        new Error('オペレータが見つかりません')
      );

      const tool = registeredTools.get('operator_assign');
      await expect(tool.handler({ characterId: 'invalid' })).rejects.toThrow(
        'オペレータ割り当てエラー'
      );
    });

    test('背景画像が切り替わること', async () => {
      registerOperatorAssignTool(
        mockServer,
        mockSayCoeiroink,
        mockOperatorManager,
        mockCharacterInfoService,
        mockTerminalBackground,
        availableCharacters
      );

      const mockAssignResult = {
        characterId: 'tsukuyomi',
        characterName: 'つくよみちゃん',
        currentStyle: {
          styleId: '0',
          styleName: 'ノーマル',
          personality: '素直',
          speakingStyle: '丁寧語',
        },
        speakerConfig: {
          speakerId: 'speaker-123',
          styleId: 0,
        },
      };

      const mockCharacter: Character = {
        characterId: 'tsukuyomi',
        speakerId: 'speaker-123',
        speakerName: 'つくよみちゃん',
        defaultStyleId: 0,
        greeting: 'こんにちは',
        farewell: 'さようなら',
        personality: '素直',
        speakingStyle: '丁寧語',
        styles: {},
      };

      vi.mocked(mockOperatorManager.assignSpecificOperator).mockResolvedValue(mockAssignResult);
      vi.mocked(mockCharacterInfoService.getCharacterInfo).mockResolvedValue(mockCharacter);
      vi.mocked(mockTerminalBackground.isEnabled).mockResolvedValue(true);
      vi.mocked(mockTerminalBackground.switchCharacter).mockResolvedValue(true);
      const errorLog = vi.spyOn(logger, 'error').mockImplementation(() => {});
      const debugLog = vi.spyOn(logger, 'debug').mockImplementation(() => {});
      const infoLog = vi.spyOn(logger, 'info').mockImplementation(() => {});

      const tool = registeredTools.get('operator_assign');
      await tool.handler({ characterId: 'tsukuyomi' });

      expect(mockTerminalBackground.switchCharacter).toHaveBeenCalledWith('tsukuyomi');
      expect(errorLog).not.toHaveBeenCalled();
      expect(debugLog).toHaveBeenCalledWith('🔧 TerminalBackground instance exists');
      expect(debugLog).toHaveBeenCalledWith('📊 Terminal background enabled check:', {
        isEnabled: true,
      });
      expect(debugLog).toHaveBeenCalledWith('🔄 Switching background for character:', 'tsukuyomi');
      expect(infoLog).toHaveBeenCalledWith('✅ 背景画像切り替え完了', { characterId: 'tsukuyomi' });

      infoLog.mockClear();
      vi.mocked(mockTerminalBackground.switchCharacter).mockResolvedValue(false);

      const resultAfterBackgroundFailure = await tool.handler({ characterId: 'tsukuyomi' });

      expect(resultAfterBackgroundFailure.content[0].text).toContain('つくよみちゃん');
      expect(infoLog).not.toHaveBeenCalledWith('✅ 背景画像切り替え完了', {
        characterId: 'tsukuyomi',
      });
    });
  });

  describe('registerOperatorReleaseTool', () => {
    test('ツールが正しく登録されること', () => {
      registerOperatorReleaseTool(mockServer, mockOperatorManager, mockTerminalBackground);

      expect(mockServer.registerTool).toHaveBeenCalledWith(
        'operator_release',
        expect.any(Object),
        expect.any(Function)
      );
    });

    test('ツール説明で解放と別れの自動発話を区別すること', () => {
      registerOperatorReleaseTool(mockServer, mockOperatorManager, mockTerminalBackground);

      expect(registeredTools.get('operator_release').schema.description).toContain(
        '別れの言葉は自動では発話されません'
      );
    });

    test('オペレータ解放が成功すること', async () => {
      registerOperatorReleaseTool(mockServer, mockOperatorManager, mockTerminalBackground);

      vi.mocked(mockOperatorManager.releaseOperator).mockResolvedValue({
        wasAssigned: true,
        characterId: 'tsukuyomi',
        characterName: 'つくよみちゃん',
      });
      vi.mocked(mockTerminalBackground.isEnabled).mockResolvedValue(false);

      const tool = registeredTools.get('operator_release');
      const result = await tool.handler({});

      expect(result.content[0].text).toContain('オペレータを解放しました');
      expect(result.content[0].text).toContain('つくよみちゃん');
    });

    test('未割り当て時のメッセージが返ること', async () => {
      registerOperatorReleaseTool(mockServer, mockOperatorManager, mockTerminalBackground);

      vi.mocked(mockOperatorManager.releaseOperator).mockResolvedValue({
        wasAssigned: false,
      });
      vi.mocked(mockTerminalBackground.isEnabled).mockResolvedValue(false);

      const tool = registeredTools.get('operator_release');
      const result = await tool.handler({});

      expect(result.content[0].text).toContain('オペレータは割り当てられていません');
    });

    test('背景画像がクリアされること', async () => {
      registerOperatorReleaseTool(mockServer, mockOperatorManager, mockTerminalBackground);

      vi.mocked(mockOperatorManager.releaseOperator).mockResolvedValue({
        wasAssigned: true,
        characterId: 'tsukuyomi',
        characterName: 'つくよみちゃん',
      });
      vi.mocked(mockTerminalBackground.isEnabled).mockResolvedValue(true);
      vi.mocked(mockTerminalBackground.clearBackground).mockResolvedValue(true);
      const infoLog = vi.spyOn(logger, 'info').mockImplementation(() => {});

      const tool = registeredTools.get('operator_release');
      await tool.handler({});

      expect(mockTerminalBackground.clearBackground).toHaveBeenCalled();
      expect(infoLog).toHaveBeenCalledWith('背景画像クリア完了');
    });

    test('背景画像のクリアに失敗した場合は成功ログを出さないこと', async () => {
      registerOperatorReleaseTool(mockServer, mockOperatorManager, mockTerminalBackground);

      vi.mocked(mockOperatorManager.releaseOperator).mockResolvedValue({
        wasAssigned: true,
        characterId: 'tsukuyomi',
        characterName: 'つくよみちゃん',
      });
      vi.mocked(mockTerminalBackground.isEnabled).mockResolvedValue(true);
      vi.mocked(mockTerminalBackground.clearBackground).mockResolvedValue(false);
      const infoLog = vi.spyOn(logger, 'info').mockImplementation(() => {});

      const tool = registeredTools.get('operator_release');
      const result = await tool.handler({});

      expect(result.content[0].text).toContain('オペレータを解放しました');
      expect(mockTerminalBackground.clearBackground).toHaveBeenCalled();
      expect(infoLog).not.toHaveBeenCalledWith('背景画像クリア完了');
    });
  });

  describe('registerOperatorStatusTool', () => {
    test('ツールが正しく登録されること', () => {
      registerOperatorStatusTool(mockServer, mockOperatorManager, mockCharacterInfoService);

      expect(mockServer.registerTool).toHaveBeenCalledWith(
        'operator_status',
        expect.any(Object),
        expect.any(Function)
      );
    });

    test('ステータスが取得できること', async () => {
      registerOperatorStatusTool(mockServer, mockOperatorManager, mockCharacterInfoService);

      vi.mocked(mockOperatorManager.showCurrentOperator).mockResolvedValue({
        characterId: 'tsukuyomi',
        characterName: 'つくよみちゃん',
        currentStyle: {
          styleId: '0',
          styleName: 'れいせい',
          personality: '冷静で丁寧',
          speakingStyle: '敬語',
        },
        message: '現在のオペレータ: つくよみちゃん',
      });

      vi.mocked(mockCharacterInfoService.getCharacterInfo).mockResolvedValue({
        characterId: 'tsukuyomi',
        speakerId: '0',
        speakerName: 'つくよみちゃん',
        personality: '冷静で丁寧',
        speakingStyle: '敬語',
        defaultStyleId: 0,
        greeting: 'こんにちは',
        farewell: 'さようなら',
        styles: {
          0: { styleName: 'れいせい', morasPerSecond: 8.61, personality: '冷静で丁寧', speakingStyle: '敬語' },
        },
      });

      const tool = registeredTools.get('operator_status');
      const result = await tool.handler({});

      expect(result.content[0].text).toContain('つくよみちゃん');
    });
  });

  describe('registerOperatorAvailableTool', () => {
    test('ツールが正しく登録されること', () => {
      registerOperatorAvailableTool(mockServer, mockOperatorManager);

      expect(mockServer.registerTool).toHaveBeenCalledWith(
        'operator_available',
        expect.any(Object),
        expect.any(Function)
      );
    });

    test('利用可能なオペレータ一覧が取得できること', async () => {
      registerOperatorAvailableTool(mockServer, mockOperatorManager);

      vi.mocked(mockOperatorManager.getAvailableOperators).mockResolvedValue({
        available: ['tsukuyomi', 'alma'],
        busy: ['mana'],
      });

      const tool = registeredTools.get('operator_available');
      const result = await tool.handler({});

      expect(result.content[0].text).toContain('tsukuyomi');
      expect(result.content[0].text).toContain('alma');
      expect(result.content[0].text).toContain('mana');
    });

    test('利用可能なオペレータがいない場合のメッセージが返ること', async () => {
      registerOperatorAvailableTool(mockServer, mockOperatorManager);

      vi.mocked(mockOperatorManager.getAvailableOperators).mockResolvedValue({
        available: [],
        busy: [],
      });

      const tool = registeredTools.get('operator_available');
      const result = await tool.handler({});

      expect(result.content[0].text).toContain('利用可能なオペレータがありません');
    });
  });

  describe('registerOperatorStylesTool', () => {
    test('ツールが正しく登録されること', () => {
      registerOperatorStylesTool(mockServer, mockOperatorManager, mockCharacterInfoService);

      expect(mockServer.registerTool).toHaveBeenCalledWith(
        'operator_styles',
        expect.any(Object),
        expect.any(Function)
      );
    });

    test('現在のオペレータのスタイル一覧が取得できること', async () => {
      registerOperatorStylesTool(mockServer, mockOperatorManager, mockCharacterInfoService);

      const mockCharacter: Character = {
        characterId: 'tsukuyomi',
        speakerId: 'speaker-123',
        speakerName: 'つくよみちゃん',
        defaultStyleId: 0,
        greeting: 'こんにちは',
        farewell: 'さようなら',
        personality: '素直',
        speakingStyle: '丁寧語',
        styles: {
          0: {
            styleName: 'ノーマル',
            personality: '素直で優しい',
            speakingStyle: '丁寧語',
            disabled: false,
          },
          1: {
            styleName: 'ハッピー',
            personality: '明るく元気',
            speakingStyle: '関西弁',
            disabled: false,
          },
        },
      };

      vi.mocked(mockOperatorManager.showCurrentOperator).mockResolvedValue({
        characterId: 'tsukuyomi',
        characterName: 'つくよみちゃん',
        message: '現在のオペレータ: つくよみちゃん',
      });
      vi.mocked(mockCharacterInfoService.getCharacterInfo).mockResolvedValue(mockCharacter);

      const tool = registeredTools.get('operator_styles');
      const result = await tool.handler({});

      expect(result.content[0].text).toContain('つくよみちゃん');
      expect(result.content[0].text).toContain('ノーマル');
      expect(result.content[0].text).toContain('ハッピー');
    });

    test('指定したキャラクターのスタイル一覧が取得できること', async () => {
      registerOperatorStylesTool(mockServer, mockOperatorManager, mockCharacterInfoService);

      const mockCharacter: Character = {
        characterId: 'alma',
        speakerId: 'speaker-456',
        speakerName: 'ALMA',
        defaultStyleId: 0,
        greeting: 'Hello',
        farewell: 'Goodbye',
        personality: 'クールで知的',
        speakingStyle: '敬語',
        styles: {
          0: {
            styleName: 'のーまる',
            personality: 'クールで知的',
            speakingStyle: '敬語',
            disabled: false,
          },
        },
      };

      vi.mocked(mockCharacterInfoService.getCharacterInfo).mockResolvedValue(mockCharacter);

      const tool = registeredTools.get('operator_styles');
      const result = await tool.handler({ characterId: 'alma' });

      expect(result.content[0].text).toContain('ALMA');
      expect(result.content[0].text).toContain('のーまる');
    });

    test('存在しないキャラクター指定時にエラーが発生すること', async () => {
      registerOperatorStylesTool(mockServer, mockOperatorManager, mockCharacterInfoService);

      vi.mocked(mockCharacterInfoService.getCharacterInfo).mockResolvedValue(null);

      const tool = registeredTools.get('operator_styles');
      await expect(tool.handler({ characterId: 'invalid' })).rejects.toThrow(
        'スタイル情報取得エラー'
      );
    });
  });
});
