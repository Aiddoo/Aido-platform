import seatedArmImage from '@assets/images/mascot/mascot-seated-arm.webp';
import seatedBodyImage from '@assets/images/mascot/mascot-seated-body.webp';
import seatedTailImage from '@assets/images/mascot/mascot-seated-tail.webp';
import splashYarnImage from '@assets/images/splash-icon.png';
import { ANIMATION } from '@src/shared/constants/animation';
import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useFontScaleRatio } from '@src/shared/hooks/use-font-scale-ratio';
import { useIsReduceMotionEnabled } from '@src/shared/hooks/use-is-reduce-motion-enabled';
import { useLayoutSize } from '@src/shared/hooks/use-layout-size';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { Box, Image, ReadableContent, Text } from '@src/shared/ui';
import { type PropsWithChildren, useEffect, useEffectEvent, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Canvas, DashPathEffect, Path as SkiaPath } from 'react-native-skia';
import Svg, { Path } from 'react-native-svg';

import { LOGIN_STRAND_COLORS } from '../constants/login-hero.constants';
import {
  getLoginHeroGeometry,
  getLoginWavePath,
  LOGIN_WAVE_HEIGHT,
  type LoginHeroGeometry,
} from '../utils/login-hero.geometry';

/** 고양이의 꼬리·몸·팔과 실타래 */
const ART_LAYER_COUNT = 4;
const EASE_OUT = Easing.out(Easing.cubic);
/** 제목은 크기 단계 밖의 로고라 이 화면에만 둔다. 큰 글꼴에서도 고양이 자리를 남기려고 조금만 키운다 */
const TITLE_TYPE = { fontSize: 52, lineHeight: 60, letterSpacing: -2 } as const;
const MAX_TITLE_SCALE = 1.15;
const PANEL_RISE = 24;
const MIN_BOTTOM_INSET = 16;
/** 스플래시를 내리라고 알린 뒤 실제로 걷히기까지(Android 에뮬레이터에서 150~300ms). 그동안 화면은 스플래시와 같은 모습이다 */
const SPLASH_EXIT_MS = 250;
/** 그림이 늦어도 버튼은 이 안에 보인다 */
const MAX_ART_WAIT_MS = 1500;

interface LoginHeroProps {
  /** 그림이 모두 준비되고 자리가 정해졌을 때 한 번 부른다. 스플래시는 이때 내린다 */
  onReady: () => void;
}

/** 스플래시의 실타래에서 이어지는 로그인 첫 화면. 버튼은 `children`으로 받아 아래 흰 바탕에 둔다 */
export function LoginHero({ onReady, children }: PropsWithChildren<LoginHeroProps>) {
  const { t } = useTranslation('auth');
  const window = useAppWindow();
  const insets = useSafeAreaInsets();
  const titleScale = Math.min(useFontScaleRatio(), MAX_TITLE_SCALE);
  const isReduceMotionEnabled = useIsReduceMotionEnabled();
  const [stage, handleStageLayout] = useLayoutSize();
  const [title, handleTitleLayout] = useLayoutSize();
  const [panel, handlePanelLayout] = useLayoutSize();
  const [loadedLayerCount, setLoadedLayerCount] = useState(0);
  const [isWaitOver, setIsWaitOver] = useState(false);
  const entrance = useSharedValue(isReduceMotionEnabled ? 1 : 0);
  const unwound = useSharedValue(isReduceMotionEnabled ? 1 : 0);

  const { width, height } = stage ?? window;
  const geometry = getLoginHeroGeometry({
    width,
    height,
    topInset: insets.top,
    titleHeight: title?.height ?? 0,
    panelHeight: panel?.height ?? 0,
  });
  const isMeasured = stage != null && title != null && panel != null;
  const isReady = isWaitOver || (isMeasured && loadedLayerCount >= ART_LAYER_COUNT);

  useEffect(() => {
    const timer = setTimeout(() => setIsWaitOver(true), MAX_ART_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  const handleReady = useEffectEvent(() => {
    onReady();
    if (isReduceMotionEnabled) {
      entrance.set(1);
      unwound.set(1);
      return;
    }
    const { slow, emphasis } = ANIMATION.durationMs;
    entrance.set(withDelay(SPLASH_EXIT_MS, withTiming(1, { duration: slow, easing: EASE_OUT })));
    unwound.set(
      withDelay(SPLASH_EXIT_MS + slow, withTiming(1, { duration: emphasis, easing: EASE_OUT })),
    );
  });

  useEffect(() => {
    if (!isReady) {
      return;
    }
    handleReady();
    return () => {
      cancelAnimation(entrance);
      cancelAnimation(unwound);
    };
  }, [isReady, entrance, unwound]);

  const titleStyle = useAnimatedStyle(() => ({ opacity: entrance.get() }));
  const panelStyle = useAnimatedStyle(() => ({
    opacity: entrance.get(),
    transform: [{ translateY: (1 - entrance.get()) * PANEL_RISE }],
  }));

  return (
    <Box testID="login-hero" className="flex-1 bg-accent-hero" onLayout={handleStageLayout}>
      <ScrollView
        bounces={false}
        overScrollMode="never"
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerClassName="grow"
      >
        <Box style={{ height: geometry.panelTop }}>
          <Box
            className="justify-center px-4"
            style={{ height: geometry.titleBottom, paddingTop: insets.top }}
          >
            <Animated.View style={titleStyle}>
              <Box onLayout={handleTitleLayout}>
                <Text
                  weight="bold"
                  color="onSky"
                  align="center"
                  accessibilityRole="header"
                  style={{
                    fontSize: TITLE_TYPE.fontSize * titleScale,
                    lineHeight: TITLE_TYPE.lineHeight * titleScale,
                    letterSpacing: process.env.EXPO_OS === 'ios' ? TITLE_TYPE.letterSpacing : 0,
                  }}
                >
                  {t('login.appName')}
                </Text>
                <Text size="t3" weight="bold" color="onSky" align="center">
                  {t('login.slogan')}
                </Text>
              </Box>
            </Animated.View>
          </Box>
        </Box>

        <Animated.View className="grow bg-background" style={panelStyle}>
          <LoginHeroWave width={width} />
          <ReadableContent
            className="px-4 pt-6"
            style={{ paddingBottom: Math.max(insets.bottom, MIN_BOTTOM_INSET) }}
            onLayout={handlePanelLayout}
          >
            {children}
          </ReadableContent>
        </Animated.View>

        <LoginHeroStrand strand={geometry.strand} unwound={unwound} />
        <LoginHeroCat
          geometry={geometry}
          entrance={entrance}
          onLayerLoad={() => setLoadedLayerCount((count) => count + 1)}
        />
      </ScrollView>
    </Box>
  );
}

/** 버튼이 있는 바탕의 위쪽 물결 */
function LoginHeroWave({ width }: { width: number }) {
  const background = useResolvedColor('text-background');

  return (
    <Box
      pointerEvents="none"
      style={[styles.wave, { width, height: LOGIN_WAVE_HEIGHT, top: -LOGIN_WAVE_HEIGHT }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={width} height={LOGIN_WAVE_HEIGHT}>
        <Path d={getLoginWavePath(width)} fill={background} />
      </Svg>
    </Box>
  );
}

interface LoginHeroCatProps {
  geometry: LoginHeroGeometry;
  /** 0이면 실타래가 스플래시의 자리에 있고 1이면 제자리다 */
  entrance: SharedValue<number>;
  onLayerLoad: () => void;
}

/** 실타래를 안고 앉은 고양이. 스플래시에 실타래만 있어 공과 나머지를 따로 그린다 */
function LoginHeroCat({ geometry, entrance, onLayerLoad }: LoginHeroCatProps) {
  const { splashYarn, yarn, cat } = geometry;
  const splashOffsetY = splashYarn.y - yarn.y;
  const splashScale = splashYarn.diameter / yarn.diameter;

  const artStyle = useAnimatedStyle(() => {
    const remaining = 1 - entrance.get();
    return {
      transform: [
        { translateY: splashOffsetY * remaining },
        { scale: 1 + (splashScale - 1) * remaining },
      ],
    };
  });
  const catStyle = useAnimatedStyle(() => ({ opacity: entrance.get() }));

  return (
    <Box
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { transformOrigin: [yarn.x, yarn.y, 0] }, artStyle]}
      >
        <Animated.View style={[styles.mirrored, cat, catStyle]}>
          <Image
            testID="login-hero-art"
            source={seatedTailImage}
            style={StyleSheet.absoluteFill}
            onLoadEnd={onLayerLoad}
          />
          <Image
            testID="login-hero-art"
            source={seatedBodyImage}
            style={StyleSheet.absoluteFill}
            onLoadEnd={onLayerLoad}
          />
        </Animated.View>
        <Image
          testID="login-hero-art"
          source={splashYarnImage}
          contentFit="contain"
          style={[
            styles.layer,
            {
              left: yarn.x - yarn.diameter / 2,
              top: yarn.y - yarn.diameter / 2,
              width: yarn.diameter,
              height: yarn.diameter,
            },
          ]}
          onLoadEnd={onLayerLoad}
        />
        <Animated.View style={[styles.mirrored, cat, catStyle]}>
          <Image
            testID="login-hero-art"
            source={seatedArmImage}
            style={StyleSheet.absoluteFill}
            onLoadEnd={onLayerLoad}
          />
        </Animated.View>
      </Animated.View>
    </Box>
  );
}

interface LoginHeroStrandProps {
  strand: LoginHeroGeometry['strand'];
  /** 0이면 실이 감겨 있고 1이면 다 풀렸다 */
  unwound: SharedValue<number>;
}

/** 실타래에서 왼쪽으로 풀려 나가는 실. 경로는 공에서 끝나 앞쪽을 잘라 두었다가 편다 */
function LoginHeroStrand({ strand, unwound }: LoginHeroStrandProps) {
  const { path, box, strokeWidth } = strand;
  const start = useDerivedValue(() => 1 - unwound.get());
  const line = { path, start, style: 'stroke', strokeCap: 'round', strokeJoin: 'round' } as const;

  return (
    <Canvas
      style={[styles.layer, box]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SkiaPath {...line} strokeWidth={strokeWidth} color={LOGIN_STRAND_COLORS.thread} />
      <SkiaPath {...line} strokeWidth={strokeWidth / 2} color={LOGIN_STRAND_COLORS.twist}>
        <DashPathEffect intervals={[strokeWidth * 0.34, strokeWidth * 0.5]} />
      </SkiaPath>
    </Canvas>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute' },
  wave: { position: 'absolute', left: 0 },
  // 원본은 오른쪽을 본다. 실이 풀리는 왼쪽을 보게 뒤집는다
  mirrored: { position: 'absolute', transform: [{ scaleX: -1 }] },
});
