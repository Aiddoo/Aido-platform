import { Box, Column, Image, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import {
  background,
  cornerRadius,
  fillMaxSize,
  openURL,
  padding,
  size,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';
import type { ComponentProps, ReactNode } from 'react';
import { PixelRatio } from 'react-native';

import type {
  AnyWidgetProps,
  CalendarWidgetDay,
  CalendarWidgetProps,
  TodayWidgetProps,
  WidgetTodoProps,
  YearDotTone,
  YearWidgetProps,
} from '../schemas/widget-props-payload.schema';

/** Android에는 timeline이 없어 며칠 치를 한 번에 넘기고, 위젯이 그릴 때 지금 것을 고른다 */
interface WidgetSnapshot<Props extends AnyWidgetProps = AnyWidgetProps> {
  /** 앱을 한 번도 열지 않았으면 없다 */
  entries?: { startsAt: number; props: Props }[];
  /** 위젯은 기기 글자 배율을 읽지 못해 앱이 값을 쓸 때 함께 넘긴다 */
  fontScale?: number;
}

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

// 위젯 함수는 문자열로 옮겨져 바깥 상수와 함수를 읽지 못한다. 세 위젯이 색과 조각을 함께 쓰려고 한 함수로 그린다
function AidoWidgetLayout(snapshot: WidgetSnapshot, environment: WidgetEnvironment) {
  'widget';

  const now = environment.date?.getTime() ?? 0;
  const entries = snapshot.entries ?? [];
  const props = (entries.findLast(({ startsAt }) => startsAt <= now) ?? entries.at(0))?.props;

  // Glance에는 남은 폭을 나누는 weight가 없어 자리를 모두 위젯 크기에서 계산한다
  const widget = environment.widgetSize ?? { width: 160, height: 160 };
  /** 옆에 판을 두면 남는 자리에 달력도 제목도 들어가지 않는 폭 */
  const isNarrow = widget.width < 290;
  /** 큰 모양이 읽히려면 필요한 높이는 위젯마다 다르다 */
  const getShape = (largeMinHeight: number) => {
    if (widget.width >= 250 && widget.height >= largeMinHeight) {
      return 'large';
    }
    return isNarrow ? 'small' : 'medium';
  };
  /** 한 줄짜리 자리. 고양이와 두 번째 정보를 뺀다 */
  const isLow = widget.height < 110;

  const isDark = environment.colorScheme === 'dark';
  // 값은 constants의 WIDGET_PALETTES·WIDGET_ON_HERO_COLORS와 같다
  const colors = {
    paper: isDark ? '#242322' : '#FFFFFF',
    ink: isDark ? '#F7F7F6' : '#1F1F1F',
    muted: isDark ? '#ADAAA6' : '#6B6965',
    hero: isDark ? '#D8451F' : '#FB5A31',
    today: isDark ? '#D8451F' : '#B8330F',
    band: isDark ? '#5B2D1E' : '#FFE1D6',
    bandInk: isDark ? '#FF9474' : '#B8330F',
    fill: isDark ? '#302E2D' : '#F1EFED',
    line: isDark ? '#3A3735' : '#EEECE9',
    dotComplete: '#FF6038',
    dotPast: isDark ? '#4A4643' : '#E3DFD9',
    dotUpcoming: isDark ? '#34312F' : '#F0EEEA',
    dotToday: '#DC451A',
    onHero: '#FFFFFF',
    onHeroButton: '#B8330F',
    onHeroPill: '#1F1F1F',
  };

  const waveHeight = 8;
  const mediumPlateWidth = 116;
  const catAspectRatio = 480 / 448;

  /** 글자 폭의 어림값. 글자 크기를 자리에 맞추고 옆 자리를 비우는 데 쓴다 */
  const getTextWidth = (text: string, fontSize: number) =>
    [...text].reduce((sum, letter) => {
      if (' :'.includes(letter)) {
        return sum + 0.26;
      }
      if ('fijlrtI.,·’'.includes(letter)) {
        return sum + 0.34;
      }
      return sum + (letter < '\u1100' ? 0.57 : 0.92);
    }, 0) * fontSize;

  // 자리를 dp로 재 두어 배율대로 커지면 판과 달력에서 글자가 잘린다. 할 일만 자리가 남는 만큼 키운다
  const fontScale = snapshot.fontScale ?? 1;
  const todoTextScale = Math.min(1.3, Math.max(1, fontScale));

  const minFontSize = 11;
  const getFittingFontSize = (text: string, maxWidth: number) =>
    // 어림값이 조금 모자라도 말줄임표가 생기지 않게 남긴다
    (maxWidth * 0.93) / Math.max(1, getTextWidth(text, 1));

  /** 가장 작은 글자로도 들어가지 않는 말은 줄이지 않고 뺀다 */
  const fits = (text: string, maxWidth: number) =>
    getFittingFontSize(text, maxWidth) >= minFontSize;

  const fitFontSize = (text: string, fontSize: number, maxWidth: number) =>
    Math.max(minFontSize, Math.min(fontSize, getFittingFontSize(text, maxWidth)));

  /** 한글은 글자마다 줄이 바뀐다. 낱말을 이어 붙여 띄어쓴 곳에서만 바뀌게 한다 */
  const keepWordsWhole = (text: string) =>
    text
      .split(' ')
      .map((word) => [...word].join('\u2060'))
      .join(' ');

  const renderAt = (
    key: string,
    area: Area,
    alignment: NonNullable<ComponentProps<typeof Box>['contentAlignment']>,
    children: ReactNode,
  ) => (
    <Box key={key} modifiers={[padding(Math.max(0, area.x), Math.max(0, area.y), 0, 0)]}>
      <Box contentAlignment={alignment} modifiers={[size(area.width, area.height)]}>
        {children}
      </Box>
    </Box>
  );

  /** 한 줄을 세로 가운데 선에 맞춘다. 칸이 위젯 밖으로 나가면 Glance가 줄여 가운데가 어긋나므로 안에서만 넓힌다 */
  const renderLine = (
    key: string,
    line: { x: number; middle: number; width: number },
    children: ReactNode,
  ) => {
    const halfHeight = Math.min(36, line.middle, widget.height - line.middle);
    return renderAt(
      key,
      { x: line.x, y: line.middle - halfHeight, width: line.width, height: halfHeight * 2 },
      'centerStart',
      children,
    );
  };

  const renderText = (
    text: string,
    style: {
      size: number;
      color: string;
      isBold?: boolean;
      isTodo?: boolean;
      maxLines?: number;
    },
  ) => (
    <Text
      color={style.color}
      maxLines={style.maxLines ?? 1}
      style={{
        fontSize: (style.size * (style.isTodo ? todoTextScale : 1)) / fontScale,
        fontWeight: style.isBold ? 'bold' : 'normal',
      }}
    >
      {text}
    </Text>
  );

  const renderDrawing = (
    name: string,
    drawing: { width: number; height: number; tint?: string; label?: string },
  ) => (
    <Image
      source={{ uri: `widget_${name}` }}
      {...(drawing.tint != null && { tint: drawing.tint })}
      {...(drawing.label != null && { contentDescription: drawing.label })}
      contentScale="fillBounds"
      modifiers={[size(drawing.width, drawing.height)]}
    />
  );

  /** 위에 놓인 주황 판. 높이는 물결의 가운데 선까지 잰다 */
  const renderTopPlate = (plateHeight: number) => (
    <Column key="plate">
      <Box
        modifiers={[size(widget.width, plateHeight - waveHeight / 2), background(colors.hero)]}
      />
      {renderDrawing(isNarrow ? 'wave_bottom' : 'wave_bottom_wide', {
        width: widget.width,
        height: waveHeight,
        tint: colors.hero,
      })}
    </Column>
  );

  const renderSidePlate = () => (
    <Row key="plate">
      <Box
        modifiers={[
          size(mediumPlateWidth - waveHeight / 2, widget.height),
          background(colors.hero),
        ]}
      />
      {renderDrawing('wave_end', {
        width: waveHeight,
        height: widget.height,
        tint: colors.hero,
      })}
    </Row>
  );

  /** 고양이를 아래 끝에 앉힌다. 자리가 너무 낮으면 그리지 않는다 */
  const renderCat = (place: { x: number; bottom: number; height: number }) =>
    place.height >= 32
      ? renderAt(
          'cat',
          {
            x: place.x,
            y: place.bottom - place.height,
            width: place.height * catAspectRatio,
            height: place.height,
          },
          'center',
          // 앱을 열기 전에도 보이게 앱이 옮긴 파일 대신 네이티브 그림을 쓴다
          <Image source={{ uri: 'widget_cat' }} modifiers={[fillMaxSize()]} />,
        )
      : null;

  const renderCatAtEnd = (place: { end: number; bottom: number; height: number }) =>
    renderCat({
      x: place.end - place.height * catAspectRatio,
      bottom: place.bottom,
      height: place.height,
    });

  /** 누르는 자리는 보이는 원보다 넓다 */
  const renderAddButton = (place: {
    x: number;
    y: number;
    size: number;
    isOnPlate: boolean;
    addTodo: AnyWidgetProps['addTodo'];
  }) => {
    const touchInset = 8;
    const touchSize = place.size + touchInset * 2;
    return place.addTodo ? (
      <Box
        key="add"
        modifiers={[
          padding(Math.max(0, place.x - touchInset), Math.max(0, place.y - touchInset), 0, 0),
        ]}
      >
        <Box
          contentAlignment="center"
          modifiers={[size(touchSize, touchSize), openURL(place.addTodo.url)]}
        >
          {renderDrawing('pill', {
            width: place.size,
            height: place.size,
            tint: place.isOnPlate ? colors.onHero : colors.fill,
          })}
          {renderDrawing('plus', {
            width: place.size * 0.6,
            height: place.size * 0.6,
            tint: place.isOnPlate ? colors.onHeroButton : colors.bandInk,
            label: place.addTodo.label,
          })}
        </Box>
      </Box>
    ) : null;
  };

  const renderStamp = (todo: WidgetTodoProps) => (
    <Box contentAlignment="center" modifiers={[size(24, 24)]}>
      {renderDrawing(todo.completed ? 'stamp' : 'stamp_line', {
        width: 22,
        height: 22,
        tint: todo.color,
      })}
      {todo.completed
        ? renderDrawing('check', { width: 14, height: 14, tint: todo.checkColor })
        : null}
    </Box>
  );

  const renderTodoRow = (key: string, todo: WidgetTodoProps, area: Area, isTimeInline: boolean) => {
    const textX = 34;
    // 시스템 글자 크기를 1.3배로 키워도 제목과 시각이 겹치지 않는다
    const fullTimeWidth = getTextWidth(todo.timeLabel ?? '', 13) * todoTextScale * 1.08 + 8;
    // 제목이 몇 글자만 남는 폭이면 시각을 뺀다
    const hasInlineTime =
      isTimeInline && todo.timeLabel != null && area.width - textX - fullTimeWidth >= 120;
    const timeWidth = hasInlineTime ? fullTimeWidth : 0;
    const textWidth = area.width - textX - timeWidth;
    const titleStyle = {
      size: isTimeInline ? 15 : 14,
      color: todo.completed ? colors.muted : colors.ink,
      isBold: !todo.completed,
      isTodo: true,
      maxLines: isTimeInline || area.height < 60 ? 1 : 2,
    };
    const timeStyle = { size: isTimeInline ? 13 : 12, color: colors.muted, isTodo: true };
    const middle = area.height / 2;

    const renderTitleAndTime = () => {
      if (isTimeInline || !todo.timeLabel) {
        return renderAt(
          'title',
          { x: textX, y: 0, width: textWidth, height: area.height },
          'centerStart',
          renderText(
            titleStyle.maxLines === 2 ? keepWordsWhole(todo.title) : todo.title,
            titleStyle,
          ),
        );
      }
      if (titleStyle.maxLines === 2) {
        return renderAt(
          'title',
          { x: textX, y: 0, width: textWidth, height: area.height },
          'centerStart',
          <Column>
            {renderText(keepWordsWhole(todo.title), titleStyle)}
            {renderText(todo.timeLabel, timeStyle)}
          </Column>,
        );
      }
      // 세로로 쌓으면 글자 위아래 여백만큼 벌어지고 큰 글자에서 시각이 잘려, 두 줄을 겹쳐 놓는다
      return [
        renderAt(
          'title',
          { x: textX, y: middle - 22, width: textWidth, height: 26 },
          'centerStart',
          renderText(todo.title, titleStyle),
        ),
        renderAt(
          'time',
          { x: textX, y: middle - 2, width: textWidth, height: 24 },
          'centerStart',
          renderText(todo.timeLabel, timeStyle),
        ),
      ];
    };

    return (
      <Box key={key} modifiers={[padding(area.x, Math.max(0, area.y), 0, 0)]}>
        <Box modifiers={[size(area.width, area.height), openURL(todo.destination)]}>
          {renderAt(
            'stamp',
            { x: 0, y: 0, width: 24, height: area.height },
            'center',
            renderStamp(todo),
          )}
          {renderTitleAndTime()}
          {hasInlineTime && todo.timeLabel
            ? renderAt(
                'time',
                {
                  x: area.width - timeWidth,
                  y: 0,
                  width: timeWidth,
                  height: area.height,
                },
                'centerEnd',
                renderText(todo.timeLabel, timeStyle),
              )
            : null}
        </Box>
      </Box>
    );
  };

  /** 남은 자리에 들어가는 만큼의 할 일. 줄이 남으면 한 줄을 높여 제목을 두 줄까지 적는다 */
  const renderRemainingTodos = (todos: WidgetTodoProps[], area: Area) => {
    const slotCount = Math.min(3, Math.max(1, Math.floor(area.height / 44)));
    const rows = todos.slice(0, slotCount);
    const rowHeight =
      rows.length < 3
        ? Math.min(76, Math.max(44, area.height / Math.max(1, rows.length)))
        : Math.min(52, area.height / rows.length);
    const top = area.y + (area.height - rowHeight * rows.length) / 2;
    return (
      <Box key="todos">
        {rows.map((todo, index) =>
          renderTodoRow(
            `${index}`,
            todo,
            { x: area.x, y: top + rowHeight * index, width: area.width, height: rowHeight },
            false,
          ),
        )}
      </Box>
    );
  };

  /** 할 일 대신 보이는 한마디. 세 크기 모두 판 위에 고양이가 앉고 아래 한 줄이 할 일을 알린다 */
  const renderNotice = (notice: NonNullable<AnyWidgetProps['notice']>) => {
    const { kind, title, cta, short } = notice;
    const shape = getShape(250);
    const style = {
      small: { inset: 16, title: 20, titleMiddle: 26, cat: 60, cta: 14, footer: 46 },
      medium: { inset: 18, title: 26, titleMiddle: 32, cat: 92, cta: 15, footer: 52 },
      large: { inset: 18, title: 30, titleMiddle: 36, cat: 176, cta: 17, footer: 60 },
    }[shape];
    const lineWidth = widget.width - style.inset - 14;

    if (widget.height < 90) {
      const titleSize = fitFontSize(title, 20, lineWidth);
      const actionWidth = lineWidth - getTextWidth(title, titleSize) * 1.1 - 16;
      const action = [cta, short].find((text) => text && fits(text, actionWidth));
      return [
        renderTopPlate(widget.height + waveHeight),
        renderLine(
          'title',
          { x: style.inset, middle: widget.height / 2, width: lineWidth },
          renderText(title, { size: titleSize, color: colors.onHero, isBold: true }),
        ),
        action
          ? renderAt(
              'action',
              {
                x: widget.width - 18 - actionWidth,
                y: 0,
                width: actionWidth,
                height: widget.height,
              },
              'centerEnd',
              renderText(action, {
                size: fitFontSize(action, 14, actionWidth),
                color: colors.onHero,
              }),
            )
          : null,
      ];
    }

    const plateHeight = widget.height - style.footer;
    const plateBottom = plateHeight - waveHeight / 2;
    const titleSize = fitFontSize(title, style.title, lineWidth);
    const titleMiddle = Math.min(style.titleMiddle, plateBottom / 2);
    // 고양이는 제목 옆과 아래 가운데 더 크게 앉는 자리에 둔다
    const heightBesideTitle = Math.min(
      plateBottom - 14,
      (lineWidth - getTextWidth(title, titleSize) * 1.1 - 12) / catAspectRatio,
    );
    const heightBelowTitle = plateBottom - titleMiddle - titleSize * 0.8;
    const footerMiddle = plateHeight + (style.footer + waveHeight / 2) / 2 - 1;
    const hasMark = shape !== 'small';
    const actionWidth = hasMark ? lineWidth - 38 : lineWidth;
    const action = fits(cta, actionWidth) ? cta : short;
    const mark = { x: widget.width - 44, y: footerMiddle - 15, size: 30 };

    const renderMark = () => {
      if (kind === 'empty') {
        return renderAddButton({ ...mark, isOnPlate: false, addTodo: props?.addTodo });
      }
      return renderAt(
        'mark',
        { x: mark.x, y: mark.y, width: mark.size, height: mark.size },
        'center',
        kind === 'allDone'
          ? renderDrawing('yarn', { width: 28, height: 28 })
          : [
              <Box key="circle">
                {renderDrawing('pill', { width: mark.size, height: mark.size, tint: colors.fill })}
              </Box>,
              <Box key="arrow">
                {renderDrawing('arrow', { width: 17, height: 17, tint: colors.bandInk })}
              </Box>,
            ],
      );
    };

    return [
      renderTopPlate(plateHeight),
      renderCatAtEnd({
        end: widget.width - style.inset,
        bottom: plateBottom,
        height: Math.min(style.cat, Math.max(heightBesideTitle, heightBelowTitle)),
      }),
      renderLine(
        'title',
        { x: style.inset, middle: titleMiddle, width: lineWidth },
        renderText(title, { size: titleSize, color: colors.onHero, isBold: true }),
      ),
      renderLine(
        'action',
        { x: style.inset, middle: footerMiddle, width: actionWidth },
        renderText(action, {
          size: fitFontSize(action, style.cta, actionWidth),
          color: colors.ink,
          isBold: true,
        }),
      ),
      hasMark ? renderMark() : null,
    ];
  };

  const renderToday = ({ remaining, todos, addTodo }: TodayWidgetProps) => {
    const shape = getShape(250);
    const { lead, count, tail } = remaining;
    const remainingTodos = todos.filter((todo) => !todo.completed);
    const nextTodo = remainingTodos.at(0);

    const renderWord = (key: string, text: string, fontSize: number) =>
      text ? (
        <Box key={key}>
          {renderText(text, { size: fontSize, color: colors.onHero, isBold: true })}
        </Box>
      ) : null;

    // 우리말은 수에 바로 붙고 영어는 한 칸 띄운다
    const wordGap = (lead || tail) < '\u1100' ? 8 : 3;
    const getInlineCountWidth = (countSize: number, wordSize: number) =>
      [lead, tail].reduce(
        (sum, word) => (word ? sum + getTextWidth(word, wordSize) + wordGap : sum),
        getTextWidth(count, countSize),
      );

    /** 수와 말이 한 줄이다. middle은 수의 세로 가운데다 */
    const renderInlineCount = (place: {
      middle: number;
      countSize: number;
      wordSize: number;
      maxWidth: number;
    }) => {
      const scale = Math.min(
        1,
        place.maxWidth / getInlineCountWidth(place.countSize, place.wordSize),
      );
      const countSize = place.countSize * scale;
      const wordSize = place.wordSize * scale;
      // 가운데로 맞춘 줄에서 작은 말의 밑줄을 큰 수의 밑줄까지 내린다
      const wordDrop = Math.max(0, (countSize * 0.39 - wordSize * 0.42) * 2);
      const renderInlineWord = (key: string, text: string) =>
        text ? (
          <Box
            key={key}
            modifiers={[
              padding(key === 'tail' ? wordGap : 0, wordDrop, key === 'lead' ? wordGap : 0, 0),
            ]}
          >
            {renderWord(key, text, wordSize)}
          </Box>
        ) : null;
      return renderLine(
        'count',
        { x: 16, middle: place.middle, width: place.maxWidth + 4 },
        <Row verticalAlignment="center">
          {renderInlineWord('lead', lead)}
          {renderText(count, { size: countSize, color: colors.onHero, isBold: true })}
          {renderInlineWord('tail', tail)}
        </Row>,
      );
    };

    if (shape === 'small') {
      const isTall = widget.height >= 250;
      const footerHeight = nextTodo?.timeLabel ? 54 : 42;
      const getPlateHeight = () => {
        if (isLow) {
          return widget.height + waveHeight;
        }
        return isTall ? 124 : widget.height - footerHeight;
      };
      const plateHeight = getPlateHeight();
      const renderNextTodo = () => {
        if (isLow || !nextTodo) {
          return null;
        }
        if (isTall) {
          return renderRemainingTodos(remainingTodos, {
            x: 16,
            y: plateHeight + 6,
            width: widget.width - 30,
            height: widget.height - plateHeight - 14,
          });
        }
        return (
          <Box key="next" modifiers={[padding(0, plateHeight + waveHeight / 2, 0, 0)]}>
            <Box
              modifiers={[
                size(widget.width, footerHeight - waveHeight / 2),
                openURL(nextTodo.destination),
              ]}
            >
              {renderAt(
                'title',
                { x: 16, y: 1, width: widget.width - 30, height: 26 },
                'centerStart',
                renderText(nextTodo.title, {
                  size: 14,
                  color: colors.ink,
                  isBold: true,
                  isTodo: true,
                }),
              )}
              {nextTodo.timeLabel
                ? renderAt(
                    'time',
                    { x: 16, y: 20, width: widget.width - 30, height: 22 },
                    'centerStart',
                    renderText(nextTodo.timeLabel, { size: 12, color: colors.muted, isTodo: true }),
                  )
                : null}
            </Box>
          </Box>
        );
      };
      return [
        renderTopPlate(plateHeight),
        renderCatAtEnd({
          end: widget.width - 12,
          bottom: plateHeight - waveHeight / 2,
          height: isLow ? 0 : Math.min(56, plateHeight - waveHeight / 2 - 58),
        }),
        renderInlineCount({
          middle: isLow ? widget.height / 2 : Math.min(36, (plateHeight - waveHeight / 2) / 2),
          // 낮은 판에서 글자가 물결에 닿지 않는다
          countSize: isLow ? 40 : Math.min(46, plateHeight * 0.62),
          wordSize: 18.7,
          maxWidth: widget.width - 28,
        }),
        renderNextTodo(),
      ];
    }

    if (shape === 'medium') {
      const countLabel = lead ? `${lead} ${count}` : count;
      return [
        renderSidePlate(),
        renderCat({
          x: 16,
          bottom: widget.height - 8,
          height: isLow ? 0 : Math.min(66, widget.height - 8 - 82),
        }),
        renderLine(
          'count',
          { x: 16, middle: isLow ? widget.height / 2 : 36, width: 62 },
          renderText(countLabel, {
            size: fitFontSize(countLabel, isLow ? 32 : 46, 48),
            color: colors.onHero,
            isBold: true,
          }),
        ),
        isLow
          ? null
          : renderLine(
              'word',
              { x: 16, middle: 67, width: 94 },
              renderWord('tail', tail, fitFontSize(tail, 17, 90)),
            ),
        renderAddButton({
          x: mediumPlateWidth - 42,
          y: isLow ? widget.height / 2 - 15 : 14,
          size: 30,
          isOnPlate: true,
          addTodo,
        }),
        renderRemainingTodos(remainingTodos, {
          x: mediumPlateWidth + 16,
          y: 6,
          width: widget.width - mediumPlateWidth - 30,
          height: widget.height - 12,
        }),
      ];
    }

    const plateHeight = 112;
    const listTop = plateHeight + 6;
    const rowCount = Math.floor((widget.height - plateHeight - 14) / 44);
    const catEnd = widget.width - 60;
    const catHeight = Math.min(
      78,
      (catEnd - 16 - 12 - getInlineCountWidth(52, 20) * 0.85) / catAspectRatio,
    );
    const countEnd = catHeight < 40 ? catEnd : catEnd - catHeight * catAspectRatio;
    return [
      renderTopPlate(plateHeight),
      renderCatAtEnd({
        end: catEnd,
        bottom: plateHeight - waveHeight / 2,
        height: catHeight < 40 ? 0 : catHeight,
      }),
      renderInlineCount({
        middle: (plateHeight - waveHeight / 2) / 2,
        countSize: 52,
        wordSize: 20,
        maxWidth: countEnd - 28,
      }),
      renderAddButton({ x: widget.width - 48, y: 16, size: 32, isOnPlate: true, addTodo }),
      <Box key="todos">
        {todos
          .slice(0, Math.min(10, rowCount))
          .map((todo, index) =>
            renderTodoRow(
              `${index}`,
              todo,
              { x: 16, y: listTop + 44 * index, width: widget.width - 32, height: 44 },
              true,
            ),
          )}
      </Box>,
    ];
  };

  const renderCalendar = (calendar: CalendarWidgetProps) => {
    const shape = getShape(290);
    const renderPlateText = (
      key: string,
      text: string | undefined,
      place: { x: number; middle: number; width: number; size: number },
    ) =>
      text && fits(text, place.width)
        ? renderLine(
            key,
            place,
            renderText(text, {
              size: fitFontSize(text, place.size, place.width),
              color: colors.onHero,
              isBold: true,
            }),
          )
        : null;

    /** 이번 달에 다 한 날. 흰 알약 안에 실타래와 수를 둔다 */
    const getPillWidth = (yarnSize: number) =>
      calendar.completeDays
        ? yarnSize * 1.75 + getTextWidth(calendar.completeDays.count, yarnSize * 0.85) * 1.3 + 4
        : 0;
    const renderCompleteDays = (place: { end: number; middle: number; yarnSize: number }) => {
      if (!calendar.completeDays) {
        return null;
      }
      const pill = { width: getPillWidth(place.yarnSize), height: place.yarnSize * 1.5 };
      return renderAt(
        'completeDays',
        {
          x: place.end - pill.width,
          y: place.middle - pill.height / 2,
          width: pill.width,
          height: pill.height,
        },
        'center',
        [
          <Box key="pill">{renderDrawing('pill', { ...pill, tint: colors.onHero })}</Box>,
          <Row key="count" verticalAlignment="center">
            {renderDrawing('yarn', {
              width: place.yarnSize,
              height: place.yarnSize,
              label: calendar.completeDays.label,
            })}
            <Spacer modifiers={[width(4)]} />
            {renderText(calendar.completeDays.count, {
              size: place.yarnSize * 0.85,
              color: colors.onHeroPill,
              isBold: true,
            })}
          </Row>,
        ],
      );
    };

    const renderGrid = (
      area: Area,
      style: { font: number; weekdayFont: number; weekdayHeight: number; maxBand: number },
    ) => {
      const cellWidth = area.width / 7;
      // 높고 좁은 위젯에서 주 사이가 벌어지지 않는다
      const getRowHeight = (weekCount: number) =>
        Math.min(cellWidth * 1.5, (area.height - style.weekdayHeight) / weekCount);
      // 한 달이 들어가지 않는 낮은 자리에는 이번 주만 보인다
      const weeks = getRowHeight(calendar.weeks.length) < 15 ? [calendar.thisWeek] : calendar.weeks;
      const rowHeight = getRowHeight(weeks.length);
      const top =
        weeks.length === 1 ? area.y + (area.height - style.weekdayHeight - rowHeight) / 2 : area.y;
      // 여섯 줄인 달에도 위아래 띠가 붙지 않는다
      const band = Math.min(style.maxBand, rowHeight - 2, cellWidth);
      const dayFont = Math.min(style.font, band * 0.86, cellWidth * 0.56);
      const todayCircle = Math.min(cellWidth, Math.max(band + 2, dayFont * 1.6));
      // 글자가 줄보다 높아도 잘리지 않게 줄마다 위아래로 넉넉한 칸을 겹친다
      const overlap = 6;

      const renderBand = (day: CalendarWidgetDay) => {
        if (day.tone !== 'complete') {
          return null;
        }
        const renderHalf = (key: string, alignment: 'centerStart' | 'centerEnd') => (
          <Box
            key={key}
            contentAlignment={alignment}
            modifiers={[size(cellWidth, rowHeight + overlap * 2)]}
          >
            <Box modifiers={[size(cellWidth / 2, band), background(colors.band)]} />
          </Box>
        );
        return [
          day.joinsPrevious ? renderHalf('previous', 'centerStart') : null,
          day.joinsNext ? renderHalf('next', 'centerEnd') : null,
          <Box key="day">
            {renderDrawing('pill', { width: band, height: band, tint: colors.band })}
          </Box>,
        ];
      };

      const renderDayLabel = (day: CalendarWidgetDay) => {
        if (day.tone === 'outside') {
          return null;
        }
        const toneColor = { complete: colors.bandInk, remaining: colors.ink, plain: colors.muted }[
          day.tone
        ];
        return renderText(day.dayLabel, {
          size: dayFont,
          color: day.isToday ? colors.onHero : toneColor,
          isBold: day.isToday || day.tone !== 'plain',
        });
      };

      return (
        <Box key="grid">
          {renderAt(
            'weekdays',
            {
              x: area.x,
              y: top + style.weekdayHeight / 2 - 12,
              width: area.width,
              height: 24,
            },
            'center',
            <Row>
              {calendar.weekdayLabels.map((label, index) => (
                <Box key={`${index}`} contentAlignment="center" modifiers={[size(cellWidth, 24)]}>
                  {renderText(label, {
                    size: style.weekdayFont,
                    color: colors.muted,
                  })}
                </Box>
              ))}
            </Row>,
          )}
          {weeks.map((week, weekIndex) =>
            renderAt(
              `week-${weekIndex}`,
              {
                x: area.x,
                y: top + style.weekdayHeight + rowHeight * weekIndex - overlap,
                width: area.width,
                height: rowHeight + overlap * 2,
              },
              'center',
              <Row>
                {week.map((day) => (
                  <Box
                    key={day.date}
                    contentAlignment="center"
                    modifiers={[size(cellWidth, rowHeight + overlap * 2)]}
                  >
                    {renderBand(day)}
                    {day.isToday
                      ? renderDrawing('pill', {
                          width: todayCircle,
                          height: todayCircle,
                          tint: colors.today,
                        })
                      : null}
                    {renderDayLabel(day)}
                  </Box>
                ))}
              </Row>,
            ),
          )}
        </Box>
      );
    };

    if (shape === 'small') {
      // 지난 값에는 ＋가 없다. 오늘 표시가 빠진 달력이라 앱을 열게 한다
      const isStale = calendar.addTodo == null;
      if (widget.height < 90) {
        const hasPill = fits(calendar.monthLabel, widget.width - 36 - getPillWidth(16));
        return [
          renderTopPlate(widget.height + waveHeight),
          renderPlateText('month', calendar.monthLabel, {
            x: 16,
            middle: widget.height / 2,
            width: widget.width - 36 - (hasPill ? getPillWidth(16) : 0),
            size: 20,
          }),
          hasPill
            ? renderCompleteDays({
                end: widget.width - 12,
                middle: widget.height / 2,
                yarnSize: 16,
              })
            : null,
        ];
      }

      const plateHeight = 44;
      const plateMiddle = 21;
      if (widget.width < 160) {
        // 두 자리 날짜 일곱 개가 붙는 폭이다. 낱장 달력처럼 오늘만 크게 적는다
        const today = calendar.thisWeek.find((day) => day.isToday)?.dayLabel;
        const paper = {
          x: 0,
          y: plateHeight + waveHeight / 2,
          width: widget.width,
          height: widget.height - plateHeight - waveHeight / 2,
        };
        return [
          renderTopPlate(plateHeight),
          renderPlateText('month', calendar.monthLabel, {
            x: 16,
            middle: plateMiddle,
            width: widget.width - 28,
            size: 17,
          }),
          renderAt(
            'today',
            paper,
            'center',
            today
              ? renderText(today, {
                  size: Math.min(38, paper.height * 0.62),
                  color: colors.ink,
                  isBold: true,
                })
              : renderText(calendar.footnote, {
                  size: fitFontSize(calendar.footnote, 14, widget.width - 24),
                  color: colors.muted,
                }),
          ),
        ];
      }

      const monthWidth = 52;
      const footnoteWidth = widget.width - 36 - monthWidth;
      return [
        renderTopPlate(plateHeight),
        renderPlateText('month', calendar.monthLabel, {
          x: 16,
          middle: plateMiddle,
          width: isStale ? monthWidth : widget.width - 36 - getPillWidth(16),
          size: 17,
        }),
        isStale && fits(calendar.footnote, footnoteWidth)
          ? renderAt(
              'footnote',
              {
                x: widget.width - 12 - footnoteWidth,
                y: plateMiddle - 14,
                width: footnoteWidth,
                height: 28,
              },
              'centerEnd',
              renderText(calendar.footnote, {
                size: fitFontSize(calendar.footnote, 13, footnoteWidth),
                color: colors.onHero,
                isBold: true,
              }),
            )
          : renderCompleteDays({ end: widget.width - 12, middle: plateMiddle, yarnSize: 16 }),
        renderGrid(
          { x: 12, y: plateHeight + 6, width: widget.width - 24, height: widget.height - 59 },
          { font: 12, weekdayFont: 11, weekdayHeight: 16, maxBand: 22 },
        ),
      ];
    }

    if (shape === 'medium') {
      const monthSize = isLow ? 26 : 34;
      const monthMiddle = isLow ? widget.height / 2 - 10 : 32;
      const summaryMiddle = isLow ? widget.height / 2 + 15 : 64;
      const textBottom = calendar.streakLabel ? 94 : 76;
      return [
        renderSidePlate(),
        renderPlateText('month', calendar.monthLabel, {
          x: 16,
          middle: monthMiddle,
          width: 92,
          size: monthSize,
        }),
        renderPlateText('summary', calendar.summary, {
          x: 16,
          middle: summaryMiddle,
          width: 92,
          size: isLow ? 13 : 15,
        }),
        isLow
          ? null
          : renderPlateText('streak', calendar.streakLabel, {
              x: 16,
              middle: 83,
              width: 92,
              size: 13,
            }),
        renderCat({
          x: 16,
          bottom: widget.height - 8,
          height: isLow ? 0 : Math.min(60, widget.height - 8 - textBottom),
        }),
        renderGrid(
          {
            x: mediumPlateWidth + 16,
            y: 12,
            width: widget.width - mediumPlateWidth - 30,
            height: widget.height - 24,
          },
          { font: 13, weekdayFont: 11, weekdayHeight: 16, maxBand: 24 },
        ),
      ];
    }

    const plateHeight = 104;
    const footerHeight = 46;
    const pillWidth = getPillWidth(18);
    const catEnd = widget.width - 16 - (pillWidth === 0 ? 0 : pillWidth + 12);
    const summary = calendar.streakLabel
      ? `${calendar.summary} · ${calendar.streakLabel}`
      : calendar.summary;
    const widthBesideCat = catEnd - 78 * catAspectRatio - 24;
    const catHeight = getTextWidth(summary, 13) <= widthBesideCat ? 78 : 0;
    const textWidth = catHeight === 0 ? catEnd - 24 : widthBesideCat;
    const footerMiddle = widget.height - footerHeight / 2 - 1;
    return [
      renderTopPlate(plateHeight),
      renderCatAtEnd({ end: catEnd, bottom: plateHeight - waveHeight / 2, height: catHeight }),
      renderPlateText('month', calendar.longMonthLabel, {
        x: 16,
        middle: 40,
        width: textWidth,
        size: 34,
      }),
      renderPlateText('summary', summary, { x: 16, middle: 71, width: textWidth, size: 15 }),
      renderCompleteDays({ end: widget.width - 16, middle: 30, yarnSize: 18 }),
      renderGrid(
        {
          x: 14,
          y: plateHeight + 10,
          width: widget.width - 28,
          height: widget.height - plateHeight - footerHeight - 16,
        },
        { font: 15, weekdayFont: 12, weekdayHeight: 20, maxBand: 30 },
      ),
      <Box key="line" modifiers={[padding(16, widget.height - footerHeight, 0, 0)]}>
        <Box modifiers={[size(widget.width - 32, 1), background(colors.line)]} />
      </Box>,
      calendar.nextTodo
        ? renderTodoRow(
            'next',
            calendar.nextTodo,
            { x: 16, y: footerMiddle - 22, width: widget.width - 76, height: 44 },
            true,
          )
        : renderAt(
            'footnote',
            { x: 16, y: footerMiddle - 22, width: widget.width - 76, height: 44 },
            'centerStart',
            renderText(calendar.footnote, { size: 14, color: colors.muted }),
          ),
      renderAddButton({
        x: widget.width - 48,
        y: footerMiddle - 16,
        size: 32,
        isOnPlate: false,
        addTodo: calendar.addTodo,
      }),
    ];
  };

  const renderYear = (year: YearWidgetProps) => {
    const shape = getShape(310);
    const renderCount = (place: { middle: number; width: number; size: number }) =>
      renderLine(
        'count',
        { x: 16, middle: place.middle, width: place.width },
        renderText(year.countLabel, {
          size: fitFontSize(year.countLabel, place.size, place.width),
          color: colors.onHero,
          isBold: true,
        }),
      );

    const getDotColor = (tone: YearDotTone) =>
      ({
        complete: colors.dotComplete,
        past: colors.dotPast,
        upcoming: colors.dotUpcoming,
        today: colors.dotToday,
      })[tone];

    const renderMonths = (
      months: YearWidgetProps['months'],
      grid: { columnCount: number; rowGap: number; columnGap: number },
      area: Area,
    ) => {
      const labelHeight = 15;
      const rows = Array.from(
        { length: Math.ceil(months.length / grid.columnCount) },
        (_, rowIndex) =>
          months.slice(rowIndex * grid.columnCount, (rowIndex + 1) * grid.columnCount),
      );
      const columnWidth = (area.width - grid.columnGap * (grid.columnCount - 1)) / grid.columnCount;
      const rowHeight = (area.height - grid.rowGap * (rows.length - 1)) / rows.length;
      // 한 달 그림은 7×6칸이다
      const cell = Math.min(columnWidth / 7, (rowHeight - labelHeight) / 6);
      const dots = { width: cell * 7, height: cell * 6 };
      const blockHeight =
        (labelHeight + dots.height) * rows.length + grid.rowGap * (rows.length - 1);
      const top = area.y + Math.max(0, (area.height - blockHeight) / 2);

      return rows.map((row, rowIndex) => (
        <Box key={`months-${rowIndex}`}>
          {row.map((month, columnIndex) =>
            renderAt(
              month.label,
              {
                x: area.x + (columnWidth + grid.columnGap) * columnIndex,
                y: top + (labelHeight + dots.height + grid.rowGap) * rowIndex,
                width: columnWidth,
                height: labelHeight + dots.height,
              },
              'topStart',
              [
                <Box
                  key="label"
                  contentAlignment="centerStart"
                  modifiers={[size(columnWidth, labelHeight)]}
                >
                  {renderText(month.label, {
                    size: 11,
                    color: month.isCurrent ? colors.bandInk : colors.muted,
                    isBold: month.isCurrent,
                  })}
                </Box>,
                ...month.dots.map((layer) => (
                  <Box key={layer.tone} modifiers={[padding(0, labelHeight, 0, 0)]}>
                    <Image
                      source={{ uri: layer.uri }}
                      tint={getDotColor(layer.tone)}
                      contentScale="fillBounds"
                      modifiers={[size(dots.width, dots.height)]}
                    />
                  </Box>
                )),
              ],
            ),
          )}
        </Box>
      ));
    };

    const renderCaptionBesideYarn = (line: { x: number; middle: number; width: number }) => {
      const textX = 30;
      const hasYarn = fits(year.caption, line.width - textX);
      const textWidth = hasYarn ? line.width - textX : line.width;
      return [
        hasYarn
          ? renderLine(
              'yarn',
              { ...line, width: 22 },
              renderDrawing('yarn', { width: 22, height: 22 }),
            )
          : null,
        fits(year.caption, textWidth)
          ? renderLine(
              'caption',
              { x: hasYarn ? line.x + textX : line.x, middle: line.middle, width: textWidth },
              renderText(year.caption, {
                size: fitFontSize(year.caption, 14, textWidth),
                color: colors.ink,
                isBold: true,
              }),
            )
          : null,
      ];
    };

    if (shape === 'small') {
      const captionWidth = widget.width - 28;
      // 설명이 들어가지 않으면 아래 종이 없이 수만 둔다
      const hasCaption = !isLow && fits(year.caption, captionWidth);
      const plateHeight = hasCaption ? widget.height - 46 : widget.height + waveHeight;
      const plateBottom = Math.min(widget.height, plateHeight - waveHeight / 2);
      return [
        renderTopPlate(plateHeight),
        renderCatAtEnd({
          end: widget.width - 12,
          bottom: hasCaption ? plateBottom : plateBottom - 8,
          height: isLow ? 0 : Math.min(56, plateBottom - 60),
        }),
        renderCount({
          middle: isLow ? widget.height / 2 : Math.min(36, plateBottom / 2),
          width: captionWidth,
          size: isLow ? 40 : Math.min(42, plateHeight * 0.6),
        }),
        ...(hasCaption
          ? renderCaptionBesideYarn({ x: 16, middle: plateHeight + 24, width: captionWidth })
          : []),
      ];
    }

    if (shape === 'medium' && widget.height < 140) {
      // 한 달의 점이 읽히지 않을 만큼 작아져 수와 설명만 남긴다
      return [
        renderSidePlate(),
        renderCount({ middle: widget.height / 2, width: 92, size: 31 }),
        ...renderCaptionBesideYarn({
          x: mediumPlateWidth + 20,
          middle: widget.height / 2,
          width: widget.width - mediumPlateWidth - 34,
        }),
      ];
    }

    if (shape === 'medium') {
      return [
        renderSidePlate(),
        renderCat({
          x: 16,
          bottom: widget.height - 8,
          height: Math.min(60, widget.height - 8 - 92),
        }),
        renderCount({ middle: 32, width: 92, size: 31 }),
        renderAt(
          'caption',
          { x: 16, y: 50, width: 92, height: 44 },
          'topStart',
          renderText(keepWordsWhole(year.caption), {
            size: 14,
            color: colors.onHero,
            isBold: true,
            maxLines: 2,
          }),
        ),
        ...renderMonths(
          year.months.slice(year.recentMonthIndex, year.recentMonthIndex + 6),
          { columnCount: 3, rowGap: 8, columnGap: 14 },
          {
            x: mediumPlateWidth + 16,
            y: 12,
            width: widget.width - mediumPlateWidth - 30,
            height: widget.height - 24,
          },
        ),
      ];
    }

    const plateHeight = 104;
    return [
      renderTopPlate(plateHeight),
      renderCatAtEnd({ end: widget.width - 16, bottom: plateHeight - waveHeight / 2, height: 78 }),
      renderCount({ middle: 40, width: widget.width - 124, size: 34 }),
      renderAt(
        'caption',
        { x: 16, y: 56, width: widget.width - 124, height: 32 },
        'centerStart',
        renderText(year.caption, { size: 15, color: colors.onHero, isBold: true }),
      ),
      ...renderMonths(
        year.months,
        { columnCount: 4, rowGap: 10, columnGap: 16 },
        {
          x: 16,
          y: plateHeight + 14,
          width: widget.width - 32,
          height: widget.height - plateHeight - 28,
        },
      ),
    ];
  };

  const renderContent = () => {
    if (!props) {
      const isKorean = Intl.DateTimeFormat().resolvedOptions().locale.startsWith('ko');
      return renderNotice({
        kind: 'loggedOut',
        title: isKorean ? '반가워요' : 'Hello',
        cta: isKorean ? '앱 열기' : 'Open Aido',
        short: '',
      });
    }
    if (props.notice) {
      return renderNotice(props.notice);
    }
    if (props.kind === 'today') {
      return renderToday(props);
    }
    return props.kind === 'calendar' ? renderCalendar(props) : renderYear(props);
  };

  return (
    <Box
      modifiers={[
        fillMaxSize(),
        background(colors.paper),
        cornerRadius(28),
        // 앱을 열기 전에는 이 빌드의 주소를 몰라 출시 앱의 주소로 연다
        openURL(props?.openAppUrl ?? 'aido://feed?date=today'),
      ]}
    >
      {renderContent()}
    </Box>
  );
}

function createAidoWidget<Props extends AnyWidgetProps>(name: string) {
  const widget = createWidget<WidgetSnapshot<Props>>(name, AidoWidgetLayout);
  return {
    updateTimeline: (entries: { date: Date; props: Props }[]) => {
      const snapshot: WidgetSnapshot<Props> = {
        fontScale: PixelRatio.getFontScale(),
        entries: entries.map(({ date, props }) => ({ startsAt: date.getTime(), props })),
      };
      // Android의 Expo 모듈은 객체 안쪽에 undefined가 하나라도 있으면 던진다. 비어 있는 key를 뺀다
      widget.updateSnapshot(JSON.parse(JSON.stringify(snapshot)));
    },
  };
}

export const AIDO_WIDGETS = {
  today: createAidoWidget<TodayWidgetProps>('AidoTodayList'),
  calendar: createAidoWidget<CalendarWidgetProps>('AidoCalendar'),
  year: createAidoWidget<YearWidgetProps>('AidoYear'),
};
