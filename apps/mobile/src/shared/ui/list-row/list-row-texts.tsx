import type { ReactNode } from 'react';

import { Text } from '../text/text';
import { TextSkeleton, type TextSkeletonProps } from '../text/text-skeleton';
import { type TextProps } from '../text/text.types';
import { VStack } from '../v-stack/v-stack';

interface ListRowTexts1RowTypeA {
  type: '1RowTypeA';
  top: ReactNode;
  topProps?: Omit<TextProps, 'children'>;
}

interface ListRowTexts2RowTypeA extends Omit<ListRowTexts1RowTypeA, 'type'> {
  type: '2RowTypeA';
  bottom: ReactNode;
  bottomProps?: Omit<TextProps, 'children'>;
}

type ListRowTextsProps = ListRowTexts1RowTypeA | ListRowTexts2RowTypeA;

export function ListRowTexts(props: ListRowTextsProps) {
  return (
    <VStack gap={2} align="start">
      <Text size="b2" {...props.topProps}>
        {props.top}
      </Text>
      {props.type === '2RowTypeA' && (
        <Text size="e1" color="muted" {...props.bottomProps}>
          {props.bottom}
        </Text>
      )}
    </VStack>
  );
}

interface ListRowTextsLoadingProps {
  type: ListRowTextsProps['type'];
  topProps?: TextSkeletonProps;
  bottomProps?: TextSkeletonProps;
}

function ListRowTextsLoading({ type, topProps, bottomProps }: ListRowTextsLoadingProps) {
  return (
    <VStack gap={2} align="start">
      <TextSkeleton size="b2" className="w-24" {...topProps} />
      {type === '2RowTypeA' && <TextSkeleton size="e1" className="w-16" {...bottomProps} />}
    </VStack>
  );
}
ListRowTexts.Loading = ListRowTextsLoading;
