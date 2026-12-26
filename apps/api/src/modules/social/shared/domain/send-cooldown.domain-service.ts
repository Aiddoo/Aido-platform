const MILLISECONDS_PER_SECOND = 1000;

export interface SendCooldown {
  readonly isActive: boolean;
  readonly remainingSeconds: number;
  readonly endsAt: Temporal.Instant | null;
}

const INACTIVE_COOLDOWN: SendCooldown = { isActive: false, remainingSeconds: 0, endsAt: null };

// 남은 초는 올림한다. 내리면 아직 막힌 마지막 1초에 0초가 남았다고 알린다
export function evaluateSendCooldown(params: {
  readonly lastSentAt: Temporal.Instant | null;
  readonly cooldownHours: number;
  readonly now: Temporal.Instant;
}): SendCooldown {
  if (params.lastSentAt == null) {
    return INACTIVE_COOLDOWN;
  }
  const endsAt = params.lastSentAt.add({ hours: params.cooldownHours });
  if (Temporal.Instant.compare(params.now, endsAt) >= 0) {
    return INACTIVE_COOLDOWN;
  }
  const remainingMilliseconds = endsAt.epochMilliseconds - params.now.epochMilliseconds;
  return {
    isActive: true,
    remainingSeconds: Math.ceil(remainingMilliseconds / MILLISECONDS_PER_SECOND),
    endsAt,
  };
}
