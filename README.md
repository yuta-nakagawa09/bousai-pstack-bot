# 防災ナビ Bot (`bousai-pstack-bot`)

**GitHub + Vercel + pstack + 無料LLM** を組み合わせて構築した、ソフトウェアファクトリー型の公的オープン情報チャットボットです。

首相官邸・気象庁・防災庁の公開一次情報（`.go.jp`）のみを根拠に、**出典リンク・確認日付き**で防災に関する質問へ回答します。API キーが未設定でも、また無料 LLM のレート制限（429）発生時でも、「公開ナレッジ直接検索モード」へ自動フォールバックするため空応答になりません。

---

## ソフトウェアファクトリー構成

```mermaid
flowchart LR
  I["GitHub Issue\n(feature_factory / kb_update)"] --> B["Branch\nfeat/* · kb/*"]
  B --> A["AI Agent / Developer\n+ pstack (.agents/plugins/pstack)"]
  A --> G["Local Gate\nnpm run factory:check\nverify-bousai-bot"]
  G --> PR["Pull Request\n(PULL_REQUEST_TEMPLATE)"]
  PR --> CI["GitHub Actions CI\nvalidate · typecheck · lint\ntest · build · smoke"]
  PR --> VP["Vercel Preview Deploy"]
  CI --> M["Merge to main"]
  VP --> M
  M --> PROD["Vercel Production\n(Tokyo: hnd1)"]
```

### 主な仕組み

- **pstack 導入済み**: `.agents/plugins/pstack/` に `backnotprop/pstack`（MIT License）を同梱し、`AGENTS.md` / `CLAUDE.md` に開発ループと構造的制約を定義
- **検証スキル同梱**: `.agents/skills/verify-bousai-bot/`（`SKILL.md` + `scripts/verify.sh` + `features/` 機能マップ）
- **決定論的ゲート**: `scripts/validate-kb.ts` により、許可された公式ドメイン（`www.kantei.go.jp`, `www.jma.go.jp`, `www.bousai.go.jp`）以外の URL や重複・必須項目漏れを自動ブロック
- **アプリ防御**: HTTP セキュリティヘッダー（CSP / `X-Frame-Options` / `nosniff` / `Referrer-Policy` / `Permissions-Policy`）、同一オリジン検証、レート制限（15 req/分）、ボディ上限（16KB）、範囲外クエリの LLM バイパス
- **GitHub Actions CI/CD & セキュリティ**: `.github/workflows/ci.yml` で PR / push / 週次スケジュール時に `factory-gate`（`factory:check` + `smoke`）と `security-gate`（`npm audit` + `security:check` + Dependency Review）を実行し、`.github/workflows/codeql.yml`（CodeQL SAST）と `.github/dependabot.yml` で継続監視

---

## 対応する無料LLM

Vercel の Environment Variables に**いずれか1つ**を設定するだけで有効になります（自動検出優先度順: `gemini` → `groq` → `openrouter` → `local-rag`）。

| 優先度 | プロバイダー | 環境変数 | 既定モデル |
| --- | --- | --- | --- |
| 1（推奨） | **Google Gemini API 無料枠**（クレカ不要） | `GOOGLE_GENERATIVE_AI_API_KEY` | `gemini-3.8-flash`（`GEMINI_MODEL` で変更可） |
| 2 | **Groq 無料枠** | `GROQ_API_KEY` | `llama-3.3-70b-versatile`（`GROQ_MODEL` で変更可） |
| 3 | **OpenRouter 無料モデル** | `OPENROUTER_API_KEY` | `openrouter/free`（`OPENROUTER_MODEL` で変更可） |
| 4 | **APIキー不要フォールバック** | なし | `deterministic-rag-v1` |

明示的に切り替えたい場合は `LLM_PROVIDER=gemini | groq | openrouter | local-rag` を設定できます。

> **ヒント**: Gemini API キーは [Google AI Studio](https://aistudio.google.com/apikey) で無料発行できます。なお無料枠はリクエスト数上限や入力データの改善利用ポリシーがあるため、個人情報や機密情報は送信しないでください。

---

## 収録している公的オープン情報（13件・確認日 `2026-12-26`）

- **首相官邸**: [災害への備え 事前にできること｜防災の手引き](https://www.kantei.go.jp/jp/headline/bousai/sonae.html)（備蓄・家具固定・非常用持ち出しバッグ・災害用伝言ダイヤル171・ハザードマップ）
- **首相官邸**: [地震への備えと身の守り方｜防災の手引き](https://www.kantei.go.jp/jp/headline/bousai/jishin.html)（場所別行動・一斉帰宅抑制・緊急地震速報・南海トラフ地震臨時情報・北海道・三陸沖後発地震注意情報）
- **気象庁**: [防災気象情報と警戒レベルとの対応について](https://www.jma.go.jp/jma/kishou/know/bosai/alertlevel.html)
- **気象庁**: [津波警報・注意報、津波情報、津波予報について](https://www.jma.go.jp/jma/kishou/know/jishin/joho/tsunamiinfo.html)
- **防災庁**: [令和8年版 防災白書（特集 第3章 第2節 2－1）](https://www.bousai.go.jp/kaigirep/hakusho/r08/honbun/t1_3s_02_01.html)

---

## 2分で Vercel にデプロイする手順

1. Vercel にログインし、**Add New → Project** からこの GitHub リポジトリを Import
2. （任意）**Environment Variables** に `GOOGLE_GENERATIVE_AI_API_KEY` を設定
3. **Deploy** をクリック（以降、`main` へのマージで自動本番デプロイ、PR 作成で自動 Preview 環境が発行されます）

---

## ローカル実行・ソフトウェアファクトリー検証

```bash
npm install
cp .env.example .env.local # 任意: 無料LLMキーを設定

# 開発サーバー
npm run dev

# ファクトリー全チェック（KB検証・型チェック・Lint・Vitest・ビルド）
npm run factory:check

# プロジェクト固有検証スキル（実サーバー起動・HTTP検証・自動停止・証跡保存）
chmod +x .agents/skills/verify-bousai-bot/scripts/verify.sh
.agents/skills/verify-bousai-bot/scripts/verify.sh
```

証跡ファイルは `.verify-evidence/latest.json` に保存されます。

---

## ライセンス

- アプリケーション本体: MIT
- 同梱 `.agents/plugins/pstack/`: MIT（`backnotprop/pstack` / `cursor/plugins/pstack`, 詳細は `.agents/plugins/pstack/VENDOR_UPSTREAM.md`）
