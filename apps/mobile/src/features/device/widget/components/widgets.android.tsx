'use no memo';

import catImage from '@assets/images/mascot/mascot-seated.webp';
import { getScallopedPath } from '@src/shared/ui/scalloped-shape/get-scalloped-path';
import type { ReactNode } from 'react';
import {
  type ClickActionProps,
  type ColorProp,
  FlexWidget,
  type FlexWidgetStyle,
  ImageWidget,
  ListWidget,
  OverlapWidget,
  SvgWidget,
  TextWidget,
  type TextWidgetStyle,
  type WidgetInfo,
  type WidgetRepresentation,
} from 'react-native-android-widget';

import {
  ANDROID_WIDGET_DEFINITIONS,
  ANDROID_WIDGET_NAVIGATION_ACTION,
  type AndroidWidgetSize,
  WIDGET_BRAND_COLOR,
  WIDGET_CHECK_COLORS,
  WIDGET_ON_HERO_COLORS,
  WIDGET_PALETTES,
} from '../constants/widget.constants';
import type {
  CalendarWidgetDay,
  CalendarWidgetProps,
} from '../schemas/calendar-widget-props-payload.schema';
import type { WidgetProps, WidgetTodoProps } from '../schemas/widget-props-payload.schema';
import { getAndroidWidgetCard } from '../utils/android-widget-slot.geometry';
import { getWavePlatePath } from '../utils/widget-wave.geometry';

const SCALLOPED_PATH = getScallopedPath();
/** `mascot-seated.webp`의 폭÷높이 */
const CAT_ASPECT_RATIO = 480 / 448;
const CARD_RADIUS = 28;
const PADDING = 16;
const MEDIUM_PLATE_WIDTH = 116;
/** 물결이 판 안쪽으로 들어온 만큼 고양이를 띄운다 */
const WAVE_SPACE = 10;
const WORD_JOINER = '\u2060';

type Palette = (typeof WIDGET_PALETTES)[keyof typeof WIDGET_PALETTES];

interface Layout {
  size: AndroidWidgetSize;
  palette: Palette;
  userId: string | null;
  openAppUrl: string | undefined;
  width: number;
  height: number;
  cardHeight: number;
  scale: number;
  textScale: number;
  isLargeText: boolean;
}

function toClickAction(
  layout: Layout,
  { destination, label }: { destination?: string; label?: string },
): ClickActionProps {
  return {
    clickAction: ANDROID_WIDGET_NAVIGATION_ACTION,
    clickActionData: {
      uri: destination ?? layout.openAppUrl ?? 'aido://feed?date=today',
      userId: layout.userId,
    },
    accessibilityLabel: label,
  };
}

function Label({
  layout,
  text,
  size,
  color,
  weight = '600',
  maxLines = 1,
  style,
}: {
  layout: Layout;
  text: string;
  size: number;
  color: ColorProp;
  weight?: TextWidgetStyle['fontWeight'];
  maxLines?: number;
  style?: TextWidgetStyle;
}) {
  return (
    <TextWidget
      text={text}
      maxLines={maxLines}
      truncate="END"
      allowFontScaling={false}
      style={{ fontSize: size * layout.scale, fontWeight: weight, color, ...style }}
    />
  );
}

// androidsvg는 크기를 정수로 올림한다. 크게 그려 두면 올림 때문에 비율이 어긋나 가장자리가 비지 않는다
const DRAWING_RESOLUTION = 10;

/** 가로세로가 다른 그림. androidsvg 1.4는 SVG에 크기가 없으면 512×512 정사각형에 그려 그림이 줄어든다 */
function Drawing({ width, height, content }: { width: number; height: number; content: string }) {
  return (
    <SvgWidget
      svg={`<svg xmlns="http://www.w3.org/2000/svg" width="${width * DRAWING_RESOLUTION}" height="${height * DRAWING_RESOLUTION}" viewBox="0 0 ${width} ${height}">${content}</svg>`}
      style={{ width, height }}
    />
  );
}

function Plate({
  layout,
  width,
  height,
  edge,
}: {
  layout: Layout;
  width: number;
  height: number;
  edge: 'bottom' | 'right';
}) {
  return (
    <Drawing
      width={width}
      height={height}
      content={`<path d="${getWavePlatePath({ width, height }, edge)}" fill="${layout.palette.hero}"/>`}
    />
  );
}

function Cat({ layout, height }: { layout: Layout; height: number }) {
  const imageHeight = Math.round(height * layout.scale);
  return (
    <ImageWidget
      image={catImage}
      imageWidth={Math.round(imageHeight * CAT_ASPECT_RATIO)}
      imageHeight={imageHeight}
    />
  );
}

/** 다 한 날의 실타래 */
function Yarn({ layout, size }: { layout: Layout; size: number }) {
  return (
    <SvgWidget
      svg={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" fill="${WIDGET_BRAND_COLOR}"/><g fill="none" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="7" stroke-linecap="round" transform="rotate(-32 50 50)"><path d="M20 26Q50 14 80 26M12 50Q50 38 88 50M20 74Q50 62 80 74"/></g></svg>`}
      style={{ width: size * layout.scale, height: size * layout.scale }}
    />
  );
}

function AddButton({
  layout,
  size,
  destination,
  label,
  isOnPlate,
}: {
  layout: Layout;
  size: number;
  destination: string;
  label: string;
  isOnPlate: boolean;
}) {
  const { palette, scale } = layout;
  const background = isOnPlate ? WIDGET_ON_HERO_COLORS.button : palette.fill;
  const icon = isOnPlate ? WIDGET_ON_HERO_COLORS.buttonIcon : palette.bandInk;
  return (
    <FlexWidget {...toClickAction(layout, { destination, label })}>
      <SvgWidget
        svg={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="16" fill="${background}"/><path d="M16 10v12M10 16h12" fill="none" stroke="${icon}" stroke-width="2.6" stroke-linecap="round"/></svg>`}
        style={{ width: size * scale, height: size * scale }}
      />
    </FlexWidget>
  );
}

function Stamp({ layout, todo }: { layout: Layout; todo: WidgetTodoProps }) {
  const drawing = todo.completed
    ? `<path d="${SCALLOPED_PATH}" fill="${todo.color}"/><path d="M31 51.5 44.5 65 70 37.5" fill="none" stroke="${todo.checkColor ?? WIDGET_CHECK_COLORS.onDark}" stroke-width="10.5" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="${SCALLOPED_PATH}" fill="none" stroke="${todo.color}" stroke-width="9"/>`;
  return (
    <SvgWidget
      svg={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 110 110">${drawing}</svg>`}
      style={{ width: 24 * layout.scale, height: 24 * layout.scale }}
    />
  );
}

function TodoRow({
  layout,
  todo,
  height,
}: {
  layout: Layout;
  todo: WidgetTodoProps;
  height: number;
}) {
  const { palette, scale, textScale, size } = layout;
  const isInline = size === 'large';
  const time =
    todo.timeLabel == null ? null : (
      <Label
        layout={layout}
        text={todo.timeLabel}
        size={12 * textScale}
        weight="500"
        color={palette.muted}
      />
    );
  return (
    <FlexWidget
      {...toClickAction(layout, { destination: todo.destination, label: todo.title })}
      style={{
        width: 'match_parent',
        height,
        flexDirection: 'row',
        alignItems: 'center',
        flexGap: 10 * scale,
      }}
    >
      <Stamp layout={layout} todo={todo} />
      <FlexWidget style={{ width: 0, flex: 1 }}>
        <Label
          layout={layout}
          text={todo.title}
          size={(isInline ? 15 : 14) * textScale}
          weight={todo.completed ? '500' : '600'}
          color={todo.completed ? palette.muted : palette.ink}
          style={{ width: 'match_parent' }}
        />
        {isInline ? null : time}
      </FlexWidget>
      {isInline ? time : null}
    </FlexWidget>
  );
}

/** 카드 하나. 층을 겹쳐 그리고 카드 전체를 누르면 앱이 열린다. 라이브러리가 Fragment를 그리지 못해 층을 이 안에 바로 둔다 */
function Card({ layout, label, children }: { layout: Layout; label: string; children: ReactNode }) {
  return (
    <FlexWidget
      style={{
        width: layout.width,
        height: layout.height,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <OverlapWidget
        {...toClickAction(layout, { label })}
        style={{
          width: layout.width,
          height: layout.cardHeight,
          backgroundColor: layout.palette.paper,
          borderRadius: CARD_RADIUS * layout.scale,
          overflow: 'hidden',
        }}
      >
        {children}
      </OverlapWidget>
    </FlexWidget>
  );
}

/** 카드를 꽉 채우는 한 층 */
function Layer({
  layout,
  style,
  children,
}: {
  layout: Layout;
  style: FlexWidgetStyle;
  children: ReactNode;
}) {
  return (
    <FlexWidget style={{ width: layout.width, height: layout.cardHeight, ...style }}>
      {children}
    </FlexWidget>
  );
}

/** 남은 자리를 밀어내는 빈칸 */
function Fill({ direction }: { direction: 'row' | 'column' }) {
  return (
    <FlexWidget
      style={
        direction === 'row' ? { width: 0, height: 1, flex: 1 } : { width: 1, height: 0, flex: 1 }
      }
    />
  );
}

/** 할 일 목록 대신 보이는 한마디. 할 일이 남아 있으면 null이다 */
function getTodayNotice(props: WidgetProps) {
  if (props.state !== 'data') {
    return { title: props.stateTitle, cta: props.stateCta, isAllDone: false };
  }
  return props.isComplete
    ? { title: props.allDoneLabel, cta: props.allDoneCta ?? '', isAllDone: true }
    : null;
}

function getRemaining(props: WidgetProps): NonNullable<WidgetProps['remaining']> {
  const count = String(Math.max(0, props.totalTodos - props.completedTodos));
  return props.remaining ?? { lead: '', count, tail: '', label: `${props.progressTitle} ${count}` };
}

/** 카드를 읽어 주는 한 문장 */
function getTodayLabel(props: WidgetProps): string {
  return getTodayNotice(props)?.title ?? getRemaining(props).label;
}

/** 위젯 글자는 한글을 글자마다 끊는다. 낱말을 이어 붙여 띄어쓴 곳에서만 줄이 바뀌게 한다 */
function keepWordsWhole(text: string): string {
  return text
    .split(' ')
    .map((word) => [...word].join(WORD_JOINER))
    .join(' ');
}

function NoticeTitle({ layout, text, size }: { layout: Layout; text: string; size: number }) {
  return (
    <Label
      layout={layout}
      text={keepWordsWhole(text)}
      size={size * Math.min(layout.textScale, 1.1)}
      weight="bold"
      color={WIDGET_ON_HERO_COLORS.text}
      maxLines={2}
      style={{ width: 'match_parent' }}
    />
  );
}

/** 남은 수. 가로 자리가 좁은 중간 크기에서만 뒷말이 아랫줄로 간다 */
function RemainingCount({
  layout,
  props,
  size,
  wordSize,
}: {
  layout: Layout;
  props: WidgetProps;
  size: number;
  wordSize: number;
}) {
  const { lead, count, tail } = getRemaining(props);
  const isStacked = layout.size === 'medium';
  const word = (text: string) =>
    text === '' ? null : (
      <Label
        layout={layout}
        text={text}
        size={wordSize}
        weight="bold"
        color={WIDGET_ON_HERO_COLORS.text}
        style={isStacked ? {} : { paddingBottom: 6 * layout.scale }}
      />
    );
  return (
    <FlexWidget
      style={
        isStacked
          ? { flexDirection: 'column' }
          : { flexDirection: 'row', alignItems: 'flex-end', flexGap: 3 * layout.scale }
      }
    >
      {word(lead)}
      <Label
        layout={layout}
        text={count}
        size={count.length > 2 ? size * 0.66 : size}
        weight="bold"
        color={WIDGET_ON_HERO_COLORS.text}
      />
      {word(tail)}
    </FlexWidget>
  );
}

function NoticeAction({
  layout,
  props,
  notice,
  yarnSize,
}: {
  layout: Layout;
  props: WidgetProps;
  notice: NonNullable<ReturnType<typeof getTodayNotice>>;
  yarnSize: number;
}) {
  return (
    <FlexWidget
      style={{
        width: 'match_parent',
        height: 'match_parent',
        alignItems: 'center',
        justifyContent: 'center',
        flexGap: 9 * layout.scale,
      }}
    >
      {notice.isAllDone ? <Yarn layout={layout} size={yarnSize} /> : null}
      <Label
        layout={layout}
        text={notice.cta}
        size={15 * layout.textScale}
        color={layout.palette.muted}
        maxLines={2}
        style={{ width: 'match_parent', textAlign: 'center' }}
      />
      {props.state === 'empty' && props.addTodoUrl != null ? (
        <AddButton
          layout={layout}
          size={32}
          destination={props.addTodoUrl}
          label={props.addTodoLabel ?? props.stateCta}
          isOnPlate={false}
        />
      ) : null}
    </FlexWidget>
  );
}

function TodaySmall({ layout, props }: { layout: Layout; props: WidgetProps }) {
  const { palette, scale, textScale, cardHeight, width } = layout;
  const notice = getTodayNotice(props);
  const nextTodo = props.topTodos.find((todo) => !todo.completed);
  const hasTime = notice == null && nextTodo?.timeLabel != null;
  const footerHeight = (hasTime ? 54 : 42) * scale * textScale;
  const plateHeight = cardHeight - footerHeight;
  // 큰 글자에서 판이 낮아지면 고양이보다 글자를 남긴다
  const catHeight = Math.min(42, plateHeight / scale - 66);
  return (
    <Card layout={layout} label={getTodayLabel(props)}>
      <Plate layout={layout} width={width} height={plateHeight} edge="bottom" />
      {catHeight < 24 ? null : (
        <FlexWidget
          style={{
            width,
            height: plateHeight,
            alignItems: 'flex-end',
            justifyContent: 'flex-end',
            paddingRight: 12 * scale,
            paddingBottom: WAVE_SPACE,
          }}
        >
          <Cat layout={layout} height={catHeight} />
        </FlexWidget>
      )}
      <Layer
        layout={layout}
        style={{
          paddingLeft: PADDING * scale,
          paddingRight: 14 * scale,
          paddingTop: (notice == null ? 6 : 14) * scale,
        }}
      >
        {notice == null ? (
          <RemainingCount layout={layout} props={props} size={46} wordSize={18} />
        ) : (
          <NoticeTitle layout={layout} text={notice.title} size={19} />
        )}
        <Fill direction="column" />
        <FlexWidget style={{ width: 'match_parent', height: footerHeight }}>
          <Label
            layout={layout}
            text={notice?.cta ?? nextTodo?.title ?? props.progressTitle}
            size={14 * textScale}
            color={palette.ink}
            style={{ width: 'match_parent' }}
          />
          {hasTime ? (
            <Label
              layout={layout}
              text={nextTodo?.timeLabel ?? ''}
              size={12 * textScale}
              weight="500"
              color={palette.muted}
            />
          ) : null}
        </FlexWidget>
      </Layer>
    </Card>
  );
}

function TodayMedium({ layout, props }: { layout: Layout; props: WidgetProps }) {
  const { scale, textScale, cardHeight, isLargeText } = layout;
  const notice = getTodayNotice(props);
  const plateWidth = MEDIUM_PLATE_WIDTH * scale;
  const rowHeight = Math.min(48, 44 * textScale) * scale;
  const todos = props.topTodos.filter((todo) => !todo.completed).slice(0, isLargeText ? 2 : 3);
  return (
    <Card layout={layout} label={getTodayLabel(props)}>
      <Plate layout={layout} width={plateWidth} height={cardHeight} edge="right" />
      <Layer layout={layout} style={{ flexDirection: 'row' }}>
        <FlexWidget
          style={{
            width: plateWidth,
            height: 'match_parent',
            paddingLeft: PADDING * scale,
            paddingRight: 12 * scale,
            paddingTop: (notice == null ? 6 : 14) * scale,
            paddingBottom: 8 * scale,
          }}
        >
          {notice == null ? (
            <RemainingCount layout={layout} props={props} size={46} wordSize={17} />
          ) : (
            <NoticeTitle layout={layout} text={notice.title} size={19} />
          )}
          <Fill direction="column" />
          <Cat layout={layout} height={50} />
        </FlexWidget>
        <FlexWidget
          style={{
            width: 0,
            flex: 1,
            height: 'match_parent',
            justifyContent: 'center',
            paddingLeft: 14 * scale,
            paddingRight: 14 * scale,
          }}
        >
          {notice == null ? (
            todos.map((todo, index) => (
              <TodoRow key={todo.id ?? index} layout={layout} todo={todo} height={rowHeight} />
            ))
          ) : (
            <NoticeAction layout={layout} props={props} notice={notice} yarnSize={60} />
          )}
        </FlexWidget>
      </Layer>
      {notice == null && props.addTodoUrl != null ? (
        <FlexWidget
          style={{
            width: plateWidth,
            alignItems: 'flex-end',
            paddingTop: 14 * scale,
            paddingRight: 12 * scale,
          }}
        >
          <AddButton
            layout={layout}
            size={30}
            destination={props.addTodoUrl}
            label={props.addTodoLabel ?? props.stateCta}
            isOnPlate
          />
        </FlexWidget>
      ) : null}
    </Card>
  );
}

function TodayLarge({ layout, props }: { layout: Layout; props: WidgetProps }) {
  const { scale, textScale, cardHeight, width } = layout;
  const notice = getTodayNotice(props);
  const plateHeight = 116 * scale;
  const listPadding = { top: 6 * scale, bottom: 10 * scale };
  const rowHeight = 44 * scale * textScale;
  const rowCount = Math.floor(
    (cardHeight - plateHeight - listPadding.top - listPadding.bottom) / rowHeight,
  );
  return (
    <Card layout={layout} label={getTodayLabel(props)}>
      <Plate layout={layout} width={width} height={plateHeight} edge="bottom" />
      <Layer layout={layout} style={{}}>
        <FlexWidget
          style={{
            width: 'match_parent',
            height: plateHeight,
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: PADDING * scale,
          }}
        >
          <FlexWidget style={{ width: 0, flex: 1 }}>
            {notice == null ? (
              <RemainingCount layout={layout} props={props} size={52} wordSize={20} />
            ) : (
              <NoticeTitle layout={layout} text={notice.title} size={24} />
            )}
          </FlexWidget>
          <FlexWidget
            style={{
              height: 'match_parent',
              justifyContent: 'flex-end',
              paddingBottom: WAVE_SPACE,
              paddingRight: 12 * scale,
            }}
          >
            <Cat layout={layout} height={78} />
          </FlexWidget>
          {props.state === 'data' && props.addTodoUrl != null ? (
            <FlexWidget style={{ height: 'match_parent', paddingTop: PADDING * scale }}>
              <AddButton
                layout={layout}
                size={32}
                destination={props.addTodoUrl}
                label={props.addTodoLabel ?? props.stateCta}
                isOnPlate
              />
            </FlexWidget>
          ) : null}
        </FlexWidget>
        <FlexWidget
          style={{
            width: 'match_parent',
            height: 0,
            flex: 1,
            paddingHorizontal: PADDING * scale,
            paddingTop: listPadding.top,
            paddingBottom: listPadding.bottom,
          }}
        >
          {notice == null ? (
            props.topTodos
              .slice(0, rowCount)
              .map((todo, index) => (
                <TodoRow key={todo.id ?? index} layout={layout} todo={todo} height={rowHeight} />
              ))
          ) : (
            <NoticeAction layout={layout} props={props} notice={notice} yarnSize={96} />
          )}
        </FlexWidget>
      </Layer>
    </Card>
  );
}

function getCalendarLabel(calendar: CalendarWidgetProps): string {
  return calendar.weeks.length === 0
    ? calendar.stateTitle
    : (calendar.completeDays?.label ?? calendar.summary);
}

const CALENDAR_GRID_STYLES = {
  small: { weekdaySize: 11, daySize: 11, weekdayHeight: 15, maxBand: 18 },
  medium: { weekdaySize: 11, daySize: 13, weekdayHeight: 16, maxBand: 24 },
  large: { weekdaySize: 12, daySize: 15, weekdayHeight: 18, maxBand: 28 },
} as const satisfies Record<AndroidWidgetSize, unknown>;

/** 숫자 높이의 절반쯤. SVG 글자는 밑줄 기준이라 이만큼 내려야 가운데에 온다 */
const TEXT_BASELINE_RATIO = 0.36;

function getDayTextStyle(day: CalendarWidgetDay, palette: Palette) {
  if (day.isToday) {
    return { color: WIDGET_ON_HERO_COLORS.text, weight: 700 };
  }
  return {
    complete: { color: palette.bandInk, weight: 600 },
    remaining: { color: palette.ink, weight: 700 },
    plain: { color: palette.muted, weight: 500 },
    outside: { color: palette.muted, weight: 500 },
  }[day.tone];
}

/** 한 달. 칸이 마흔 개가 넘어 그림 하나로 그린다 */
function CalendarGrid({
  layout,
  calendar,
  width,
  height,
}: {
  layout: Layout;
  calendar: CalendarWidgetProps;
  width: number;
  height: number;
}) {
  const { palette, scale, textScale } = layout;
  const style = CALENDAR_GRID_STYLES[layout.size];
  const textGrowth = Math.min(textScale, 1.1) * scale;
  const cellWidth = width / 7;
  const weekdayHeight = style.weekdayHeight * scale;
  const rowHeight = (height - weekdayHeight) / calendar.weeks.length;
  // 여섯 줄인 달에도 위아래 띠가 붙지 않는다
  const band = Math.min(style.maxBand * scale, rowHeight - 2);
  const daySize = Math.min(style.daySize * textGrowth, band * 0.86);

  const toText = (
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    weight: number,
  ) =>
    `<text x="${x}" y="${y + size * TEXT_BASELINE_RATIO}" font-size="${size}" font-weight="${weight}" fill="${color}">${text}</text>`;

  const weekdays = calendar.weekdayLabels.map((label, index) =>
    toText(
      label,
      (index + 0.5) * cellWidth,
      weekdayHeight / 2,
      style.weekdaySize * scale,
      palette.muted,
      500,
    ),
  );
  const weeks = calendar.weeks.flatMap((week, weekIndex) => {
    const centerY = weekdayHeight + (weekIndex + 0.5) * rowHeight;
    const bands = week.flatMap((day, index) => {
      if (day.tone !== 'complete' || day.joinsPrevious) {
        return [];
      }
      const lastIndex = week.findIndex(
        (other, otherIndex) => index <= otherIndex && !other.joinsNext,
      );
      const bandWidth = (lastIndex - index) * cellWidth + band;
      return [
        `<rect x="${(index + 0.5) * cellWidth - band / 2}" y="${centerY - band / 2}" width="${bandWidth}" height="${band}" rx="${band / 2}" fill="${palette.band}"/>`,
      ];
    });
    const today = week.flatMap((day, index) =>
      day.isToday
        ? [
            `<circle cx="${(index + 0.5) * cellWidth}" cy="${centerY}" r="${band / 2 + 1}" fill="${palette.today}"/>`,
          ]
        : [],
    );
    const numbers = week.flatMap((day, index) => {
      if (day.tone === 'outside') {
        return [];
      }
      const { color, weight } = getDayTextStyle(day, palette);
      return [toText(day.dayLabel, (index + 0.5) * cellWidth, centerY, daySize, color, weight)];
    });
    return [...bands, ...today, ...numbers];
  });

  return (
    <Drawing
      width={width}
      height={height}
      content={`<g font-family="sans-serif" text-anchor="middle">${[...weekdays, ...weeks].join('')}</g>`}
    />
  );
}

function PlateLabel({
  layout,
  text,
  size,
  weight = '600',
}: {
  layout: Layout;
  text: string;
  size: number;
  weight?: TextWidgetStyle['fontWeight'];
}) {
  return (
    <Label
      layout={layout}
      text={text}
      size={size}
      weight={weight}
      color={WIDGET_ON_HERO_COLORS.text}
      style={{ width: 'match_parent', adjustsFontSizeToFit: true }}
    />
  );
}

/** 첫 동기화 전에는 달력을 그릴 날짜와 언어를 몰라 안내만 보인다 */
function CalendarNotice({ layout, calendar }: { layout: Layout; calendar: CalendarWidgetProps }) {
  const { palette, scale, textScale, cardHeight, width } = layout;
  const footerHeight = 42 * scale * textScale;
  return (
    <Card layout={layout} label={getCalendarLabel(calendar)}>
      <Plate layout={layout} width={width} height={cardHeight - footerHeight} edge="bottom" />
      <Layer layout={layout} style={{ paddingHorizontal: PADDING * scale, paddingTop: 14 * scale }}>
        <NoticeTitle layout={layout} text={calendar.stateTitle} size={19} />
        <Fill direction="column" />
        <FlexWidget style={{ width: 'match_parent', height: footerHeight }}>
          <Label
            layout={layout}
            text={calendar.stateCta}
            size={14 * textScale}
            color={palette.ink}
            style={{ width: 'match_parent' }}
          />
        </FlexWidget>
      </Layer>
    </Card>
  );
}

function CalendarSmall({ layout, calendar }: { layout: Layout; calendar: CalendarWidgetProps }) {
  const { scale, cardHeight, width } = layout;
  const plateHeight = 46 * scale;
  const gridInset = { horizontal: 12 * scale, top: 3 * scale, bottom: 10 * scale };
  const isCurrent = calendar.state === 'data' || calendar.state === 'empty';
  return (
    <Card layout={layout} label={getCalendarLabel(calendar)}>
      <Plate layout={layout} width={width} height={plateHeight} edge="bottom" />
      <Layer layout={layout} style={{}}>
        <FlexWidget
          style={{
            width: 'match_parent',
            height: plateHeight,
            flexDirection: 'row',
            alignItems: 'center',
            paddingLeft: PADDING * scale,
            paddingRight: 12 * scale,
            paddingBottom: 4 * scale,
            flexGap: 8 * scale,
          }}
        >
          <Label
            layout={layout}
            text={calendar.monthLabel}
            size={17}
            weight="bold"
            color={WIDGET_ON_HERO_COLORS.text}
          />
          <Fill direction="row" />
          {isCurrent ? null : (
            <Label
              layout={layout}
              text={calendar.stateCta}
              size={12}
              color={WIDGET_ON_HERO_COLORS.text}
            />
          )}
          {calendar.completeDays == null ? null : (
            <FlexWidget
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                flexGap: 4 * scale,
                height: 24 * scale,
                paddingHorizontal: 8 * scale,
                borderRadius: 12 * scale,
                backgroundColor: WIDGET_ON_HERO_COLORS.button,
              }}
            >
              <Yarn layout={layout} size={16} />
              <Label
                layout={layout}
                text={calendar.completeDays.count}
                size={13}
                weight="bold"
                color={WIDGET_PALETTES.light.ink}
              />
            </FlexWidget>
          )}
        </FlexWidget>
        <FlexWidget style={{ paddingHorizontal: gridInset.horizontal, paddingTop: gridInset.top }}>
          <CalendarGrid
            layout={layout}
            calendar={calendar}
            width={width - gridInset.horizontal * 2}
            height={cardHeight - plateHeight - gridInset.top - gridInset.bottom}
          />
        </FlexWidget>
      </Layer>
    </Card>
  );
}

function CalendarMedium({ layout, calendar }: { layout: Layout; calendar: CalendarWidgetProps }) {
  const { scale, cardHeight, width } = layout;
  const plateWidth = MEDIUM_PLATE_WIDTH * scale;
  const gridPadding = 13 * scale;
  return (
    <Card layout={layout} label={getCalendarLabel(calendar)}>
      <Plate layout={layout} width={plateWidth} height={cardHeight} edge="right" />
      <Layer layout={layout} style={{ flexDirection: 'row' }}>
        <FlexWidget
          style={{
            width: plateWidth,
            height: 'match_parent',
            paddingLeft: PADDING * scale,
            paddingRight: 12 * scale,
            paddingTop: 8 * scale,
            paddingBottom: 8 * scale,
          }}
        >
          <PlateLabel layout={layout} text={calendar.monthLabel} size={34} weight="bold" />
          <PlateLabel layout={layout} text={calendar.summary} size={15} />
          {calendar.streakLabel == null ? null : (
            <PlateLabel layout={layout} text={calendar.streakLabel} size={12} />
          )}
          <Fill direction="column" />
          <Cat layout={layout} height={44} />
        </FlexWidget>
        <FlexWidget style={{ paddingLeft: gridPadding, paddingTop: gridPadding }}>
          <CalendarGrid
            layout={layout}
            calendar={calendar}
            width={width - plateWidth - gridPadding * 2}
            height={cardHeight - gridPadding * 2}
          />
        </FlexWidget>
      </Layer>
    </Card>
  );
}

function renderWidget(
  widgetInfo: WidgetInfo,
  { userId, openAppUrl }: Pick<Layout, 'userId' | 'openAppUrl'>,
  renderCard: (layout: Layout) => ReactNode,
): WidgetRepresentation {
  const size =
    ANDROID_WIDGET_DEFINITIONS.find(({ name }) => name === widgetInfo.widgetName)?.size ?? 'small';
  const card = getAndroidWidgetCard(
    {
      width: widgetInfo.width,
      height: widgetInfo.height,
      fontScale: widgetInfo.screenInfo.fontScale,
    },
    size,
  );
  // 목록 위젯의 한 칸으로 그려야 칸마다 다른 주소를 누를 수 있다
  const render = (palette: Palette) => (
    <FlexWidget style={{ width: 'match_parent', height: 'match_parent' }}>
      <ListWidget style={{ width: 'match_parent', height: 'match_parent' }}>
        {renderCard({ ...card, size, palette, userId, openAppUrl })}
      </ListWidget>
    </FlexWidget>
  );
  return { light: render(WIDGET_PALETTES.light), dark: render(WIDGET_PALETTES.dark) };
}

export function renderAndroidWidget(
  props: WidgetProps,
  widgetInfo: WidgetInfo,
  userId: string | null,
): WidgetRepresentation {
  const TodayCard = { small: TodaySmall, medium: TodayMedium, large: TodayLarge };

  return renderWidget(widgetInfo, { userId, openAppUrl: props.openAppUrl }, (layout) => {
    const Today = TodayCard[layout.size];
    return <Today layout={layout} props={props} />;
  });
}

export function renderAndroidCalendarWidget(
  calendar: CalendarWidgetProps,
  widgetInfo: WidgetInfo,
  userId: string | null,
): WidgetRepresentation {
  return renderWidget(widgetInfo, { userId, openAppUrl: calendar.openAppUrl }, (layout) => {
    if (calendar.weeks.length === 0) {
      return <CalendarNotice layout={layout} calendar={calendar} />;
    }
    return layout.size === 'small' ? (
      <CalendarSmall layout={layout} calendar={calendar} />
    ) : (
      <CalendarMedium layout={layout} calendar={calendar} />
    );
  });
}
