"use client";

import { useEffect, useRef, useState } from "react";

import {
  FORUM_IMAGE_ACCEPT,
  FORUM_MAX_ATTACHMENTS,
  FORUM_MAX_IMAGE_MB,
} from "@/lib/forum-limits";
import type { ForumAttachment } from "@/lib/types";

export function ImageUploader({
  attachments,
  onChange,
  onBusyChange,
  max = FORUM_MAX_ATTACHMENTS,
  disabled = false,
}: {
  attachments: ForumAttachment[];
  onChange: (next: ForumAttachment[]) => void;
  onBusyChange?: (busy: boolean) => void;
  max?: number;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadedRef = useRef<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string>();

  useEffect(() => {
    onBusyChange?.(uploading > 0);
  }, [uploading, onBusyChange]);

  // 关闭弹窗时丢弃本次上传但还没发布的图片，避免长期占用暂存配额。
  useEffect(() => {
    const uploaded = uploadedRef.current;
    return () => {
      const ids = uploaded.splice(0);
      for (const id of ids) {
        void fetch(`/api/forum/attachments?id=${encodeURIComponent(id)}`, {
          method: "DELETE",
        }).catch(() => undefined);
      }
    };
  }, []);

  const uploadFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const remaining = max - attachments.length;
    if (remaining <= 0) {
      setError(`最多只能放 ${max} 张图片`);
      return;
    }
    const selected = files.slice(0, remaining);
    if (selected.length < files.length) {
      setError(`最多只能放 ${max} 张图片，多余的已忽略`);
    } else {
      setError(undefined);
    }

    let next = attachments;
    setUploading((value) => value + selected.length);
    try {
      for (const file of selected) {
        const body = new FormData();
        body.append("file", file);
        const response = await fetch("/api/forum/attachments", {
          method: "POST",
          body,
        });
        const data = (await response.json().catch(() => ({}))) as {
          attachment?: ForumAttachment;
          error?: string;
        };
        if (!response.ok || !data.attachment) {
          throw new Error(data.error || "图片上传失败");
        }
        uploadedRef.current.push(data.attachment.id);
        next = [...next, data.attachment];
        onChange(next);
      }
    } catch (uploadError) {
      setError(
        uploadError instanceof Error ? uploadError.message : "图片上传失败",
      );
    } finally {
      setUploading(0);
    }
  };

  const remove = async (attachment: ForumAttachment) => {
    onChange(attachments.filter((item) => item.id !== attachment.id));
    uploadedRef.current = uploadedRef.current.filter(
      (id) => id !== attachment.id,
    );
    try {
      await fetch(
        `/api/forum/attachments?id=${encodeURIComponent(attachment.id)}`,
        { method: "DELETE" },
      );
    } catch {
      // 已发布或已被清理时忽略，界面状态已同步。
    }
  };

  const busy = uploading > 0;
  const full = attachments.length >= max;

  return (
    <div className="space-y-2">
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attachments.map((attachment) => (
            <div
              key={attachment.id}
              className="relative h-20 w-20 overflow-hidden rounded-xl border border-line/70 bg-court-950/60"
            >
              {/* 上传结果直接使用服务端缩略图。 */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={attachment.thumbUrl}
                alt=""
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => void remove(attachment)}
                disabled={disabled}
                aria-label="移除图片"
                className="group absolute top-0 right-0 grid h-11 w-11 cursor-pointer touch-manipulation place-items-center rounded-xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-volt disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full bg-ink/80 text-sm text-chalk transition group-hover:bg-flame">
                  ×
                </span>
              </button>
            </div>
          ))}
          {busy && (
            <div className="grid h-20 w-20 place-items-center rounded-xl border border-line/70 bg-court-950/60 text-[11px] text-fog">
              上传中…
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || busy || full}
          className="btn btn-ghost btn-sm"
        >
          {busy ? "上传中…" : full ? `最多 ${max} 张` : "添加图片"}
        </button>
        <span className="text-[11px] text-fog/50">
          JPG / PNG / WebP / GIF，单张 ≤ {FORUM_MAX_IMAGE_MB}MB，已选{" "}
          {attachments.length}/{max}
        </span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={FORUM_IMAGE_ACCEPT}
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void uploadFiles(files);
        }}
      />

      {error && (
        <p className="rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-xs text-flame">
          {error}
        </p>
      )}
    </div>
  );
}
