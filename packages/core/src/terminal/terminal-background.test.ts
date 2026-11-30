import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  logger: {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
  termBg: {
    clearBackground: vi.fn(),
    isITerm2: vi.fn(),
    setBackground: vi.fn(),
  },
}));

vi.mock('@coeiro-operator/common', async importOriginal => {
  const actual = await importOriginal<typeof import('@coeiro-operator/common')>();
  return { ...actual, logger: mocks.logger };
});

vi.mock('@coeiro-operator/term-bg', () => ({
  TerminalBackground: class {
    constructor() {
      return mocks.termBg as any;
    }
  },
}));

import { TerminalBackground } from './terminal-background.js';

describe('TerminalBackground logging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.termBg.isITerm2.mockReturnValue(true);
    mocks.termBg.setBackground.mockResolvedValue(undefined);
  });

  test('通常の背景切り替えをINFO/DEBUGで記録し、ERRORにしない', async () => {
    const configManager = {
      getTerminalBackgroundConfig: vi.fn().mockResolvedValue({
        enabled: true,
        imagePaths: { tsukuyomi: '/images/tsukuyomi.png' },
      }),
    };
    const terminalBackground = new TerminalBackground(configManager as any, 'session-123');

    expect(await terminalBackground.isEnabled()).toBe(true);
    expect(await terminalBackground.switchCharacter('tsukuyomi')).toBe(true);

    expect(mocks.logger.error).not.toHaveBeenCalled();
    expect(mocks.logger.debug).toHaveBeenCalledWith(
      '🔍 Terminal background check:',
      expect.objectContaining({ configEnabled: true, isITerm2: true })
    );
    expect(mocks.logger.info).toHaveBeenCalledWith(
      '🎨 背景画像切り替え処理を開始:',
      expect.objectContaining({ characterId: 'tsukuyomi' })
    );
    expect(mocks.logger.debug).toHaveBeenCalledWith('🖼️ 背景画像を設定中: /images/tsukuyomi.png');
    expect(mocks.logger.debug).toHaveBeenCalledWith(
      '🔄 背景画像設定を試行中:',
      expect.objectContaining({ imagePath: '/images/tsukuyomi.png' })
    );
    expect(mocks.logger.info).toHaveBeenCalledWith(
      '✅ 背景画像の設定に成功: /images/tsukuyomi.png (Session: session-123)'
    );
    expect(mocks.termBg.setBackground).toHaveBeenCalledWith(
      expect.objectContaining({ imagePath: '/images/tsukuyomi.png', sessionId: 'session-123' })
    );
  });

  test('背景画像の設定失敗はERRORに記録する', async () => {
    const configManager = {
      getTerminalBackgroundConfig: vi.fn().mockResolvedValue({
        enabled: true,
        imagePaths: { tsukuyomi: '/images/tsukuyomi.png' },
      }),
    };
    const error = new Error('terminal unavailable');
    mocks.termBg.setBackground.mockRejectedValue(error);
    const terminalBackground = new TerminalBackground(configManager as any, 'session-123');

    expect(await terminalBackground.switchCharacter('tsukuyomi')).toBe(false);

    expect(mocks.logger.error).toHaveBeenCalledWith(
      '❌ 背景画像の設定に失敗: Error: terminal unavailable'
    );
    expect(mocks.logger.error).toHaveBeenCalledWith(
      '背景画像の設定に失敗しました: Error: terminal unavailable'
    );
    expect(mocks.logger.info).not.toHaveBeenCalledWith(
      expect.stringContaining('✅ 背景画像の設定に成功:')
    );
  });

  test('背景画像のクリア失敗もERRORを記録し、失敗結果を返す', async () => {
    const configManager = {
      getTerminalBackgroundConfig: vi.fn().mockResolvedValue({
        enabled: true,
        imagePaths: { tsukuyomi: null },
      }),
    };
    mocks.termBg.clearBackground.mockRejectedValue(new Error('terminal unavailable'));
    const terminalBackground = new TerminalBackground(configManager as any, 'session-123');

    expect(await terminalBackground.switchCharacter('tsukuyomi')).toBe(false);

    expect(mocks.logger.error).toHaveBeenCalledWith(
      '背景のクリアに失敗しました: Error: terminal unavailable'
    );
    expect(mocks.logger.info).not.toHaveBeenCalledWith(
      expect.stringContaining('背景画像をクリアしました')
    );
    expect(mocks.logger.info).not.toHaveBeenCalledWith(
      expect.stringContaining('✅ 背景画像の設定に成功:')
    );
  });
});
