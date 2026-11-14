export type Side = "A" | "B";
export type CardColor = "yellow" | "red";
export type BoardEvent = {
    type: "point";
    player: Side;
    at: string;
    visionReviewId?: string;
} | {
    type: "card";
    player: Side;
    color: CardColor;
    at: string;
} | {
    type: "confirm";
    at: string;
} | {
    type: "finish";
    at: string;
};
export type BoardSnapshot = {
    id: string;
    name: string;
    creatorName: string;
    playerA: string;
    playerB: string;
    targetScore: number;
    bestOf: number;
    firstServer: Side;
    requireConfirm?: boolean;
    /** 一局结束后的休息秒数，0 表示不提示 */
    restSeconds?: number;
    winnerReward?: string;
    loserPenalty?: string;
    archivedAt?: string | null;
    events: BoardEvent[];
    createdAt: string;
    updatedAt: string;
};
export type BoardRecord = BoardSnapshot & {
    ownerId: string;
};
/** 试验版多机位复核：摄像端仅上传短片，最终判分仍由记分牌创建者确认。 */
export type VisionCamera = {
    id: string;
    name: string;
    lastSeenAt: string;
    createdAt: string;
};
export type VisionClip = {
    id: string;
    cameraId: string;
    cameraName: string;
    part: number;
    recordedAt: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
};
export type VisionReview = {
    id: string;
    requestedAt: string;
    status: "collecting" | "ready" | "decided";
    decision: Side | "unknown" | null;
    clips: VisionClip[];
};
export type VisionSession = {
    id: string;
    boardId: string;
    ownerId: string;
    inviteToken: string;
    status: "active" | "closed";
    createdAt: string;
    cameras: VisionCamera[];
    review: VisionReview | null;
};
export type NewBoardInput = {
    name: string;
    playerA: string;
    playerB: string;
    targetScore: number;
    bestOf: number;
    firstServer: Side;
    requireConfirm: boolean;
    restSeconds?: number;
    winnerReward: string;
    loserPenalty: string;
};
export type BoardMetaPatch = Partial<Pick<NewBoardInput, "name" | "playerA" | "playerB" | "requireConfirm" | "restSeconds" | "winnerReward" | "loserPenalty">>;
export type GameScore = {
    a: number;
    b: number;
    winner: Side;
};
/** 每一个已计入比分的球，用于走势图和赛后统计。 */
export type ScoreTrendPoint = {
    /** 跨局累计净胜分，用来画整体走势 */
    diff: number;
    /** 当前局净胜分，用来统计最大分差与逆转 */
    gameDiff: number;
    /** 第几局（从 1 开始） */
    game: number;
    scorer: Side;
};
export type TimelineItem = {
    at: string;
    kind: "point" | "card" | "game" | "finish";
    side: Side | null;
    title: string;
    detail: string;
};
export type BoardState = {
    id: string;
    name: string;
    playerA: string;
    playerB: string;
    targetScore: number;
    bestOf: number;
    scoreA: number;
    scoreB: number;
    gamesA: number;
    gamesB: number;
    yellowA: number;
    yellowB: number;
    redA: number;
    redB: number;
    status: "live" | "finished";
    winner: Side | "draw" | null;
    serving: Side;
    gameNumber: number;
    gamesToWin: number;
    gameScores: GameScore[];
    /** 逐球走势，包含每一局结束的最后一分 */
    trend: ScoreTrendPoint[];
    /** 新一局第一分在 trend 里的下标，用来画局间分隔线 */
    gameBreaks: number[];
    /** 21 分制中先到 11 分的那一球时间；用于 60 秒技术暂停 */
    technicalTimeoutAt: string | null;
    /** 最近一局结束时间；用于局间休息倒计时 */
    gameEndedAt: string | null;
    /** 最近一分的发生时间；技术暂停后继续得分时不再提示 */
    lastPointAt: string | null;
    timeline: TimelineItem[];
    startedAt: string | null;
    finishedAt: string | null;
    pointsA: number;
    pointsB: number;
    eventCount: number;
    gamePoint: Side | null;
    matchPoint: Side | null;
    deuce: boolean;
    pendingGame: GameScore | null;
    updatedAt: string;
};
export type SessionUser = {
    id: string;
    email: string | null;
    name: string;
    isGuest: boolean;
    isAdmin: boolean;
};
export type PlayMood = "great" | "good" | "okay" | "tired";
export type PlaySession = {
    id: string;
    playedOn: string;
    durationMinutes: number;
    mood: PlayMood;
    note: string;
    createdAt: string;
    updatedAt: string;
};
export type PlaySessionInput = Pick<PlaySession, "playedOn" | "durationMinutes" | "mood" | "note">;
// ========== 论坛 ==========
export type ThreadSnapshot = {
    id: string;
    authorId: string;
    authorName: string;
    ipLocation: string | null;
    attachments: ForumAttachment[];
    title: string;
    content: string;
    likeCount: number;
    replyCount: number;
    createdAt: string;
    updatedAt: string;
};
export type MeetupInput = {
    startAt: string;
    venue: string;
    gameType: "singles" | "doubles";
    skillLevel: "不限" | "入门" | "中级" | "进阶";
    spotsTotal: number;
    feeNote: string;
};
export type MeetupSummary = MeetupInput & {
    joinedCount: number;
    isClosed: boolean;
};
export type CommentSnapshot = {
    id: string;
    threadId: string;
    authorId: string;
    authorName: string;
    ipLocation: string | null;
    attachments: ForumAttachment[];
    parentId: string | null;
    parentAuthorName: string | null;
    /** 用户实际点击「回复」的那条评论（楼中楼里可能是子楼）；用于展示「回复 @某人」。 */
    replyToId: string | null;
    replyToAuthorName: string | null;
    content: string;
    likeCount: number;
    createdAt: string;
    /** 最近一次编辑时间，null 表示从未编辑过。 */
    editedAt: string | null;
};
/** 评论列表排序方式：按楼层（最早）/ 最新 / 最热（点赞数）。 */
export type CommentSort = "oldest" | "newest" | "hot";
export const COMMENT_SORTS: CommentSort[] = ["oldest", "newest", "hot"];
export function normalizeCommentSort(value: unknown): CommentSort {
    return value === "newest" || value === "hot" ? value : "oldest";
}
export type CommentReportReason = "spam" | "abuse" | "porn" | "illegal" | "other";
export type CommentReportStatus = "pending" | "resolved" | "dismissed";
export const COMMENT_REPORT_REASONS = [
    "spam",
    "abuse",
    "porn",
    "illegal",
    "other",
] as const satisfies readonly CommentReportReason[];
export const COMMENT_REPORT_LABELS: Record<CommentReportReason, string> = {
    spam: "垃圾广告",
    abuse: "辱骂攻击",
    porn: "色情低俗",
    illegal: "违法违规",
    other: "其他",
};
export const COMMENT_REPORT_STATUS_LABELS: Record<CommentReportStatus, string> = {
    pending: "待处理",
    resolved: "已处理",
    dismissed: "已忽略",
};
export type CommentReportRecord = {
    id: string;
    commentId: string;
    threadId: string;
    commentAuthorName: string;
    commentContent: string;
    /** 评论可能已被删除，此时为 null。 */
    commentExists: boolean;
    reporterId: string;
    reporterName: string;
    reason: CommentReportReason;
    detail: string;
    status: CommentReportStatus;
    createdAt: string;
    handledAt: string | null;
    handledBy: string | null;
};
export type NewThreadInput = {
    title: string;
    content: string;
    attachmentIds: string[];
    meetup: MeetupInput | null;
};
export type ThreadEditInput = {
    title: string;
    content: string;
    /** 新增的未发布图片（暂存 id） */
    attachmentIds: string[];
    /** 要保留的已挂图片 id，未列出的旧图会被删除 */
    keepAttachmentIds: string[];
    meetup: MeetupInput | null;
};
export type NewCommentInput = {
    content: string;
    parentId: string | null;
    attachmentIds: string[];
};
export type CommentEditInput = {
    content: string;
    /** 新增的未发布图片（暂存 id） */
    attachmentIds: string[];
    /** 要保留的已挂图片 id，未列出的旧图会被删除 */
    keepAttachmentIds: string[];
};
export type ContentMeta = {
    ip: string | null;
    ipLocation: string | null;
    /** 详细归属地（国家+省+市），仅写入私有审计表。 */
    ipLocationDetail?: string | null;
};
/** 图片/录像统一存本地磁盘，MySQL 里只记录文件路径。 */
export type ForumStorageProvider = "local";
export type AttachmentStorageRef = {
    provider: ForumStorageProvider;
    key: string;
};
export type ForumAttachment = {
    id: string;
    url: string;
    thumbUrl: string;
    mimeType: string;
    size: number;
    width: number;
    height: number;
};
/** 数据库行，仅在服务端使用，不下发给前端。 */
export type ForumAttachmentRow = {
    id: string;
    author_id: string;
    thread_id: string | null;
    comment_id: string | null;
    storage_provider: ForumStorageProvider;
    storage_key: string;
    thumb_key: string;
    mime_type: string;
    size_bytes: number;
    width: number;
    height: number;
    thumb_width: number;
    thumb_height: number;
    sort_order: number;
    created_at: string;
};
export type ThreadRecord = ThreadSnapshot & {
    likedBy: string[];
    meetup?: MeetupSummary;
};
export type CommentRecord = CommentSnapshot & {
    likedBy: string[];
};
