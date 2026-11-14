import type { MeetupSummary } from "@/lib/types";

export type MeetupStatus = "招募中" | "已满员" | "已开始" | "报名截止" | "已关闭";

export function meetupStatus(meetup: MeetupSummary, now = Date.now()): MeetupStatus {
  if (meetup.isClosed) return "已关闭";
  const full = meetup.joinedCount >= meetup.spotsTotal;
  if (Date.parse(meetup.startAt) <= now) return full ? "已开始" : "报名截止";
  return full ? "已满员" : "招募中";
}
