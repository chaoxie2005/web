import { createClient } from "@supabase/supabase-js";

import { supabaseUrl } from "@/lib/env";

export function supabaseAdmin() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "未配置 SUPABASE_SERVICE_ROLE_KEY，无法清理游客数据或通过验证码重置密码",
    );
  }
  return createClient(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
