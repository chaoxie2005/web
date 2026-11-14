import { NextResponse } from "next/server";

import { EmailCodeError, sendCode } from "@/lib/email-codes";
import { fail, NO_STORE, readJson } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = String(body.email ?? "")
      .trim()
      .toLowerCase();
    const purpose = body.purpose;

    if (purpose !== "register" && purpose !== "reset") {
      return NextResponse.json(
        { error: "无法识别验证码用途" },
        { status: 400, headers: NO_STORE },
      );
    }

    const result = await sendCode(email, purpose);
    return NextResponse.json(
      { ok: true, cooldown: result.cooldown },
      { headers: NO_STORE },
    );
  } catch (error) {
    if (error instanceof EmailCodeError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: NO_STORE },
      );
    }
    return fail(error);
  }
}
