---
"@coeiro-operator/core": major
---

旧ターミナル背景設定形式のサポートを終了

破壊的変更:
- `backgroundImages` 設定を削除
- `operatorImage` 設定を削除
- `imagePaths` 形式のみをサポート

移行方法:
- `backgroundImages` → `imagePaths` に変更
- `operatorImage.display: "none"` → `enabled: false` に変更
- `operatorImage.opacity` → `display.opacity` に変更
