"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";

import {
  updateNameAction,
  type AuthState,
} from "@/app/actions/auth";
import { FormMessage } from "@/components/form-message";

const initial: AuthState = {};

export function EditNameForm({ current }: { current: string }) {
  const [state, action, pending] = useActionState(updateNameAction, initial);
  const [name, setName] = useState(current);
  const router = useRouter();

  useEffect(() => {
    setName(current);
  }, [current]);

  useEffect(() => {
    if (state.notice) router.refresh();
  }, [state, router]);

  return (
    <form action={action} className="mt-4 space-y-3">
      <div>
        <label className="label" htmlFor="display-name">
          昵称
        </label>
        <div className="flex gap-2">
          <input
            id="display-name"
            name="name"
            required
            maxLength={20}
            className="field flex-1"
            placeholder="1–20 个字"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button
            type="submit"
            disabled={pending}
            className="btn btn-primary btn-sm shrink-0"
          >
            {pending ? "保存中…" : "保存"}
          </button>
        </div>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
