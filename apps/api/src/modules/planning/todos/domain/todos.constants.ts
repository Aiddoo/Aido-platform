export const TODO_BATCH_REJECTION_REASONS = ["CATEGORY_MISSING", "CAPACITY", "INVALID"] as const;

// 앱이 응답을 못 받은 묶음을 다시 보낼 수 있는 기간보다 넉넉히 둔다
export const TODO_BATCH_RECEIPT_RETENTION_DAYS = 7;
