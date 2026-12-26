// 하늘 장면 위 날씨 카드에서만 쓰는 시안 색. 흰 글자·선은 on-sky 토큰을 쓴다

/** 하늘 장면이 그려지기 전과 가장자리에 비치는 바탕. 하늘은 테마와 무관하게 어두워 다크에서 밝아지는 토큰을 쓰지 않는다 */
export const SKY_BACKDROP_COLOR = '#212121';

/** 특보 카드는 같은 유리 카드를 주황으로 물들인다. */
export const ALERT_SURFACE_COLORS = {
  light: 'rgba(150,60,20,0.32)',
  dark: 'rgba(255,138,61,0.16)',
  opaque: '#3A2414',
  edge: 'rgba(255,210,170,0.45)',
} as const;
export const ALERT_GLYPH_COLORS = { triangle: '#FFC48F', mark: '#3A2210' } as const;

export const PRECIPITATION_CHANCE_TEXT_CLASS = 'text-[#8FD0FF]';
/** 하늘 위 글에서 더위를 알리는 살구색. 특보 그림과 같은 색이다 */
export const HEAT_TEXT_CLASS = 'text-[#FFC48F]';
export const TODO_DOT_COLOR = '#FF8A65';

export const NEXT_HOUR_CHART_COLORS = { line: '#9AD5FF', area: '#7CC8FF' } as const;

/** 해 둘레의 번짐과 해 자체의 노랑. 해 그림(`WeatherIcon`)과 해 궤도의 해 점이 같은 노랑을 쓴다 */
export const SUN_COLORS = { glow: '#FFE29A', yellow: '#FFD54A' } as const;

export const UV_METER_COLORS = ['#4ADE80', '#FACC15', '#FB923C', '#EF4444', '#A855F7'] as const;
export const AIR_METER_COLORS = ['#4ADE80', '#FACC15', '#FB923C', '#EF4444'] as const;

export const ALERT_GLYPH_BACKGROUND_CLASS = 'bg-[rgba(255,170,90,0.28)]';

export const HERO_TEXT_SHADOW_COLOR = 'rgba(0,0,0,0.08)';
