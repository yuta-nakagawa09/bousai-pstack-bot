import { createChatStreamResponse } from "@/lib/chat-service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "JSON形式のリクエストボディを送信してください。" },
      { status: 400 },
    );
  }

  return createChatStreamResponse(body);
}
