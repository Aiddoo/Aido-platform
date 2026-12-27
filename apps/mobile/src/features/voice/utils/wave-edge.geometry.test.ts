import { getWaveEdgePath, WAVE_EDGE } from './wave-edge.geometry';

describe('getWaveEdgePath', () => {
  it.each([
    ['딱 두 물결이면 두 번 그린다', WAVE_EDGE.length * 2, 2],
    ['조금이라도 넘치면 한 번 더 그려 끝까지 덮는다', WAVE_EDGE.length * 2 + 1, 3],
  ])('%s', (_name, width, expected) => {
    // When
    const path = getWaveEdgePath(width);

    // Then
    // 물결 하나는 내려갔다 올라오는 곡선 둘이다
    expect(path.split('q')).toHaveLength(expected * 2 + 1);
  });
});
