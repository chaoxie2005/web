-- 羽球局 Web · MySQL 表结构
--
-- 要求：MySQL 8.0.16+（CHECK 约束生效）/ MariaDB 10.2+，默认 InnoDB + utf8mb4。
-- 用法：
--   CREATE DATABASE IF NOT EXISTS badminton
--     CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
--   USE badminton;
--   SOURCE mysql/schema.sql;
-- 或用项目自带脚本自动完成（推荐）：node scripts/db-init.mjs
--
-- 脚本可重复执行：所有表都是 CREATE TABLE IF NOT EXISTS，已有数据不会被覆盖。
-- 注意 1：MySQL 会「忽略」列定义里内联的 REFERENCES，因此所有级联删除都用
--         表级 FOREIGN KEY 显式声明，缺了它们删帖子/删用户会留下孤儿记录。
-- 注意 2：MySQL（含 8.4）的 CHECK 表达式**不能引用同一行的其它列**，否则报
--         "Column check constraint ... references other column"。这类业务规则
--         （joined_count <= spots_total、图片只挂帖子或评论之一）由应用层校验。

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(255) PRIMARY KEY,
  email VARCHAR(255) UNIQUE,
  name VARCHAR(255) NOT NULL,
  is_guest INT NOT NULL DEFAULT 0,
  is_admin INT NOT NULL DEFAULT 0,
  password_hash VARCHAR(255),
  created_at VARCHAR(32) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS boards (
  id VARCHAR(255) PRIMARY KEY,
  owner_id VARCHAR(255) NOT NULL,
  name VARCHAR(255) NOT NULL,
  creator_name VARCHAR(255) NOT NULL DEFAULT '',
  player_a VARCHAR(255) NOT NULL,
  player_b VARCHAR(255) NOT NULL,
  target_score INT NOT NULL,
  best_of INT NOT NULL,
  first_server VARCHAR(255) NOT NULL,
  require_confirm INT NOT NULL DEFAULT 1,
  rest_seconds INT NOT NULL DEFAULT 120 CHECK (rest_seconds BETWEEN 0 AND 600),
  winner_reward VARCHAR(255) NOT NULL DEFAULT '' CHECK (CHAR_LENGTH(winner_reward) <= 100),
  loser_penalty VARCHAR(255) NOT NULL DEFAULT '' CHECK (CHAR_LENGTH(loser_penalty) <= 100),
  archived_at VARCHAR(255),
  events LONGTEXT NOT NULL,
  created_at VARCHAR(32) NOT NULL,
  updated_at VARCHAR(255) NOT NULL,
  KEY idx_boards_owner (owner_id, created_at),
  CONSTRAINT fk_boards_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id VARCHAR(255) NOT NULL,
  expires_at BIGINT NOT NULL,
  KEY idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_meta (
  `key` VARCHAR(255) PRIMARY KEY,
  `value` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_codes (
  `key` VARCHAR(255) PRIMARY KEY,
  `value` LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS threads (
  id VARCHAR(255) PRIMARY KEY,
  author_id VARCHAR(255) NOT NULL,
  author_name VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  content LONGTEXT NOT NULL,
  like_count INT NOT NULL DEFAULT 0,
  liked_by LONGTEXT NOT NULL,
  ip_location VARCHAR(255),
  created_at VARCHAR(32) NOT NULL,
  updated_at VARCHAR(255) NOT NULL,
  KEY idx_threads_created (created_at),
  KEY idx_threads_author (author_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS comments (
  id VARCHAR(255) PRIMARY KEY,
  thread_id VARCHAR(255) NOT NULL,
  author_id VARCHAR(255) NOT NULL,
  author_name VARCHAR(255) NOT NULL,
  parent_id VARCHAR(255),
  reply_to_id VARCHAR(255),
  reply_to_author_name VARCHAR(255),
  content LONGTEXT NOT NULL,
  like_count INT NOT NULL DEFAULT 0,
  liked_by LONGTEXT NOT NULL,
  ip_location VARCHAR(255),
  created_at VARCHAR(32) NOT NULL,
  edited_at VARCHAR(255),
  KEY idx_comments_thread (thread_id, created_at),
  KEY idx_comments_parent (parent_id),
  CONSTRAINT fk_comments_thread FOREIGN KEY (thread_id) REFERENCES threads (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 评论举报：同一用户对同一评论只保留一条，避免刷举报。
-- 不挂外键：评论被删除后仍保留处理记录，列表里标记「评论已删除」。
CREATE TABLE IF NOT EXISTS comment_reports (
  id VARCHAR(255) PRIMARY KEY,
  comment_id VARCHAR(255) NOT NULL,
  thread_id VARCHAR(255) NOT NULL,
  reporter_id VARCHAR(255) NOT NULL,
  reporter_name VARCHAR(255) NOT NULL,
  reason VARCHAR(255) NOT NULL,
  detail VARCHAR(255) NOT NULL DEFAULT '',
  status VARCHAR(255) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'resolved', 'dismissed')),
  created_at VARCHAR(32) NOT NULL,
  handled_at VARCHAR(255),
  handled_by VARCHAR(255),
  UNIQUE KEY uq_comment_reports (comment_id, reporter_id),
  KEY idx_comment_reports_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meetup_posts (
  thread_id VARCHAR(255) PRIMARY KEY,
  start_at VARCHAR(255) NOT NULL,
  venue VARCHAR(255) NOT NULL CHECK (CHAR_LENGTH(venue) BETWEEN 1 AND 100),
  game_type VARCHAR(255) NOT NULL CHECK (game_type IN ('singles', 'doubles')),
  skill_level VARCHAR(255) NOT NULL CHECK (skill_level IN ('不限', '入门', '中级', '进阶')),
  spots_total INT NOT NULL CHECK (spots_total BETWEEN 1 AND 30),
  -- MySQL 8.4 的 CHECK 不允许引用同一行的其它列；joined_count <= spots_total 由应用层校验。
  joined_count INT NOT NULL DEFAULT 0 CHECK (joined_count >= 0),
  fee_note VARCHAR(255) NOT NULL DEFAULT '' CHECK (CHAR_LENGTH(fee_note) <= 100),
  is_closed INT NOT NULL DEFAULT 0,
  created_at VARCHAR(32) NOT NULL,
  CONSTRAINT fk_meetup_posts_thread FOREIGN KEY (thread_id) REFERENCES threads (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meetup_signups (
  thread_id VARCHAR(255) NOT NULL,
  user_id VARCHAR(255) NOT NULL,
  joined_at VARCHAR(255) NOT NULL,
  PRIMARY KEY (thread_id, user_id),
  CONSTRAINT fk_meetup_signups_post FOREIGN KEY (thread_id) REFERENCES meetup_posts (thread_id) ON DELETE CASCADE,
  CONSTRAINT fk_meetup_signups_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS play_sessions (
  id VARCHAR(255) PRIMARY KEY,
  owner_id VARCHAR(255) NOT NULL,
  played_on VARCHAR(255) NOT NULL,
  duration_minutes INT NOT NULL CHECK (duration_minutes BETWEEN 1 AND 480),
  mood VARCHAR(255) NOT NULL CHECK (mood IN ('great', 'good', 'okay', 'tired')),
  note VARCHAR(255) NOT NULL DEFAULT '' CHECK (CHAR_LENGTH(note) <= 100),
  created_at VARCHAR(32) NOT NULL,
  updated_at VARCHAR(255) NOT NULL,
  UNIQUE KEY uq_play_sessions_owner_day (owner_id, played_on),
  CONSTRAINT fk_play_sessions_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS thread_ip_records (
  thread_id VARCHAR(255) PRIMARY KEY,
  ip VARCHAR(255) NOT NULL,
  -- 解析后的详细归属地（国家+省+市），与 ip 分开存便于直接导出。
  ip_text VARCHAR(255) NOT NULL DEFAULT '',
  created_at VARCHAR(32) NOT NULL,
  CONSTRAINT fk_thread_ip_thread FOREIGN KEY (thread_id) REFERENCES threads (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS comment_ip_records (
  comment_id VARCHAR(255) PRIMARY KEY,
  ip VARCHAR(255) NOT NULL,
  ip_text VARCHAR(255) NOT NULL DEFAULT '',
  created_at VARCHAR(32) NOT NULL,
  CONSTRAINT fk_comment_ip_comment FOREIGN KEY (comment_id) REFERENCES comments (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS forum_attachments (
  id VARCHAR(255) PRIMARY KEY,
  author_id VARCHAR(255) NOT NULL,
  thread_id VARCHAR(255),
  comment_id VARCHAR(255),
  storage_provider VARCHAR(255) NOT NULL CHECK (storage_provider IN ('local')),
  storage_key VARCHAR(255) NOT NULL,
  thumb_key VARCHAR(255) NOT NULL,
  mime_type VARCHAR(255) NOT NULL,
  size_bytes INT NOT NULL,
  width INT NOT NULL,
  height INT NOT NULL,
  thumb_width INT NOT NULL,
  thumb_height INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at VARCHAR(32) NOT NULL,
  -- thread_id / comment_id 二选一由应用层保证（MySQL CHECK 不能跨列引用）。
  UNIQUE KEY uq_forum_attachments_key (storage_provider, storage_key),
  KEY idx_forum_attachments_thread (thread_id),
  KEY idx_forum_attachments_comment (comment_id),
  CONSTRAINT fk_forum_attachments_thread FOREIGN KEY (thread_id) REFERENCES threads (id) ON DELETE CASCADE,
  CONSTRAINT fk_forum_attachments_comment FOREIGN KEY (comment_id) REFERENCES comments (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vision_sessions (
  id VARCHAR(255) PRIMARY KEY,
  board_id VARCHAR(255) NOT NULL,
  owner_id VARCHAR(255) NOT NULL,
  invite_token VARCHAR(255) NOT NULL UNIQUE,
  status VARCHAR(255) NOT NULL CHECK (status IN ('active', 'closed')),
  created_at VARCHAR(32) NOT NULL,
  -- SQLite 版用部分唯一索引限制「每块记分牌只有一个 active 会话」；
  -- MySQL 无部分索引，改由 withLock 串行 + 应用层 currentSession 检查保证。
  KEY idx_vision_sessions_board_status (board_id, status),
  CONSTRAINT fk_vision_sessions_board FOREIGN KEY (board_id) REFERENCES boards (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vision_cameras (
  id VARCHAR(255) PRIMARY KEY,
  session_id VARCHAR(255) NOT NULL,
  name VARCHAR(255) NOT NULL,
  token VARCHAR(255) NOT NULL UNIQUE,
  last_seen_at VARCHAR(255) NOT NULL,
  created_at VARCHAR(32) NOT NULL,
  KEY idx_vision_cameras_session (session_id),
  CONSTRAINT fk_vision_cameras_session FOREIGN KEY (session_id) REFERENCES vision_sessions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vision_reviews (
  id VARCHAR(255) PRIMARY KEY,
  session_id VARCHAR(255) NOT NULL,
  requested_at VARCHAR(255) NOT NULL,
  status VARCHAR(255) NOT NULL CHECK (status IN ('collecting', 'ready', 'decided')),
  decision VARCHAR(255) CHECK (decision IN ('A', 'B', 'unknown')),
  deciding_at VARCHAR(32),
  KEY idx_vision_reviews_session (session_id, requested_at),
  CONSTRAINT fk_vision_reviews_session FOREIGN KEY (session_id) REFERENCES vision_sessions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vision_clips (
  id VARCHAR(255) PRIMARY KEY,
  review_id VARCHAR(255) NOT NULL,
  camera_id VARCHAR(255) NOT NULL,
  part INT NOT NULL CHECK (part IN (0, 1)),
  storage_key VARCHAR(255) NOT NULL UNIQUE,
  mime_type VARCHAR(255) NOT NULL CHECK (mime_type IN ('video/webm', 'video/mp4')),
  size_bytes INT NOT NULL,
  recorded_at VARCHAR(255) NOT NULL,
  created_at VARCHAR(32) NOT NULL,
  UNIQUE KEY uq_vision_clips_review_camera_part (review_id, camera_id, part),
  CONSTRAINT fk_vision_clips_review FOREIGN KEY (review_id) REFERENCES vision_reviews (id) ON DELETE CASCADE,
  CONSTRAINT fk_vision_clips_camera FOREIGN KEY (camera_id) REFERENCES vision_cameras (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
