export const FORUM_MAX_ATTACHMENTS = 9;
export const FORUM_MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const FORUM_ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export const FORUM_IMAGE_ACCEPT = FORUM_ALLOWED_IMAGE_TYPES.join(",");

export const FORUM_MAX_IMAGE_MB = Math.round(
  FORUM_MAX_IMAGE_BYTES / 1024 / 1024,
);
