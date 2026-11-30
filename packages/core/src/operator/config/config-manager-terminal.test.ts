/**
 * ターミナル背景設定のテスト
 */

import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { ConfigManager } from './config-manager.js';
import { writeFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { tmpdir } from 'os';

describe('ConfigManager - Terminal Background Config', () => {
  let configManager: ConfigManager;
  let tempDir: string;

  beforeEach(async () => {
    // 一時ディレクトリを作成（並列実行時の衝突を避けるためランダム要素を追加）
    tempDir = join(tmpdir(), `coeiro-test-${Date.now()}-${Math.random().toString(36).substring(7)}`);
    await mkdir(tempDir, { recursive: true });
    configManager = new ConfigManager(tempDir);
  });

  afterEach(async () => {
    try {
      const fs = await import('fs');
      await fs.promises.rm(tempDir, { recursive: true, force: true });
    } catch {
      // クリーンアップエラーは無視
    }
  });

  describe('新設定形式', () => {
    test('デフォルト設定を正しく返す', async () => {
      const config = await configManager.getTerminalBackgroundConfig();

      expect(config).toEqual({
        enabled: true,
        imagePaths: {},
        display: {
          opacity: 0.3,
          position: 'bottom-right',
          scale: 0.15,
        },
      });
    });

    test('imagePathsを正しく処理する', async () => {
      const testConfig = {
        terminal: {
          background: {
            enabled: true,
            imagePaths: {
              tsukuyomi: '/path/to/tsukuyomi.png',
              rilin: null,  // 明示的に無効
              angie: false,  // 明示的に無効（別の形式）
            },
          },
        },
      };

      await writeFile(
        join(tempDir, 'config.json'),
        JSON.stringify(testConfig),
        'utf8'
      );

      const config = await configManager.getTerminalBackgroundConfig();

      expect(config.imagePaths).toEqual({
        tsukuyomi: '/path/to/tsukuyomi.png',
        rilin: null,
        angie: false,
      });
    });

    test('display設定を正しく処理する', async () => {
      const testConfig = {
        terminal: {
          background: {
            enabled: true,
            display: {
              opacity: 0.5,
              position: 'top-right',
              scale: 0.2,
            },
          },
        },
      };

      await writeFile(
        join(tempDir, 'config.json'),
        JSON.stringify(testConfig),
        'utf8'
      );

      const config = await configManager.getTerminalBackgroundConfig();

      expect(config.display).toEqual({
        opacity: 0.5,
        position: 'top-right',
        scale: 0.2,
      });
    });
  });

  describe('エッジケース', () => {
    test('空の設定でもデフォルト値を返す', async () => {
      await writeFile(
        join(tempDir, 'config.json'),
        JSON.stringify({}),
        'utf8'
      );

      const config = await configManager.getTerminalBackgroundConfig();

      expect(config).toEqual({
        enabled: true,
        imagePaths: {},
        display: {
          opacity: 0.3,
          position: 'bottom-right',
          scale: 0.15,
        },
      });
    });

    test('部分的な設定でもデフォルト値とマージする', async () => {
      const testConfig = {
        terminal: {
          background: {
            enabled: false,
            // displayの一部のみ設定
            display: {
              opacity: 0.8,
            },
          },
        },
      };

      await writeFile(
        join(tempDir, 'config.json'),
        JSON.stringify(testConfig),
        'utf8'
      );

      const config = await configManager.getTerminalBackgroundConfig();

      expect(config).toEqual({
        enabled: false,
        imagePaths: {},
        display: {
          opacity: 0.8,
          position: 'bottom-right',  // デフォルト値
          scale: 0.15,                // デフォルト値
        },
      });
    });
  });
});
