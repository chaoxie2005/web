"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatRelative } from "@/lib/scoring";
import {
  COMMENT_REPORT_LABELS,
  COMMENT_REPORT_STATUS_LABELS,
  type CommentReportRecord,
  type CommentReportStatus,
} from "@/lib/types";

export function AdminCommentReports({
  reports,
}: {
  reports: CommentReportRecord[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [filter, setFilter] = useState<"all" | "pending" | "handled">("all");

  const handle = async (
    report: CommentReportRecord,
    status: Extract<CommentReportStatus, "resolved" | "dismissed">,
    deleteComment = false,
  ) => {
    if (busyId) return;
    if (
      deleteComment &&
      !window.confirm("以管理员身份删除被举报的评论？子楼会一起删除，无法恢复。")
    ) {
      return;
    }
    setBusyId(report.id);
    setError(undefined);
    try {
      if (deleteComment) {
        const response = await fetch(
          `/api/forum/threads/${report.threadId}/comments?commentId=${encodeURIComponent(report.commentId)}`,
          { method: "DELETE" },
        );
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        if (!response.ok) throw new Error(data.error || "删除评论失败");
      }
      const response = await fetch(`/api/admin/comment-reports/${report.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) throw new Error(data.error || "处理失败");
      router.refresh();
    } catch (handleError) {
      setError(handleError instanceof Error ? handleError.message : "处理失败");
    } finally {
      setBusyId(null);
    }
  };

  const visible = reports.filter((report) =>
    filter === "all"
      ? true
      : filter === "pending"
        ? report.status === "pending"
        : report.status !== "pending",
  );
  const pendingCount = reports.filter((item) => item.status === "pending").length;

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-chalk">
            评论举报
            {pendingCount > 0 && (
              <span className="ml-2 rounded-full bg-flame/15 px-2 py-0.5 text-[11px] font-bold text-flame">
                {pendingCount} 条待处理
              </span>
            )}
          </h2>
          <p className="mt-1 text-[11px] text-fog">
            举报仅管理员可见；处理前可先到帖子页核实内容。
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-line/70 bg-court-950/40 p-1">
          {(
            [
              ["all", "全部"],
              ["pending", "待处理"],
              ["handled", "已处理"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`rounded-lg px-2.5 py-1 text-[11px] transition ${
                filter === value
                  ? "bg-volt/15 font-semibold text-volt"
                  : "text-fog hover:text-chalk"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-xl border border-flame/30 bg-flame/10 px-3 py-2 text-xs text-flame">
          {error}
        </p>
      )}

      {visible.length === 0 ? (
        <div className="panel mt-4 px-6 py-10 text-center text-xs text-fog">
          {reports.length === 0 ? "目前没有评论举报。" : "该分类下没有举报。"}
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {visible.map((report) => (
            <article key={report.id} className="panel p-4">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-full bg-flame/10 px-2 py-0.5 font-semibold text-flame">
                  {COMMENT_REPORT_LABELS[report.reason]}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 ${
                    report.status === "pending"
                      ? "bg-volt/10 text-volt"
                      : "bg-court-800 text-fog"
                  }`}
                >
                  {COMMENT_REPORT_STATUS_LABELS[report.status]}
                </span>
                <span className="text-fog/60">
                  {report.reporterName} 举报 · {formatRelative(report.createdAt)}
                </span>
              </div>
              <p className="mt-2 break-words text-sm text-chalk/90">
                {report.commentExists ? (
                  <>
                    <span className="font-semibold">{report.commentAuthorName}</span>
                    ：{report.commentContent || "（纯图片评论）"}
                  </>
                ) : (
                  <span className="text-fog/60">评论已删除</span>
                )}
              </p>
              {report.detail && (
                <p className="mt-1.5 rounded-lg bg-court-950/40 px-3 py-2 text-[11px] text-fog">
                  补充说明：{report.detail}
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  href={`/forum/${report.threadId}?from=admin#comments`}
                  className="btn btn-ghost btn-sm"
                >
                  查看帖子
                </Link>
                {report.status === "pending" && (
                  <>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void handle(report, "resolved")}
                      className="btn btn-primary btn-sm"
                    >
                      {busyId === report.id ? "处理中…" : "标记已处理"}
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void handle(report, "dismissed")}
                      className="btn btn-ghost btn-sm"
                    >
                      忽略
                    </button>
                    {report.commentExists && (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => void handle(report, "resolved", true)}
                        className="btn btn-danger btn-sm"
                      >
                        删除评论并处理
                      </button>
                    )}
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
