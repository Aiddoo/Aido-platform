/** 하늘 장면이 그려지기 전과 가장자리에 비치는 바탕. 하늘은 테마와 무관하게 어두워 다크에서 밝아지는 토큰을 쓰지 않는다 */
export const SKY_BACKDROP_COLOR = '#212121';

/** 해 둘레의 번짐과 해 자체의 노랑. 해 궤도가 쓴다 */
export const SUN_COLORS = { glow: '#FFE29A', yellow: '#FFD54A' } as const;

export const UV_METER_COLORS = ['#4ADE80', '#FACC15', '#FB923C', '#EF4444', '#A855F7'] as const;
export const AIR_METER_COLORS = ['#4ADE80', '#FACC15', '#FB923C', '#EF4444'] as const;

/** 하늘 위 글자의 옅은 그림자. 밝은 구름 위에서도 읽히게 한다 */
export const SKY_TEXT_SHADOW = {
  textShadowColor: 'rgba(0,0,0,0.2)',
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 12,
} as const;

/** 하늘색 카드 면의 불투명도. 가장 밝은 하늘에서도 본문과 옅은 버튼의 글자가 4.5:1을 넘는다 */
const SKY_CARD_FACE_ALPHA = 0.74;

/** 하늘색 카드 위의 색. 주황과 파랑은 하늘색과 부딪혀 모두 흰색의 진하기로만 나눈다 */
const SKY_CARD_COLORS = {
  '--foreground': '#ffffff',
  '--muted': 'rgba(255,255,255,0.88)',
  '--accent': '#ffffff',
  '--accent-soft': 'rgba(255,255,255,0.16)',
  '--accent-soft-foreground': '#ffffff',
  '--accent-face-muted': 'rgba(255,255,255,0.22)',
  '--info': '#ffffff',
  '--danger-soft-foreground': '#ffffff',
  '--default': 'rgba(255,255,255,0.14)',
  '--separator': 'rgba(255,255,255,0.14)',
  '--track': 'rgba(255,255,255,0.22)',
  '--outline': 'rgba(255,255,255,0.75)',
} as const;

/** 하늘 위에서 바꿔 끼울 토큰. 투명도 줄이기를 켰으면 하늘이 비치지 않는 면을 쓴다 */
export function getSkyCardColors(tint: string, { isOpaque }: { isOpaque: boolean }) {
  return {
    ...SKY_CARD_COLORS,
    '--overlay': isOpaque ? `rgb(${tint})` : `rgba(${tint},${SKY_CARD_FACE_ALPHA})`,
  };
}
