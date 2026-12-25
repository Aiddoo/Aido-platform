/** 전사·요약·제목은 남기지 않고 개수·길이·결과만 남긴다. */
export const VoiceDigestLogEvent = {
  DIGEST_COMPLETED: "voice.note-digest.completed",
  DIGEST_FAILED: "voice.note-digest.failed",
  READY_NOTICE_FAILED: "voice.note-digest.ready-notice.failed",
} as const;
