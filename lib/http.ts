import { NextResponse } from "next/server";

import { AppError } from "@/lib/errors";

export const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

const STATUS: Record<AppError["code"], number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  PAYLOAD_TOO_LARGE: 413,
  FINISHED: 409,
  CONFIRM_REQUIRED: 409,
  ARCHIVED: 409,
  CONFLICT: 409,
  BAD_REQUEST: 400,
};

export function fail(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: error.message },
      { status: STATUS[error.code], headers: NO_STORE },
    );
  }
  console.error("[api]", error);
  return NextResponse.json(
    { error: "服务器开小差了，请稍后重试" },
    { status: 500, headers: NO_STORE },
  );
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new AppError("BAD_REQUEST", "请求内容必须是有效的 JSON 对象");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError("BAD_REQUEST", "请求内容必须是 JSON 对象");
  }
  return body as Record<string, unknown>;
}
