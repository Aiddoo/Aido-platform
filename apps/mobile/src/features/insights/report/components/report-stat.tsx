import { Text, TextSkeleton, VStack } from '@src/shared/ui';

/** 이름 아래에 숫자 하나. 목록 카드와 상세가 같은 모양으로 쓴다 */
export function ReportStat({ label, value }: { label: string; value: string }) {
  return (
    <VStack gap={2} align="center">
      <Text size="e1" color="muted">
        {label}
      </Text>
      <Text size="b2" weight="bold" className="tabular-nums">
        {value}
      </Text>
    </VStack>
  );
}

function ReportStatLoading() {
  return (
    <VStack gap={2} align="center">
      <TextSkeleton size="e1" className="w-12" />
      <TextSkeleton size="b2" className="w-16" />
    </VStack>
  );
}
ReportStat.Loading = ReportStatLoading;
