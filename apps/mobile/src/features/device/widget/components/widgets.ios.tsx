import {
  Capsule,
  Circle,
  Ellipse,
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
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  offset,
  padding,
  resizable,
  rotationEffect,
  widgetAccentedRenderingMode,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { ReactElement } from 'react';

import {
  toRegisteredCalendarWidgetProps,
  toRegisteredWidgetProps,
} from '../apis/widget-initial-props.mapper';
import type {
  CalendarWidgetDay,
  CalendarWidgetProps,
} from '../schemas/calendar-widget-props-payload.schema';
import type { WidgetProps, WidgetTodoProps } from '../schemas/widget-props-payload.schema';
import { getRegisteredWidgetCopy } from '../utils/widget-initial-copy.view-model';

// 위젯 함수는 문자열로 옮겨져 바깥 상수와 함수를 읽지 못한다. 두 위젯이 색과 조각을 함께 쓰려고 한 함수로 그린다
function AidoWidgetLayout(
  props: WidgetProps | CalendarWidgetProps,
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
        heroButton: '#FFFFFF42',
        onHeroButton: '#FFFFFF',
        heroPill: '#FFFFFF42',
        onHeroPill: '#FFFFFF',
        brand: '#FFFFFF57',
      }
    : fullColors;

  const waveHeight = 8;
  const mediumPlateWidth = 116;
  const rootModifiers = [
    frame({ maxWidth: Infinity, maxHeight: Infinity }),
    containerBackground(colors.paper, 'widget'),
    ...(props.openAppUrl ? [widgetURL(props.openAppUrl)] : []),
  ];

  const renderLink = (destination: string | undefined, children: ReactElement) =>
    destination || props.openAppUrl ? (
      <Link destination={destination ?? props.openAppUrl ?? ''}>{children}</Link>
    ) : (
      children
    );

  /** 첫 동기화 전 문구는 번들 Localizable.strings의 키라 markdown으로 시스템 언어 문구를 얻는다 */
  const renderNoticeText = (
    text: string,
    style: { size: number; color: string; weight: 'bold' | 'semibold' },
  ) => (
    <Text
      markdownEnabled={props.localizeStateCopy}
      modifiers={[
        font({ size: style.size, weight: style.weight }),
        foregroundStyle(style.color),
        lineLimit(2),
        minimumScaleFactor(0.7),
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

  const renderCat = (height: number) =>
    props.catImageUri ? (
      <Image
        uiImage={props.catImageUri}
        modifiers={[
          resizable(),
          widgetAccentedRenderingMode('desaturated'),
          aspectRatio({ contentMode: 'fit' }),
          frame({ height }),
          accessibilityHidden(),
        ]}
      />
    ) : null;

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
    props.addTodoUrl
      ? renderLink(
          props.addTodoUrl,
          <ZStack
            modifiers={[
              frame({ width: size, height: size }),
              accessibilityElement('ignore'),
              accessibilityLabel(props.addTodoLabel ?? props.stateCta),
            ]}
          >
            <Circle modifiers={[foregroundStyle(isOnPlate ? colors.heroButton : colors.fill)]} />
            <Image
              systemName="plus"
              color={isOnPlate ? colors.onHeroButton : colors.bandInk}
              modifiers={[font({ size: size * 0.5, weight: 'bold' })]}
            />
          </ZStack>,
        )
      : null;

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
          color={isAccented ? '#FFFFFF' : (todo.checkColor ?? '#FFFFFF')}
          modifiers={[font({ size: 10, weight: 'bold' })]}
        />
      ) : null}
    </ZStack>
  );

  const renderTodoRow = (todo: WidgetTodoProps, key: number) => {
    const title = (
      <Text
        modifiers={[
          font({ size: isLarge ? 15 : 14, weight: todo.completed ? 'medium' : 'semibold' }),
          foregroundStyle(todo.completed ? colors.muted : colors.ink),
          lineLimit(1),
        ]}
      >
        {todo.title}
      </Text>
    );
    const time = todo.timeLabel ? (
      <Text
        modifiers={[
          font({ size: 12, weight: 'medium' }),
          foregroundStyle(colors.muted),
          monospacedDigit(),
          lineLimit(1),
        ]}
      >
        {todo.timeLabel}
      </Text>
    ) : null;
    return (
      <HStack
        key={key}
        spacing={0}
        modifiers={[frame({ minHeight: isLarge ? 34 : 38, maxHeight: 44 })]}
      >
        {renderLink(
          todo.destination,
          <HStack spacing={10}>
            {renderStamp(todo)}
            {isLarge ? (
              title
            ) : (
              <VStack alignment="leading" spacing={1}>
                {title}
                {time}
              </VStack>
            )}
            <Spacer minLength={0} />
            {isLarge ? time : null}
          </HStack>,
        )}
      </HStack>
    );
  };

  const renderToday = (today: WidgetProps) => {
    const isNotice = today.state !== 'data' || today.isComplete;
    const isAllDone = today.state === 'data' && today.isComplete;
    const noticeTitle = isAllDone ? today.allDoneLabel : today.stateTitle;
    const noticeCta = isAllDone ? (today.allDoneCta ?? '') : today.stateCta;
    // 업데이트하고 첫 동기화 전에는 1.19.0이 남긴 props라 남은 수의 문구가 없다
    const remainingCount = `${Math.max(0, today.totalTodos - today.completedTodos)}`;
    const remaining = today.remaining ?? {
      lead: '',
      count: remainingCount,
      tail: '',
      label: `${today.progressTitle} ${remainingCount}`,
    };
    const remainingTodos = today.topTodos.filter((todo) => !todo.completed);
    const nextTodo = remainingTodos[0];

    const renderSideWord = (text: string, size: number) =>
      text ? (
        <Text
          modifiers={[
            font({ size, weight: 'bold' }),
            foregroundStyle(colors.onHero),
            lineLimit(1),
            minimumScaleFactor(0.6),
          ]}
        >
          {text}
        </Text>
      ) : null;
    const renderCount = (size: number, sideSize: number) => {
      const count = (
        <Text
          modifiers={[
            font({ size: remaining.count.length > 2 ? size * 0.66 : size, weight: 'bold' }),
            foregroundStyle(colors.onHero),
            monospacedDigit(),
            lineLimit(1),
          ]}
        >
          {remaining.count}
        </Text>
      );
      const label = [accessibilityElement('ignore'), accessibilityLabel(remaining.label)];
      if (!isSmall && !isLarge) {
        return (
          <VStack alignment="leading" spacing={0} modifiers={label}>
            {renderSideWord(remaining.lead, sideSize)}
            {count}
            {renderSideWord(remaining.tail, sideSize)}
          </VStack>
        );
      }
      return (
        <HStack alignment="lastTextBaseline" spacing={3} modifiers={label}>
          {renderSideWord(remaining.lead, sideSize)}
          {count}
          {renderSideWord(remaining.tail, sideSize)}
        </HStack>
      );
    };
    /** 할 일이 없을 때의 한마디. 다 했으면 실타래, 비었으면 ＋ */
    const renderNoticeAction = (yarnSize: number) => (
      <VStack
        spacing={9}
        modifiers={[
          padding({ horizontal: 16 }),
          frame({ maxWidth: Infinity, maxHeight: Infinity }),
        ]}
      >
        {isAllDone ? renderYarn(yarnSize) : null}
        {renderNoticeText(noticeCta, { size: 15, color: colors.muted, weight: 'semibold' })}
        {today.state === 'empty' ? renderAddButton(32, false) : null}
      </VStack>
    );

    if (isSmall) {
      return (
        <VStack alignment="leading" spacing={0} modifiers={rootModifiers}>
          <ZStack alignment="topLeading">
            <Rectangle modifiers={[foregroundStyle(colors.hero)]} />
            <HStack
              spacing={0}
              modifiers={[padding({ top: isNotice ? 14 : 8, leading: 16, trailing: 12 })]}
            >
              {isNotice
                ? renderNoticeText(noticeTitle, { size: 19, color: colors.onHero, weight: 'bold' })
                : renderCount(46, 18)}
              <Spacer minLength={0} />
            </HStack>
            <VStack spacing={0} modifiers={[padding({ trailing: 12, bottom: waveHeight / 2 })]}>
              <Spacer minLength={0} />
              <HStack spacing={0}>
                <Spacer minLength={0} />
                {renderCat(42)}
              </HStack>
            </VStack>
          </ZStack>
          {renderWave(6, false)}
          <VStack
            alignment="leading"
            spacing={1}
            modifiers={[padding({ leading: 16, trailing: 14, top: 9, bottom: 13 })]}
          >
            {isNotice ? (
              renderNoticeText(noticeCta, { size: 14, color: colors.ink, weight: 'semibold' })
            ) : (
              <Text
                modifiers={[
                  font({ size: 14, weight: 'semibold' }),
                  foregroundStyle(colors.ink),
                  lineLimit(1),
                ]}
              >
                {nextTodo?.title ?? today.progressTitle}
              </Text>
            )}
            {!isNotice && nextTodo?.timeLabel ? (
              <Text
                modifiers={[
                  font({ size: 12, weight: 'medium' }),
                  foregroundStyle(colors.muted),
                  monospacedDigit(),
                  lineLimit(1),
                ]}
              >
                {nextTodo.timeLabel}
              </Text>
            ) : null}
          </VStack>
        </VStack>
      );
    }

    if (!isLarge) {
      return (
        <HStack spacing={0} modifiers={rootModifiers}>
          <ZStack alignment="topLeading" modifiers={[frame({ width: mediumPlateWidth })]}>
            <Rectangle modifiers={[foregroundStyle(colors.hero)]} />
            <VStack
              alignment="leading"
              spacing={0}
              modifiers={[padding({ top: isNotice ? 14 : 8, leading: 16, trailing: 10 })]}
            >
              {isNotice
                ? renderNoticeText(noticeTitle, { size: 19, color: colors.onHero, weight: 'bold' })
                : renderCount(46, 17)}
            </VStack>
            <VStack
              alignment="leading"
              spacing={0}
              modifiers={[padding({ leading: 16, trailing: 12, top: 14, bottom: 8 })]}
            >
              <HStack spacing={0}>
                <Spacer minLength={0} />
                {isNotice ? null : renderAddButton(30, true)}
              </HStack>
              <Spacer minLength={0} />
              {renderCat(54)}
            </VStack>
          </ZStack>
          {renderWave(6, true)}
          {isNotice ? (
            renderNoticeAction(60)
          ) : (
            <VStack
              alignment="leading"
              spacing={0}
              modifiers={[
                padding({ leading: 16, trailing: 14 }),
                frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: 'leading' }),
              ]}
            >
              {remainingTodos.slice(0, 3).map((todo, index) => renderTodoRow(todo, index))}
            </VStack>
          )}
        </HStack>
      );
    }

    return (
      <VStack spacing={0} modifiers={rootModifiers}>
        <ZStack modifiers={[frame({ height: 112 })]}>
          <Rectangle modifiers={[foregroundStyle(colors.hero)]} />
          <HStack spacing={12} modifiers={[padding({ leading: 16, trailing: 16 })]}>
            {isNotice
              ? renderNoticeText(noticeTitle, { size: 24, color: colors.onHero, weight: 'bold' })
              : renderCount(52, 20)}
            <Spacer minLength={0} />
            <VStack spacing={0} modifiers={[padding({ bottom: waveHeight / 2 })]}>
              <Spacer minLength={0} />
              {renderCat(78)}
            </VStack>
            {today.state === 'data' ? (
              <VStack spacing={0} modifiers={[padding({ top: 16 })]}>
                {renderAddButton(32, true)}
                <Spacer minLength={0} />
              </VStack>
            ) : null}
          </HStack>
        </ZStack>
        {renderWave(12, false)}
        {isNotice ? (
          renderNoticeAction(96)
        ) : (
          <VStack
            alignment="leading"
            spacing={0}
            modifiers={[padding({ leading: 16, trailing: 18, top: 10, bottom: 8 })]}
          >
            {today.topTodos.slice(0, 5).map((todo, index) => renderTodoRow(todo, index))}
            <Spacer minLength={0} />
          </VStack>
        )}
      </VStack>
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
        ? { band: isSixWeeks ? 23 : 28, font: 15, weekdayFont: 12, text: 18 }
        : { band: isSixWeeks ? 16 : 20, font: 13, weekdayFont: 11, text: 14 };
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

    const renderPlateText = (
      text: string | undefined,
      style: { size: number; weight: 'bold' | 'semibold' },
    ) =>
      text ? (
        <Text
          markdownEnabled={calendar.localizeStateCopy}
          modifiers={[
            font({ size: style.size, weight: style.weight }),
            foregroundStyle(colors.onHero),
            lineLimit(1),
            minimumScaleFactor(0.6),
          ]}
        >
          {text}
        </Text>
      ) : null;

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
          ]}
        >
          {renderYarn(size)}
          <Text
            modifiers={[
              font({ size: size * 0.85, weight: 'bold' }),
              foregroundStyle(colors.onHeroPill),
              monospacedDigit(),
              lineLimit(1),
            ]}
          >
            {calendar.completeDays.count}
          </Text>
        </HStack>
      ) : null;

    if (calendar.weeks.length === 0) {
      return (
        <VStack alignment="leading" spacing={0} modifiers={rootModifiers}>
          <ZStack alignment="topLeading">
            <Rectangle modifiers={[foregroundStyle(colors.hero)]} />
            <HStack spacing={0} modifiers={[padding({ top: 14, horizontal: 16 })]}>
              {renderNoticeText(calendar.stateTitle, {
                size: 19,
                color: colors.onHero,
                weight: 'bold',
              })}
              <Spacer minLength={0} />
            </HStack>
          </ZStack>
          {renderWave(isSmall ? 6 : 12, false)}
          <HStack spacing={0} modifiers={[padding({ horizontal: 16, top: 11, bottom: 15 })]}>
            {renderNoticeText(calendar.stateCta, {
              size: 14,
              color: colors.ink,
              weight: 'semibold',
            })}
            <Spacer minLength={0} />
          </HStack>
        </VStack>
      );
    }

    if (isSmall) {
      const isCurrent = calendar.state === 'data' || calendar.state === 'empty';
      return (
        <VStack spacing={0} modifiers={rootModifiers}>
          <ZStack modifiers={[frame({ height: 44 })]}>
            <Rectangle modifiers={[foregroundStyle(colors.hero)]} />
            <HStack spacing={8} modifiers={[padding({ leading: 16, trailing: 12 })]}>
              {renderPlateText(calendar.monthLabel, { size: 17, weight: 'bold' })}
              <Spacer minLength={0} />
              {isCurrent
                ? renderCompleteDays(16)
                : renderPlateText(calendar.stateCta, { size: 13, weight: 'semibold' })}
            </HStack>
          </ZStack>
          {renderWave(6, false)}
          <VStack spacing={0} modifiers={[padding({ horizontal: 14, top: 7, bottom: 9 })]}>
            {grid}
          </VStack>
        </VStack>
      );
    }

    if (!isLarge) {
      return (
        <HStack spacing={0} modifiers={rootModifiers}>
          <ZStack alignment="topLeading" modifiers={[frame({ width: mediumPlateWidth })]}>
            <Rectangle modifiers={[foregroundStyle(colors.hero)]} />
            <VStack
              alignment="leading"
              spacing={1}
              modifiers={[padding({ top: 10, leading: 16, trailing: 8, bottom: 8 })]}
            >
              {renderPlateText(calendar.monthLabel, { size: 34, weight: 'bold' })}
              {renderPlateText(calendar.summary, { size: 15, weight: 'semibold' })}
              {renderPlateText(calendar.streakLabel, { size: 12, weight: 'semibold' })}
              <Spacer minLength={0} />
              {renderCat(48)}
            </VStack>
          </ZStack>
          {renderWave(6, true)}
          <VStack spacing={0} modifiers={[padding({ leading: 14, trailing: 14, vertical: 12 })]}>
            {grid}
          </VStack>
        </HStack>
      );
    }

    return (
      <VStack spacing={0} modifiers={rootModifiers}>
        <ZStack modifiers={[frame({ height: 104 })]}>
          <Rectangle modifiers={[foregroundStyle(colors.hero)]} />
          <HStack spacing={12} modifiers={[padding({ horizontal: 16 })]}>
            <VStack alignment="leading" spacing={1}>
              {renderPlateText(calendar.longMonthLabel, { size: 34, weight: 'bold' })}
              {renderPlateText(calendar.summary, { size: 16, weight: 'semibold' })}
              {renderPlateText(calendar.streakLabel, { size: 13, weight: 'semibold' })}
            </VStack>
            <Spacer minLength={0} />
            <VStack spacing={0} modifiers={[padding({ bottom: waveHeight / 2 })]}>
              <Spacer minLength={0} />
              {renderCat(70)}
            </VStack>
            <VStack spacing={0} modifiers={[padding({ top: 16 })]}>
              {renderCompleteDays(20)}
              <Spacer minLength={0} />
            </VStack>
          </HStack>
        </ZStack>
        {renderWave(12, false)}
        <VStack spacing={0} modifiers={[padding({ horizontal: 14, top: 10, bottom: 6 })]}>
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
            ? renderTodoRow(calendar.nextTodo, 0)
            : renderNoticeText(calendar.stateCta, {
                size: 14,
                color: colors.muted,
                weight: 'semibold',
              })}
          <Spacer minLength={0} />
          {renderAddButton(32, false)}
        </HStack>
      </VStack>
    );
  };

  return 'weeks' in props ? renderCalendar(props) : renderToday(props);
}

const aidoTodayListWidget = createWidget<WidgetProps>(
  'AidoTodayList',
  AidoWidgetLayout,
  toRegisteredWidgetProps(getRegisteredWidgetCopy()),
);

const aidoCalendarWidget = createWidget<CalendarWidgetProps>(
  'AidoCalendar',
  AidoWidgetLayout,
  toRegisteredCalendarWidgetProps(getRegisteredWidgetCopy()),
);

export const AIDO_WIDGETS = [{ widget: aidoTodayListWidget }];
export const AIDO_CALENDAR_WIDGETS = [{ widget: aidoCalendarWidget }];
