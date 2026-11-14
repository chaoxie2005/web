import Link from "next/link";

import { IconArrowLeft } from "@/components/icons";
import { ResetPasswordForm } from "@/components/reset-password-form";

export const metadata = { title: "重置密码" };

export default function ForgotPasswordPage() {
  return (
    <div className="shell flex min-h-[calc(100dvh-4rem)] max-w-md flex-col justify-center py-10">
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 text-xs text-fog transition hover:text-chalk"
      >
        <IconArrowLeft className="h-3.5 w-3.5" />
        返回登录
      </Link>

      <h1 className="mt-4 text-2xl font-extrabold tracking-tight">
        重置密码
      </h1>
      <p className="mt-2 text-xs leading-relaxed text-fog">
        输入注册邮箱，获取验证码后设置新密码。
      </p>

      <div className="mt-6">
        <ResetPasswordForm />
      </div>
    </div>
  );
}
