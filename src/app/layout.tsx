import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "防災ナビ Bot | 公的オープン情報 × Software Factory",
  description:
    "首相官邸・気象庁・防災庁の公開情報に基づき、出典付きで回答する防災チャットボット。GitHub + Vercel + pstack + 無料LLM対応。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
