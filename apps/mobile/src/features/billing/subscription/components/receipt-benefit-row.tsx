import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { Box, CheckmarkIcon, ListRow, Text } from '@src/shared/ui';

interface ReceiptBenefitRowProps {
  title: string;
}

export function ReceiptBenefitRow({ title }: ReceiptBenefitRowProps) {
  const fontScaledSize = useFontScaledSize();

  return (
    <ListRow
      verticalPadding="small"
      left={
        <Box className="size-5 items-center justify-center rounded-full bg-accent">
          <CheckmarkIcon
            width={fontScaledSize(12)}
            height={fontScaledSize(12)}
            colorClassName="text-accent-foreground"
          />
        </Box>
      }
      contents={<Text size="b3">{title}</Text>}
    />
  );
}
