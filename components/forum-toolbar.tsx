"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ThreadEditorDialog } from "@/components/thread-editor-dialog";
import { IconPlus } from "@/components/icons";

export function ForumToolbar({
  isAuthed,
  isGuest,
  initialKeyword,
}: {
  isAuthed: boolean;
  isGuest: boolean;
  initialKeyword: string;
}) {
  const router = useRouter();
  const [keyword, setKeyword] = useState(initialKeyword);
  const [dialogOpen, setDialogOpen] = useState(false);

  const search = (value: string) => {
    const clean = value.trim();
    router.push(clean ? `/forum?q=${encodeURIComponent(clean)}` : "/forum");
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form
        className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none"
        onSubmit={(event) => {
          event.preventDefault();
          search(keyword);
        }}
      >
        <input
          className="field max-w-56 flex-1 sm:max-w-none"
          value={keyword}
          placeholder="搜标题或内容"
          onChange={(event) => setKeyword(event.target.value)}
          aria-label="搜索帖子"
        />
        <button type="submit" className="btn btn-ghost btn-sm shrink-0">
          搜索
        </button>
      </form>
      {isAuthed && (
        <div className="ml-auto flex items-center gap-2">
          <Link href="/me/posts" className="btn btn-ghost btn-sm">
            我的帖子
          </Link>
          <button
            type="button"
            onClick={() => setDialogOpen(true)}
            className="btn btn-primary btn-sm"
          >
            <IconPlus className="h-4 w-4" />
            发帖 / 约球
          </button>
        </div>
      )}
      <ThreadEditorDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        isGuest={isGuest}
      />
    </div>
  );
}
