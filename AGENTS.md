# AGENTS.md — 防災ナビ Bot Software Factory Rules

このリポジトリは **GitHub + Vercel + pstack** で運用する「ソフトウェアファクトリー」型 AI チャットボット（防災ナビ Bot）です。
人間・AIエージェントは変更を行う際、以下のループと構造的制約に従ってください。

## Software Factory Loop

```text
Issue (feature_factory / kb_update)
  -> Branch (feat/*, fix/*, kb/*)
  -> Implement (pstack principles)
  -> Deterministic Gate: npm run factory:check
  -> Runtime Verification: .agents/skills/verify-bousai-bot/scripts/verify.sh
  -> PR (PULL_REQUEST_TEMPLATE checklist)
  -> GitHub Actions CI + Vercel Preview Deploy
  -> Merge -> Vercel Production Auto-Deploy
```

## Hard Structural Constraints (pstack Principles)

1. **`principle-type-system-discipline`**:
   - TypeScript `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true` を維持する。
   - 外部入力や LLM プロバイダー種別は discriminated union と Zod スキーマで表現し、不正状態を型・バリデーションで排除する。
2. **`principle-boundary-discipline`**:
   - HTTP リクエスト (`POST /api/chat`) と公開ナレッジデータ (`src/data/bousai-kb.ts`) は境界で Zod 検証する。
   - 検索ロジック (`src/lib/retriever.ts`) やプロバイダー解決 (`src/lib/llm-provider.ts`) は純粋関数として保つ。
3. **`principle-encode-lessons-in-structure`**:
   - 「公式ドメイン（`www.kantei.go.jp`, `www.jma.go.jp`, `www.bousai.go.jp`）以外の URL を入れない」「必須フィールド漏れ」は文章ルールではなく `scripts/validate-kb.ts` で強制する。
   - ストリーミング応答で API エラー時に空バブルを出さない制約は `src/lib/chat-service.ts` のフォールバックとテストで強制する。
4. **`principle-test-behavior-not-implementation`**:
   - 内部実装の詳細ではなく、日本語クエリの検索結果、HTTP ステータス、NDJSON ストリーム内容、フォールバック挙動をテストする。
5. **`principle-prove-it-works`**:
   - 完了宣言前に `npm run factory:check` と `.agents/skills/verify-bousai-bot/scripts/verify.sh` を実行し、実成果物（`.verify-evidence/latest.json`）で動作を証明する。

## Using pstack Skills

- ベンダー済み pstack 本体: `.agents/plugins/pstack/`（MIT License, `VENDOR_UPSTREAM.md` 参照）
- Antigravity アダプター: `.agents/plugins/pstack/docs/harness/antigravity.md`
- Claude Code アダプター: `.agents/plugins/pstack/docs/harness/claude-code.md`
- プロジェクト固有検証スキル: `.agents/skills/verify-bousai-bot/SKILL.md`

よく使うスキル例:
- `/pstack:poteto-mode`（または `.agents/plugins/pstack/skills/poteto-mode/SKILL.md` を参照）
- `/verify-bousai-bot`（または `.agents/skills/verify-bousai-bot/scripts/verify.sh` を実行）
- `/pstack:interrogate` / `/pstack:tdd` / `/pstack:correct`

## Commands

| コマンド | 役割 |
| --- | --- |
| `npm run validate:kb` | 公開情報ナレッジの Zod 検証（公式ドメイン・重複・日付形式） |
| `npm run security:check` | 静的セキュリティ監査（危険シンク・秘密情報・必須ヘッダー・`.env`混入） |
| `npm run security:audit` | 依存パッケージ脆弱性チェック（`npm audit --audit-level=high`） |
| `npm run typecheck` | strict TypeScript 型チェック |
| `npm run lint` | ESLint チェック |
| `npm run test` | Vitest 振る舞いテスト |
| `npm run build` | Next.js 本番ビルド |
| `npm run smoke` | 本番サーバーを起動し実 HTTP 疎通・セキュリティヘッダー/境界を検証して自動停止 |
| `npm run factory:check` | 上記ゲート（validate:kb / security:check / typecheck / lint / test / build）を一括実行 |
