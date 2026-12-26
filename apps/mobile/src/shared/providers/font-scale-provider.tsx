import type { ObservableSyncStorage } from '@src/core/ports/observable-sync-storage';
import { deviceSyncStorage } from '@src/shared/infra/storage/device-sync-storage';
import type { FontScale } from '@src/shared/preferences/font-scale.preference';
import { fontScaleStoredValue } from '@src/shared/preferences/schemas/font-scale-storage.schema';
import { useStoredValueIn } from '@src/shared/storage/use-stored-value';
import { getTextVariables } from '@src/shared/ui/text/text-metrics';
import { noop } from 'es-toolkit';
import { createContext, type PropsWithChildren, use } from 'react';
import { ScopedVariables } from 'uniwind';

interface FontScaleContextValue {
  fontScale: FontScale;
  setFontScale: (scale: FontScale) => void;
}

const FontScaleContext = createContext<FontScaleContextValue | null>(null);

interface FontScaleProviderProps extends PropsWithChildren {
  syncStorage?: ObservableSyncStorage;
}

/** 글자 크기 설정이 `--text-*` 변수의 값을 바꿔 우리 글자와 heroui 글자가 함께 따라간다 */
export function FontScaleProvider({
  children,
  syncStorage = deviceSyncStorage,
}: FontScaleProviderProps) {
  const [fontScale, setFontScale] = useStoredValueIn(syncStorage, fontScaleStoredValue);

  return (
    <FontScaleContext value={{ fontScale, setFontScale }}>
      <ScopedVariables variables={getTextVariables(fontScale)}>{children}</ScopedVariables>
    </FontScaleContext>
  );
}

// 아이콘·스켈레톤이 Provider 없는 테스트에서도 그려져야 한다
const DEFAULT_CONTEXT: FontScaleContextValue = {
  fontScale: 'medium',
  setFontScale: noop,
};

export function useFontScale(): FontScaleContextValue {
  const context = use(FontScaleContext);
  return context ?? DEFAULT_CONTEXT;
}
