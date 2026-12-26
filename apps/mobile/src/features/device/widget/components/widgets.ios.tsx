import {
  AccessoryWidgetBackground,
  Capsule,
  Circle,
  Ellipse,
  Gauge,
  HStack,
  Image,
  Link,
  Rectangle,
  Spacer,
  Text,
  UnevenRoundedRectangle,
  VStack,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityElement,
  accessibilityHidden,
  accessibilityLabel,
  aspectRatio,
  background,
  containerBackground,
  cornerRadius,
  fixedSize,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  layoutPriority,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  multilineTextAlignment,
  offset,
  padding,
  privacySensitive,
  renderingMode,
  resizable,
  rotationEffect,
  widgetAccentedRenderingMode,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { ReactElement } from 'react';

import type {
  AnyWidgetProps,
  CalendarWidgetDay,
  CalendarWidgetProps,
  TodayWidgetProps,
  WidgetTodoProps,
  YearWidgetProps,
} from '../schemas/widget-props-payload.schema';

/** 앱을 처음 열기 전이거나, 1.19.0이 남긴 값이라 `kind`가 없다 */
interface UnsyncedWidgetProps {
  kind?: undefined;
}

// 위젯 함수는 문자열로 옮겨져 바깥 상수와 함수를 읽지 못한다. 세 위젯이 색과 조각을 함께 쓰려고 한 함수로 그린다
function AidoWidgetLayout(
  props: AnyWidgetProps | UnsyncedWidgetProps,
  environment: WidgetEnvironment,
) {
  'widget';

  const isDark = environment.colorScheme === 'dark';
  // 색을 입힌 홈 화면은 색을 지우고 투명도만 남긴다. 판 위의 흰 글자가 보이게 면을 옅게 둔다
  const isAccented = environment.widgetRenderingMode === 'accented';
  const isSmall = environment.widgetFamily === 'systemSmall';
  const isLarge = environment.widgetFamily === 'systemLarge';

  // 값은 constants의 WIDGET_PALETTES와 같다(widget-palette-contract.test.ts)
  const fullColors = {
    paper: isDark ? '#242322' : '#FFFFFF',
    ink: isDark ? '#F7F7F6' : '#1F1F1F',
    muted: isDark ? '#ADAAA6' : '#6B6965',
    hero: isDark ? '#D8451F' : '#FB5A31',
    today: isDark ? '#D8451F' : '#B8330F',
    band: isDark ? '#5B2D1E' : '#FFE1D6',
    bandInk: isDark ? '#FF9474' : '#B8330F',
    fill: isDark ? '#302E2D' : '#F1EFED',
    line: isDark ? '#3A3735' : '#EEECE9',
    dotPast: isDark ? '#4A4643' : '#E3DFD9',
    dotUpcoming: isDark ? '#34312F' : '#F0EEEA',
    dotComplete: '#FF6038',
    dotToday: '#DC451A',
    onHero: '#FFFFFF',
    heroButton: '#FFFFFF',
    onHeroButton: '#B8330F',
    heroPill: '#FFFFFF',
    onHeroPill: '#1F1F1F',
    brand: '#FF6B43',
  };
  const colors = isAccented
    ? {
        ...fullColors,
        ink: '#FFFFFF',
        muted: '#FFFFFFCC',
        hero: '#FFFFFF2E',
        today: '#FFFFFF57',
        band: '#FFFFFF3D',
        bandInk: '#FFFFFF',
        fill: '#FFFFFF33',
        line: '#FFFFFF47',
        dotPast: '#FFFFFF47',
        dotUpcoming: '#FFFFFF24',
        dotComplete: '#FFFFFF',
        dotToday: '#FFFFFF',
        heroButton: '#FFFFFF42',
        onHeroButton: '#FFFFFF',
        heroPill: '#FFFFFF42',
        onHeroPill: '#FFFFFF',
        brand: '#FFFFFF57',
      }
    : fullColors;

  const waveHeight = 8;
  const mediumPlateWidth = 116;
  const hasSynced = props.kind != null;
  // 두 문구는 번들 Localizable.strings의 키라, markdown으로 그리면 시스템 언어로 바뀐다
  const unsyncedNotice = {
    kind: 'loggedOut',
    title: 'Hello',
    cta: 'Open Aido',
    short: 'Aido',
  } as const;
  const notice = hasSynced ? props.notice : unsyncedNotice;
  const openAppUrl = hasSynced ? props.openAppUrl : undefined;
  const addTodo = hasSynced ? props.addTodo : undefined;
  const catImageUri = hasSynced ? props.catImageUri : undefined;

  const openAppModifiers = openAppUrl ? [widgetURL(openAppUrl)] : [];
  const homeModifiers = [
    frame({ maxWidth: Infinity, maxHeight: Infinity }),
    // iOS가 어두운 화면에서 위젯 바탕에만 밝은 결을 얹어, 종이색 물결과 이어지도록 종이도 직접 칠한다
    ...(isAccented ? [] : [background(colors.paper)]),
    containerBackground(colors.paper, 'widget'),
    ...openAppModifiers,
  ];
  const lockScreenModifiers = [containerBackground('clear', 'widget'), ...openAppModifiers];

  const renderText = (
    text: string,
    style: {
      size: number;
      weight: 'bold' | 'semibold' | 'medium';
      color?: string;
      lines?: number;
      minScale?: number;
      isAccessibilityHidden?: boolean;
    },
  ) => (
    <Text
      markdownEnabled={!hasSynced}
      modifiers={[
        font({ size: style.size, weight: style.weight }),
        ...(style.color ? [foregroundStyle(style.color)] : []),
        lineLimit(style.lines ?? 1),
        ...(style.lines ? [multilineTextAlignment('leading')] : []),
        ...(style.minScale ? [minimumScaleFactor(style.minScale)] : []),
        ...(style.isAccessibilityHidden ? [accessibilityHidden()] : []),
      ]}
    >
      {text}
    </Text>
  );

  const renderTime = (text: string, size: number) => (
    <Text
      modifiers={[
        font({ size, weight: 'medium' }),
        foregroundStyle(colors.muted),
        monospacedDigit(),
        lineLimit(1),
      ]}
    >
      {text}
    </Text>
  );

  /** 판의 물결 가장자리. 판색과 종이색 타원을 번갈아 경계에 걸친다. 반투명 면은 겹치면 진해져 색 입힌 화면에서는 뺀다 */
  const renderWave = (count: number, isVertical: boolean) => {
    if (isAccented) {
      return null;
    }
    const waves = Array.from({ length: count }, (_, index) => (
      <Ellipse
        key={index}
        modifiers={[
          foregroundStyle(index % 2 === 0 ? colors.hero : colors.paper),
          isVertical ? frame({ width: waveHeight }) : frame({ height: waveHeight }),
        ]}
      />
    ));
    return isVertical ? (
      <VStack spacing={0} modifiers={[padding({ horizontal: -waveHeight / 2 })]}>
        {waves}
      </VStack>
    ) : (
      <HStack spacing={0} modifiers={[padding({ vertical: -waveHeight / 2 })]}>
        {waves}
      </HStack>
    );
  };

  /** 글자를 놓고 남은 자리에만 들어간다. 자리가 모자라면 고양이가 작아진다 */
  const renderCat = (maxHeight: number, alignment: 'bottomLeading' | 'bottomTrailing') =>
    catImageUri ? (
      <Image
        uiImage={catImageUri}
        modifiers={[
          resizable(),
          widgetAccentedRenderingMode('desaturated'),
          aspectRatio({ contentMode: 'fit' }),
          frame({ maxHeight }),
          frame({ maxWidth: Infinity, maxHeight: Infinity, alignment }),
          accessibilityHidden(),
        ]}
      />
    ) : (
      <Spacer minLength={0} />
    );

  /** 다 한 날의 실타래 */
  const renderYarn = (size: number) => (
    <ZStack modifiers={[frame({ width: size, height: size }), accessibilityHidden()]}>
      <Circle modifiers={[foregroundStyle(colors.brand)]} />
      {[-0.24, 0, 0.24].map((shift) => (
        <Capsule
          key={shift}
          modifiers={[
            foregroundStyle('#FFFFFFB3'),
            frame({ width: size * (shift === 0 ? 0.78 : 0.6), height: size * 0.08 }),
            offset({ y: size * shift }),
            rotationEffect(-32),
          ]}
        />
      ))}
    </ZStack>
  );

  const renderAddButton = (size: number, isOnPlate: boolean) =>
    addTodo ? (
      <Link destination={addTodo.url}>
        <ZStack
          modifiers={[
            frame({ width: size, height: size }),
            accessibilityElement('ignore'),
            accessibilityLabel(addTodo.label),
          ]}
        >
          <Circle modifiers={[foregroundStyle(isOnPlate ? colors.heroButton : colors.fill)]} />
          <Image
            systemName="plus"
            color={isOnPlate ? colors.onHeroButton : colors.bandInk}
            modifiers={[font({ size: size * 0.5, weight: 'bold' })]}
          />
        </ZStack>
      </Link>
    ) : null;

  /** 누르면 앱이 열린다는 표시. 위젯 전체가 눌리는 자리라 단추가 아니다 */
  const renderOpenMark = (size: number) => (
    <ZStack modifiers={[frame({ width: size, height: size }), accessibilityHidden()]}>
      <Circle modifiers={[foregroundStyle(colors.fill)]} />
      <Image
        systemName="arrow.right"
        color={colors.bandInk}
        modifiers={[font({ size: size * 0.45, weight: 'bold' })]}
      />
    </ZStack>
  );

  /** 위쪽 판. 작은 위젯은 아래 글을 뺀 나머지를, 큰 위젯은 정한 높이를 채운다 */
  const renderTopPlate = (height: number | undefined, children: ReactElement) => (
    <>
      <ZStack alignment="topLeading" modifiers={height ? [frame({ height })] : []}>
        <Rectangle modifiers={[foregroundStyle(colors.hero)]} />
        {children}
      </ZStack>
      {renderWave(isSmall ? 6 : 12, false)}
    </>
  );

  const renderSidePlate = (children: ReactElement) => (
    <>
      <ZStack alignment="topLeading" modifiers={[frame({ width: mediumPlateWidth })]}>
        <Rectangle modifiers={[foregroundStyle(colors.hero)]} />
        {children}
      </ZStack>
      {renderWave(6, true)}
    </>
  );

  /** 큰 위젯의 판: 왼쪽 글, 오른쪽 고양이와 단추 */
  const renderLargePlate = (height: number, words: ReactElement, corner: ReactElement | null) =>
    renderTopPlate(
      height,
      <HStack spacing={12} modifiers={[padding({ horizontal: 16 }), frame({ height })]}>
        {words}
        <Spacer minLength={0} />
        <VStack
          spacing={0}
          modifiers={[padding({ top: 16, bottom: waveHeight / 2 }), frame({ width: 84 })]}
        >
          {renderCat(78, 'bottomTrailing')}
        </VStack>
        {corner ? (
          <VStack spacing={0} modifiers={[padding({ top: 16 })]}>
            {corner}
            <Spacer minLength={0} />
          </VStack>
        ) : null}
      </HStack>,
    );

  /** 할 일 대신 보이는 한마디. 세 크기 모두 판 위에 고양이가 앉고 아래 한 줄이 할 일을 알린다 */
  const renderNotice = ({ kind, title, cta }: NonNullable<typeof notice>) => {
    const getNoticeSize = () => {
      if (isSmall) {
        return { title: 20, cat: 60, cta: 14, footerPadding: 13 };
      }
      return isLarge
        ? { title: 30, cat: 176, cta: 17, footerPadding: 14 }
        : { title: 26, cat: 92, cta: 15, footerPadding: 9 };
    };
    const size = getNoticeSize();
    const renderMark = () => {
      if (kind === 'allDone') {
        return renderYarn(28);
      }
      return kind === 'empty' ? renderAddButton(30, false) : renderOpenMark(30);
    };

    const titleText = renderText(title, {
      size: size.title,
      weight: 'bold',
      color: colors.onHero,
      minScale: 0.6,
    });

    return (
      <VStack alignment="leading" spacing={0} modifiers={homeModifiers}>
        {renderTopPlate(
          undefined,
          isSmall ? (
            <VStack
              alignment="leading"
              spacing={4}
              modifiers={[padding({ top: 13, leading: 16, trailing: 14, bottom: waveHeight / 2 })]}
            >
              {titleText}
              {renderCat(size.cat, 'bottomTrailing')}
            </VStack>
          ) : (
            <ZStack
              alignment="topLeading"
              modifiers={[padding({ top: 16, horizontal: 18, bottom: waveHeight / 2 })]}
            >
              {renderCat(size.cat, 'bottomTrailing')}
              {titleText}
            </ZStack>
          ),
        )}
        <HStack
          spacing={8}
          modifiers={[
            padding({
              leading: isSmall ? 16 : 18,
              trailing: 14,
              top: size.footerPadding + waveHeight / 4,
              bottom: size.footerPadding,
            }),
          ]}
        >
          {renderText(cta, {
            size: size.cta,
            weight: 'semibold',
            color: colors.ink,
            minScale: 0.7,
          })}
          <Spacer minLength={0} />
          {isSmall ? null : renderMark()}
        </HStack>
      </VStack>
    );
  };

  const getStampColor = (todo: WidgetTodoProps) => {
    if (!isAccented) {
      return todo.color;
    }
    return todo.completed ? '#FFFFFF57' : '#FFFFFFD9';
  };

  const renderStamp = (todo: WidgetTodoProps) => (
    <ZStack modifiers={[frame({ width: 24, height: 24 }), accessibilityHidden()]}>
      <Image
        systemName={todo.completed ? 'seal.fill' : 'seal'}
        size={20}
        color={getStampColor(todo)}
      />
      {todo.completed ? (
        <Image
          systemName="checkmark"
          color={isAccented ? '#FFFFFF' : todo.checkColor}
          modifiers={[font({ size: 10, weight: 'bold' })]}
        />
      ) : null}
    </ZStack>
  );

  const renderTodoRow = (todo: WidgetTodoProps, key: number, titleLines: number) => {
    const title = renderText(todo.title, {
      size: isLarge ? 15 : 14,
      weight: todo.completed ? 'medium' : 'semibold',
      color: todo.completed ? colors.muted : colors.ink,
      lines: titleLines,
    });
    return (
      <Link key={key} destination={todo.destination}>
        <HStack
          spacing={10}
          modifiers={[
            frame(isLarge ? { minHeight: 34, maxHeight: 44 } : { minHeight: 38, maxHeight: 52 }),
          ]}
        >
          {renderStamp(todo)}
          {isLarge ? (
            title
          ) : (
            <VStack alignment="leading" spacing={1}>
              {title}
              {todo.timeLabel ? renderTime(todo.timeLabel, 12) : null}
            </VStack>
          )}
          <Spacer minLength={0} />
          {isLarge && todo.timeLabel ? renderTime(todo.timeLabel, 13) : null}
        </HStack>
      </Link>
    );
  };

  const renderToday = ({ remaining, todos }: TodayWidgetProps) => {
    const remainingTodos = todos.filter((todo) => !todo.completed);
    // 배열 구조 분해는 바깥 도우미 함수를 부르는 코드로 바뀌어 위젯에서 쓰지 못한다
    const nextTodo = remainingTodos.at(0);
    const countLength = remaining.count.length;

    const renderWord = (text: string, size: number) =>
      text
        ? renderText(text, {
            size,
            weight: 'bold',
            color: colors.onHero,
            minScale: 0.6,
            isAccessibilityHidden: true,
          })
        : null;
    const renderCount = (size: number) => (
      <Text
        modifiers={[
          font({ size, weight: 'bold' }),
          foregroundStyle(colors.onHero),
          lineLimit(1),
          layoutPriority(1),
        ]}
      >
        {remaining.count}
      </Text>
    );
    const countLabel = [accessibilityElement('ignore'), accessibilityLabel(remaining.label)];
    const renderCountLine = (size: number, wordSize: number) => (
      <HStack alignment="lastTextBaseline" spacing={3} modifiers={countLabel}>
        {renderWord(remaining.lead, wordSize)}
        {renderCount(size)}
        {renderWord(remaining.tail, wordSize)}
      </HStack>
    );

    if (isSmall) {
      // 가장 좁은 작은 위젯(141pt)에서도 숫자와 낱말이 한 줄에 놓이는 크기
      const smallCount = { 1: { size: 46, wordSize: 18 }, 2: { size: 40, wordSize: 16 } }[
        countLength
      ] ?? { size: 28, wordSize: 14 };
      return (
        <VStack alignment="leading" spacing={0} modifiers={homeModifiers}>
          {renderTopPlate(
            undefined,
            <VStack
              alignment="leading"
              spacing={-6}
              modifiers={[padding({ top: 8, leading: 16, trailing: 14, bottom: waveHeight / 2 })]}
            >
              {renderCountLine(smallCount.size, smallCount.wordSize)}
              {renderCat(56, 'bottomTrailing')}
            </VStack>,
          )}
          <VStack
            alignment="leading"
            spacing={1}
            modifiers={[padding({ leading: 16, trailing: 14, top: 13, bottom: 13 })]}
          >
            {nextTodo
              ? renderText(nextTodo.title, { size: 14, weight: 'semibold', color: colors.ink })
              : null}
            {nextTodo?.timeLabel ? renderTime(nextTodo.timeLabel, 12) : null}
          </VStack>
        </VStack>
      );
    }

    if (isLarge) {
      const isLongCount = countLength > 2;
      return (
        <VStack spacing={0} modifiers={homeModifiers}>
          {renderLargePlate(
            112,
            isLongCount ? (
              <VStack alignment="leading" spacing={-4} modifiers={countLabel}>
                {renderWord(remaining.lead, 18)}
                {renderCount(44)}
                {renderWord(remaining.tail, 18)}
              </VStack>
            ) : (
              renderCountLine(52, 20)
            ),
            renderAddButton(32, true),
          )}
          <VStack
            alignment="leading"
            spacing={0}
            modifiers={[padding({ leading: 16, trailing: 18, top: 10, bottom: 8 })]}
          >
            {todos.slice(0, 5).map((todo, index) => renderTodoRow(todo, index, 1))}
            <Spacer minLength={0} />
          </VStack>
        </VStack>
      );
    }

    return (
      <HStack spacing={0} modifiers={homeModifiers}>
        {renderSidePlate(
          <VStack
            alignment="leading"
            spacing={0}
            modifiers={[padding({ top: 6, leading: 16, trailing: 12, bottom: 8 })]}
          >
            {renderWord(remaining.lead, 17)}
            <HStack spacing={0} modifiers={[frame({ height: 46 })]}>
              <VStack modifiers={countLabel}>{renderCount(countLength > 2 ? 23 : 46)}</VStack>
              <Spacer minLength={0} />
              {renderAddButton(30, true)}
            </HStack>
            {renderWord(remaining.tail, 17)}
            {renderCat(66, 'bottomLeading')}
          </VStack>,
        )}
        <VStack
          alignment="leading"
          spacing={0}
          modifiers={[
            padding({ leading: 16, trailing: 14, vertical: 6 }),
            frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'leading' }),
          ]}
        >
          {remainingTodos
            .slice(0, 3)
            .map((todo, index) => renderTodoRow(todo, index, remainingTodos.length < 3 ? 2 : 1))}
        </VStack>
      </HStack>
    );
  };

  const renderCalendar = (calendar: CalendarWidgetProps) => {
    const isSixWeeks = calendar.weeks.length > 5;
    // 줄 높이는 위젯 높이에서 판과 요일 줄을 뺀 나머지를 줄 수로 나눈 값보다 작다
    const getDaySize = () => {
      if (isSmall) {
        return { band: isSixWeeks ? 12 : 15, font: 11, weekdayFont: 11, text: 10 };
      }
      return isLarge
        ? { band: isSixWeeks ? 18 : 28, font: 15, weekdayFont: 12, text: 18 }
        : { band: isSixWeeks ? 15 : 20, font: 13, weekdayFont: 11, text: 14 };
    };
    const daySize = getDaySize();

    const renderDayNumber = (day: CalendarWidgetDay) => {
      if (day.tone === 'outside') {
        return null;
      }
      const toneStyle = {
        complete: { color: colors.bandInk, weight: 'semibold' as const },
        remaining: { color: colors.ink, weight: 'bold' as const },
        plain: { color: colors.muted, weight: 'medium' as const },
      }[day.tone];
      const style = day.isToday ? { color: colors.onHero, weight: 'bold' as const } : toneStyle;
      return (
        <Text
          modifiers={[
            font({ size: daySize.font, weight: style.weight }),
            foregroundStyle(style.color),
            monospacedDigit(),
            lineLimit(1),
            frame({ height: daySize.text }),
          ]}
        >
          {day.dayLabel}
        </Text>
      );
    };

    /** 이웃한 날과 이으면 칸 끝까지, 아니면 숫자 둘레의 둥근 끝까지 채운다. 두 반쪽은 겹치지 않는다 */
    const renderBand = (day: CalendarWidgetDay) => {
      if (day.tone !== 'complete') {
        return null;
      }
      const radius = daySize.band / 2;
      return (
        <HStack spacing={0} modifiers={[frame({ height: daySize.band })]}>
          {day.joinsPrevious ? (
            <Rectangle modifiers={[foregroundStyle(colors.band)]} />
          ) : (
            <HStack spacing={0}>
              <Spacer minLength={0} />
              <UnevenRoundedRectangle
                topLeadingRadius={radius}
                bottomLeadingRadius={radius}
                modifiers={[foregroundStyle(colors.band), frame({ width: radius })]}
              />
            </HStack>
          )}
          {day.joinsNext ? (
            <Rectangle modifiers={[foregroundStyle(colors.band)]} />
          ) : (
            <HStack spacing={0}>
              <UnevenRoundedRectangle
                topTrailingRadius={radius}
                bottomTrailingRadius={radius}
                modifiers={[foregroundStyle(colors.band), frame({ width: radius })]}
              />
              <Spacer minLength={0} />
            </HStack>
          )}
        </HStack>
      );
    };

    const renderDay = (day: CalendarWidgetDay) => (
      <ZStack key={day.date} modifiers={[frame({ maxWidth: Infinity, maxHeight: Infinity })]}>
        {renderBand(day)}
        {day.isToday ? (
          <Circle
            modifiers={[
              foregroundStyle(colors.today),
              frame({ width: daySize.band + 2, height: daySize.band + 2 }),
            ]}
          />
        ) : null}
        {renderDayNumber(day)}
      </ZStack>
    );

    const grid = (
      <VStack spacing={0}>
        <HStack spacing={0} modifiers={[accessibilityHidden()]}>
          {calendar.weekdayLabels.map((label, index) => (
            <Text
              key={index}
              modifiers={[
                font({ size: daySize.weekdayFont, weight: 'medium' }),
                foregroundStyle(colors.muted),
                lineLimit(1),
                frame({ maxWidth: Infinity }),
              ]}
            >
              {label}
            </Text>
          ))}
        </HStack>
        {calendar.weeks.map((week, index) => (
          <HStack key={index} spacing={0}>
            {week.map((day) => renderDay(day))}
          </HStack>
        ))}
      </VStack>
    );

    const renderPlateText = (text: string, size: number, weight: 'bold' | 'semibold') =>
      renderText(text, { size, weight, color: colors.onHero, minScale: 0.6 });

    const renderCompleteDays = (size: number) =>
      calendar.completeDays ? (
        <HStack
          spacing={4}
          modifiers={[
            padding({ horizontal: size * 0.5, vertical: size * 0.2 }),
            background(colors.heroPill),
            cornerRadius(size),
            accessibilityElement('ignore'),
            accessibilityLabel(calendar.completeDays.label),
            fixedSize(),
          ]}
        >
          {renderYarn(size)}
          {renderText(calendar.completeDays.count, {
            size: size * 0.85,
            weight: 'bold',
            color: colors.onHeroPill,
          })}
        </HStack>
      ) : null;

    if (isSmall) {
      // 지난 값에는 ＋가 없다. 오늘 표시가 빠진 달력이라 앱을 열게 한다
      const isStale = addTodo == null;
      return (
        <VStack spacing={0} modifiers={homeModifiers}>
          {renderTopPlate(
            44,
            <HStack
              spacing={8}
              modifiers={[padding({ leading: 16, trailing: 12 }), frame({ height: 44 })]}
            >
              {renderPlateText(calendar.monthLabel, 17, 'bold')}
              <Spacer minLength={0} />
              {isStale
                ? renderPlateText(calendar.footnote, 13, 'semibold')
                : renderCompleteDays(16)}
            </HStack>,
          )}
          <VStack spacing={0} modifiers={[padding({ horizontal: 14, top: 9, bottom: 10 })]}>
            {grid}
          </VStack>
        </VStack>
      );
    }

    if (isLarge) {
      const summary = calendar.streakLabel
        ? `${calendar.summary} · ${calendar.streakLabel}`
        : calendar.summary;
      return (
        <VStack spacing={0} modifiers={homeModifiers}>
          {renderLargePlate(
            104,
            <VStack alignment="leading" spacing={0} modifiers={[layoutPriority(1)]}>
              {renderPlateText(calendar.longMonthLabel, 34, 'bold')}
              {renderPlateText(summary, 15, 'semibold')}
            </VStack>,
            renderCompleteDays(18),
          )}
          <VStack spacing={0} modifiers={[padding({ horizontal: 14, top: 12, bottom: 6 })]}>
            {grid}
          </VStack>
          <Rectangle
            modifiers={[
              foregroundStyle(colors.line),
              frame({ height: 1 }),
              padding({ horizontal: 16 }),
            ]}
          />
          <HStack
            spacing={10}
            modifiers={[frame({ height: 46 }), padding({ horizontal: 16, bottom: 4 })]}
          >
            {calendar.nextTodo
              ? renderTodoRow(calendar.nextTodo, 0, 1)
              : renderText(calendar.footnote, {
                  size: 14,
                  weight: 'semibold',
                  color: colors.muted,
                })}
            <Spacer minLength={0} />
            {renderAddButton(32, false)}
          </HStack>
        </VStack>
      );
    }

    return (
      <HStack spacing={0} modifiers={homeModifiers}>
        {renderSidePlate(
          <VStack
            alignment="leading"
            spacing={0}
            modifiers={[padding({ top: 10, leading: 16, trailing: 8, bottom: 8 })]}
          >
            {renderPlateText(calendar.monthLabel, 34, 'bold')}
            {renderPlateText(calendar.summary, 15, 'semibold')}
            {calendar.streakLabel ? renderPlateText(calendar.streakLabel, 13, 'semibold') : null}
            {renderCat(56, 'bottomLeading')}
          </VStack>,
        )}
        <VStack spacing={0} modifiers={[padding({ horizontal: 14, vertical: 13 })]}>
          {grid}
        </VStack>
      </HStack>
    );
  };

  const renderYear = (year: YearWidgetProps) => {
    const renderCount = (size: number) =>
      renderText(year.countLabel, {
        size,
        weight: 'bold',
        color: colors.onHero,
        minScale: 0.6,
      });

    if (isSmall) {
      return (
        <VStack alignment="leading" spacing={0} modifiers={homeModifiers}>
          {renderTopPlate(
            undefined,
            <VStack
              alignment="leading"
              spacing={-4}
              modifiers={[padding({ top: 9, leading: 16, trailing: 14, bottom: waveHeight / 2 })]}
            >
              {renderCount(42)}
              {renderCat(56, 'bottomTrailing')}
            </VStack>,
          )}
          <HStack
            spacing={6}
            modifiers={[padding({ leading: 16, trailing: 14, top: 11, bottom: 11 })]}
          >
            {renderYarn(20)}
            {renderText(year.caption, {
              size: 14,
              weight: 'semibold',
              color: colors.ink,
              minScale: 0.8,
            })}
            <Spacer minLength={0} />
          </HStack>
        </VStack>
      );
    }

    const dotColors = {
      past: colors.dotPast,
      upcoming: colors.dotUpcoming,
      complete: colors.dotComplete,
      today: colors.dotToday,
    };
    const renderMonth = (month: YearWidgetProps['months'][number], key: number) => (
      <VStack
        key={key}
        alignment="leading"
        spacing={2}
        modifiers={[frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'topLeading' })]}
      >
        {renderText(month.label, {
          size: 11,
          weight: month.isCurrent ? 'bold' : 'semibold',
          color: month.isCurrent ? colors.bandInk : colors.muted,
        })}
        <ZStack modifiers={[accessibilityHidden()]}>
          {month.dots.map(({ tone, uri }) => (
            <Image
              key={tone}
              uiImage={uri}
              color={dotColors[tone]}
              modifiers={[
                resizable(),
                renderingMode('template'),
                aspectRatio({ contentMode: 'fit' }),
              ]}
            />
          ))}
        </ZStack>
      </VStack>
    );
    const renderMonths = (columnCount: number, gap: { row: number; column: number }) => {
      const months = isLarge
        ? year.months
        : year.months.slice(year.recentMonthIndex, year.recentMonthIndex + 6);
      return (
        <VStack spacing={gap.row}>
          {Array.from({ length: Math.ceil(months.length / columnCount) }, (_, row) => (
            <HStack key={row} spacing={gap.column}>
              {months.slice(row * columnCount, (row + 1) * columnCount).map(renderMonth)}
            </HStack>
          ))}
        </VStack>
      );
    };

    if (isLarge) {
      return (
        <VStack spacing={0} modifiers={homeModifiers}>
          {renderLargePlate(
            104,
            <VStack alignment="leading" spacing={0}>
              {renderCount(34)}
              {renderText(year.caption, { size: 15, weight: 'semibold', color: colors.onHero })}
            </VStack>,
            null,
          )}
          <VStack spacing={0} modifiers={[padding({ horizontal: 16, top: 16, bottom: 14 })]}>
            {renderMonths(4, { row: 8, column: 16 })}
          </VStack>
        </VStack>
      );
    }

    return (
      <HStack spacing={0} modifiers={homeModifiers}>
        {renderSidePlate(
          <VStack
            alignment="leading"
            spacing={0}
            modifiers={[padding({ top: 12, leading: 16, trailing: 10, bottom: 8 })]}
          >
            {renderCount(31)}
            {renderText(year.caption, {
              size: 14,
              weight: 'semibold',
              color: colors.onHero,
              lines: 2,
            })}
            {renderCat(60, 'bottomLeading')}
          </VStack>,
        )}
        <VStack
          spacing={0}
          modifiers={[padding({ leading: 16, trailing: 14, top: 13, bottom: 12 })]}
        >
          {renderMonths(3, { row: 6, column: 14 })}
        </VStack>
      </HStack>
    );
  };

  /** 잠금 화면의 동그라미: 남은 수를 끝낸 만큼 찬 고리로 두른다 */
  const renderCircular = () => {
    if (notice || props.kind !== 'today') {
      const symbols = {
        allDone: 'checkmark',
        empty: 'plus',
        loggedOut: 'arrow.right',
        stale: 'arrow.right',
      } as const;
      return (
        <ZStack modifiers={lockScreenModifiers}>
          <AccessoryWidgetBackground />
          <VStack spacing={2}>
            <Image
              systemName={symbols[notice?.kind ?? 'stale']}
              modifiers={[font({ size: 20, weight: 'bold' })]}
            />
            {renderText(notice?.short ?? '', { size: 11, weight: 'semibold', minScale: 0.7 })}
          </VStack>
        </ZStack>
      );
    }
    return (
      <ZStack
        modifiers={[
          ...lockScreenModifiers,
          accessibilityElement('ignore'),
          accessibilityLabel(props.remaining.label),
        ]}
      >
        <Gauge
          value={props.completedCount}
          max={props.totalCount}
          modifiers={[gaugeStyle('circularCapacity')]}
        />
        <VStack spacing={-3}>
          {renderText(props.remaining.count, { size: 22, weight: 'bold', minScale: 0.6 })}
          {renderText(props.remaining.short, { size: 10, weight: 'semibold', minScale: 0.7 })}
        </VStack>
      </ZStack>
    );
  };

  const renderWeek = ({ summary, weekdayLabels, thisWeek }: CalendarWidgetProps) => (
    <VStack alignment="leading" spacing={4} modifiers={lockScreenModifiers}>
      {renderText(summary, { size: 14, weight: 'bold' })}
      <HStack spacing={0}>
        {thisWeek.map((day, index) => (
          <VStack key={day.date} spacing={1} modifiers={[frame({ maxWidth: Infinity })]}>
            {renderText(weekdayLabels[index] ?? '', { size: 10, weight: 'medium' })}
            <ZStack modifiers={[frame({ width: 20, height: 20 })]}>
              {day.tone === 'complete' ? <AccessoryWidgetBackground /> : null}
              {day.isToday ? (
                <Image systemName="circle" modifiers={[font({ size: 19, weight: 'medium' })]} />
              ) : null}
              {renderText(day.dayLabel, { size: 11, weight: day.isToday ? 'bold' : 'medium' })}
            </ZStack>
          </VStack>
        ))}
      </HStack>
    </VStack>
  );

  const renderRectangular = () => {
    if (props.kind === 'calendar' && !notice) {
      return renderWeek(props);
    }
    const nextTodo =
      props.kind === 'today' ? props.todos.find((todo) => !todo.completed) : undefined;
    return (
      <HStack spacing={0} modifiers={lockScreenModifiers}>
        {notice || !nextTodo ? (
          <VStack alignment="leading" spacing={1}>
            {renderText(notice?.title ?? '', { size: 16, weight: 'bold' })}
            {renderText(notice?.cta ?? '', { size: 14, weight: 'medium' })}
          </VStack>
        ) : (
          <VStack alignment="leading" spacing={1} modifiers={[privacySensitive()]}>
            {nextTodo.timeLabel
              ? renderText(nextTodo.timeLabel, { size: 14, weight: 'medium' })
              : null}
            {renderText(nextTodo.title, {
              size: 16,
              weight: 'bold',
              lines: nextTodo.timeLabel ? 1 : 2,
            })}
          </VStack>
        )}
        <Spacer minLength={0} />
      </HStack>
    );
  };

  /** 시계 위 한 줄. 시스템이 글꼴과 색을 정한다 */
  const renderInline = () => {
    const nextTodo =
      props.kind === 'today' ? props.todos.find((todo) => !todo.completed) : undefined;
    const text = notice?.title ?? [nextTodo?.timeLabel, nextTodo?.title].filter(Boolean).join(' ');
    return (
      <Text markdownEnabled={!hasSynced} modifiers={[...openAppModifiers, privacySensitive()]}>
        {text}
      </Text>
    );
  };

  if (environment.widgetFamily === 'accessoryCircular') {
    return renderCircular();
  }
  if (environment.widgetFamily === 'accessoryRectangular') {
    return renderRectangular();
  }
  if (environment.widgetFamily === 'accessoryInline') {
    return renderInline();
  }
  if (props.kind == null) {
    return renderNotice(unsyncedNotice);
  }
  if (props.notice) {
    return renderNotice(props.notice);
  }
  if (props.kind === 'calendar') {
    return renderCalendar(props);
  }
  return props.kind === 'year' ? renderYear(props) : renderToday(props);
}

export const AIDO_WIDGETS = {
  today: createWidget<TodayWidgetProps>('AidoTodayList', AidoWidgetLayout),
  calendar: createWidget<CalendarWidgetProps>('AidoCalendar', AidoWidgetLayout),
  year: createWidget<YearWidgetProps>('AidoYear', AidoWidgetLayout),
};
