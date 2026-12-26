## Summary

- 変更の目的とユーザーに見える変化を簡潔に記載してください。

## Verification Evidence (`principle-prove-it-works`)

- [ ] `npm run factory:check` (`validate:kb` / `typecheck` / `lint` / `test` / `build`) passed
- [ ] `.agents/skills/verify-bousai-bot/scripts/verify.sh` passed (`.verify-evidence/latest.json`)
- [ ] Vercel Preview Deployment で主要導線を確認

## pstack Structural Checklist

- [ ] **Boundary discipline**: 外部入力・KB変更は Zod スキーマで検証されている
- [ ] **Type discipline**: 不要な `any` や不安全なキャストを追加していない
- [ ] **Behavior tests**: 内部実装ではなく入出力・ユーザー観察可能な振る舞いをテストした
- [ ] **Official sources only**: 追加・編集した URL は許可済み公式ドメイン（`.go.jp`）かつ一次情報確認済み
- [ ] **Free LLM resilience**: API キー未設定時・レート制限時にも空応答にならない
