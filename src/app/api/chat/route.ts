import { createChatStreamResponse } from "@/lib/chat-service";
import {
  MAX_CHAT_BODY_BYTES,
  createRateLimiter,
  extractClientIp,
  isAllowedOrigin,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const chatRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 15,
});

const textEncoder = new TextEncoder();

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return Response.json(
      { error: "不正なオリジンからのリクエストです。" },
      { status: 403 },
    );
  }

  const clientIp = extractClientIp(request.headers);
  const limitResult = chatRateLimiter.check(clientIp);
  if (!limitResult.allowed) {
    return Response.json(
      {
        error:
          "リクエスト回数が上限に達しました。しばらく待ってから再度お試しください。",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(limitResult.retryAfterSeconds),
        },
      },
    );
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_CHAT_BODY_BYTES) {
      return Response.json(
        { error: "リクエストサイズが大きすぎます（上限16KB）。" },
        { status: 413 },
      );
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return Response.json(
      { error: "リクエストボディの読み取りに失敗しました。" },
      { status: 400 },
    );
  }

  if (textEncoder.encode(rawText).byteLength > MAX_CHAT_BODY_BYTES) {
    return Response.json(
      { error: "リクエストサイズが大きすぎます（上限16KB）。" },
      { status: 413 },
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return Response.json(
      { error: "JSON形式のリクエストボディを送信してください。" },
      { status: 400 },
    );
  }

  return createChatStreamResponse(body);
}
