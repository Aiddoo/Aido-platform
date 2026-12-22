import { Canvas, Group } from '@shopify/react-native-skia';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useSkiaDensityScale } from '@src/shared/hooks/use-skia-density-scale';
import { pick, uniq } from 'es-toolkit';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { HighlightMark } from './highlight-mark';
import {
  findHighlightSegments,
  mergeAdjacentRanges,
  type TextRange,
} from './text-highlighter.geometry';

type TextLines = Parameters<typeof findHighlightSegments>[0];

/** 마커가 글자보다 조금 넓어 왼쪽 끝 글자에서도 둥근 모서리가 잘리지 않게 Canvas를 넓힌다 */
const CANVAS_BLEED = 6;

interface TextHighlighterProps {
  text: string;
  /** 앞에서부터 겹치지 않게 준다 */
  ranges: readonly TextRange[];
  /** 앞에 놓인 글과 같은 글자 모양. 하나라도 다르면 마커가 글자에서 어긋난다 */
  className: string;
}

/**
 * 글 뒤에 형광펜을 칠한다. 앞의 글(입력칸 포함)은 건드리지 않고 같은 자리에 겹쳐 놓기만 한다.
 * 같은 글을 투명하게 그려 줄과 폭을 재고, 그 자리에 Skia로 마커를 그린다
 */
export function TextHighlighter({ text, ranges, className }: TextHighlighterProps) {
  const densityScale = useSkiaDensityScale();
  const startColor = useResolvedColor('text-main');
  const endColor = useResolvedColor('text-secondary');
  const [lines, setLines] = useState<TextLines>([]);
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});

  const segments = findHighlightSegments(lines, mergeAdjacentRanges(text, ranges));
  const segmentTexts = uniq(
    segments.flatMap((segment) => [segment.text, segment.textFromLineStart]),
  );

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.behindText}
      testID="text-highlighter"
    >
      <Text
        allowFontScaling={false}
        // Android의 입력칸은 simple로 줄을 나누고 Text의 기본은 highQuality라 줄이 다르게 바뀐다
        textBreakStrategy="simple"
        className={className}
        style={styles.transparent}
        onTextLayout={({ nativeEvent }) => setLines(nativeEvent.lines)}
      >
        {text}
      </Text>

      <View style={styles.ruler}>
        {segmentTexts
          .filter((segmentText) => widths[segmentText] == null)
          .map((segmentText) => (
            <Text
              key={segmentText}
              allowFontScaling={false}
              className={className}
              style={styles.rulerText}
              onTextLayout={({ nativeEvent }) => {
                const width = nativeEvent.lines[0]?.width ?? 0;
                // 글을 고칠 때마다 쌓이지 않게 지금 칠하는 조각의 폭만 남긴다
                setWidths((current) => ({ ...pick(current, segmentTexts), [segmentText]: width }));
              }}
            >
              {segmentText}
            </Text>
          ))}
      </View>

      <Canvas style={styles.canvas}>
        <Group transform={[{ scale: densityScale }]}>
          {segments.map(({ key, line, text: segmentText, textFromLineStart }) => {
            const width = widths[segmentText];
            const right = widths[textFromLineStart];
            return (
              <HighlightMark
                key={key}
                // 다시 재는 동안에는 앞 자리에 그대로 둔다. 글자를 칠 때마다 깜빡이지 않는다
                textFrame={
                  width == null || right == null
                    ? null
                    : {
                        x: CANVAS_BLEED + line.x + right - width,
                        y: CANVAS_BLEED + line.y,
                        width,
                        height: line.height,
                      }
                }
                startColor={startColor}
                endColor={endColor}
              />
            );
          })}
        </Group>
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  behindText: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    pointerEvents: 'none',
  },
  transparent: {
    color: 'transparent',
  },
  // 한 조각이 줄바꿈 없이 한 줄로 재어질 만큼 넓다
  ruler: {
    position: 'absolute',
    width: 4000,
    opacity: 0,
  },
  rulerText: {
    position: 'absolute',
  },
  canvas: {
    position: 'absolute',
    inset: -CANVAS_BLEED,
  },
});
