"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";

import { logoutAction, type AuthState } from "@/app/actions/auth";

const initial: AuthState = {};

export function LogoutForm({
  userId,
  isGuest,
  menu = false,
  onConfirmationChange,
}: {
  userId: string;
  isGuest: boolean;
  menu?: boolean;
  onConfirmationChange?: (open: boolean) => void;
}) {
  const [state, action, pending] = useActionState(logoutAction, initial);
  const [confirming, setConfirming] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const id = useId();

  useEffect(() => {
    if (!pending) submitting.current = false;
  }, [pending, state]);

  function openConfirmation() {
    if (pending || submitting.current) return;
    dialog.current?.showModal();
    setConfirming(true);
    onConfirmationChange?.(true);
    cancel.current?.focus();
  }

  function resetConfirmation() {
    setConfirming(false);
    onConfirmationChange?.(false);
    trigger.current?.focus();
  }

  function closeConfirmation() {
    if (pending || submitting.current) return;
    dialog.current?.close();
    resetConfirmation();
  }

  const buttonClass = menu
    ? "block min-h-11 w-full cursor-pointer rounded-xl px-3 py-2 text-left text-xs text-flame transition hover:bg-flame/10 disabled:cursor-wait disabled:opacity-50"
    : "btn btn-ghost btn-sm min-h-11 text-flame";

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role={menu ? "menuitem" : undefined}
        aria-haspopup="dialog"
        onClick={openConfirmation}
        disabled={pending}
        className={buttonClass}
      >
        {isGuest ? "退出并清空数据" : "退出登录"}
      </button>
      <dialog
        ref={dialog}
        className="logout-dialog rounded-3xl border border-line bg-court-900 text-chalk shadow-2xl"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onCancel={(event) => {
          event.preventDefault();
          closeConfirmation();
        }}
        onClose={resetConfirmation}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeConfirmation();
        }}
      >
        <form
          action={action}
          aria-busy={pending}
          className="space-y-5 p-5 sm:p-6"
          onSubmit={(event) => {
            // Guard the interval before React commits the pending state, too.
            if (!confirming || pending || submitting.current) {
              event.preventDefault();
              return;
            }
            submitting.current = true;
          }}
        >
          <input type="hidden" name="expectedUserId" value={userId} />
          {isGuest && confirming ? (
            <input type="hidden" name="confirmGuestDeletion" value="yes" />
          ) : null}
          <h2 id={`${id}-title`} className="text-lg font-bold">
            {isGuest ? "退出并清空游客数据？" : "确定退出登录？"}
          </h2>
          <p
            id={`${id}-description`}
            className={`text-sm leading-relaxed ${isGuest ? "text-flame" : "text-fog"}`}
          >
            {isGuest
              ? "退出将永久删除本次游客账号、记分牌、日历记录及论坛内容；已有报名也会退出并释放名额，无法恢复。下次进入将是新游客。"
              : "确定退出当前账号吗？退出不会删除账号和比赛记录。"}
          </p>
          {state.error && !pending ? (
            <p
              role="alert"
              className="rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-sm leading-relaxed text-flame"
            >
              {state.error}
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
            <button
              ref={cancel}
              type="button"
              disabled={pending}
              onClick={closeConfirmation}
              className="btn btn-ghost min-h-11"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!confirming || pending}
              className={`btn min-h-11 ${isGuest ? "btn-danger" : "btn-primary"}`}
            >
              {pending
                ? isGuest ? "清空并退出中…" : "退出中…"
                : isGuest ? "清空并退出" : "确认退出"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
