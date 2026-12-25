import {
  createHeartFlight,
  getHeartFlightDurationMs,
  getHeartPaint,
  getHeartPose,
  getHeartTail,
} from './todo-comment-heart-flight.geometry';

const STAGE = { x: 0, y: 100, width: 390, height: 700 };
const TAP = { x: 200, y: 300 };
const BUTTON = { x: 60, y: 340, width: 18, height: 18 };
const COMPOSER_TOP = 740;

function createFlight(overrides: Partial<Parameters<typeof createHeartFlight>[0]> = {}) {
  return createHeartFlight({
    stage: STAGE,
    tap: TAP,
    button: BUTTON,
    composerTop: COMPOSER_TOP,
    ...overrides,
  });
}

describe('createHeartFlight', () => {
  it('캔버스는 누른 자리와 하트 단추를 감싸는 네모에 사방 64pt만 더한 크기다', () => {
    // When
    const { frame } = createFlight();

    // Then
    expect(frame).toEqual({ x: 5, y: 136, width: 131 + 128, height: 49 + 128 });
  });

  it.each([
    ['쓰는 칸 뒤에 있으면', { composerTop: 348 }],
    ['면 위로 벗어났으면', { button: { ...BUTTON, y: 80 } }],
    ['면 아래로 벗어났으면', { button: { ...BUTTON, y: 800 }, composerTop: 900 }],
  ])('하트 단추가 %s 날아갈 길이 없다', (_reason, overrides) => {
    // When
    const flight = createFlight(overrides);

    // Then
    expect(flight.road).toBeNull();
    expect(flight.frame).toMatchObject({ width: 128, height: 128 });
  });

  it('하트 단추의 가운데가 쓰는 칸의 위 끝에 닿아 있으면 아직 보이는 것이라 날아간다', () => {
    // When
    const { road } = createFlight({ composerTop: 349 });

    // Then
    expect(road).not.toBeNull();
  });
});

describe('getHeartPose', () => {
  it('누른 자리에서 68pt로 시작해 하트 단추의 가운데에 19pt로 내려앉는다', () => {
    // Given
    const flight = createFlight();

    // When
    const first = getHeartPose(flight, 0);
    const last = getHeartPose(flight, getHeartFlightDurationMs(flight.road));

    // Then
    expect({ x: first.x, y: first.y, size: first.scale * 24 }).toEqual({ x: 195, y: 64, size: 68 });
    expect(last.x + flight.frame.x).toBeCloseTo(69);
    expect(last.y + flight.frame.y + STAGE.y).toBeCloseTo(349);
    expect(last.scale * 24).toBeCloseTo(19);
    expect(last.rotateRadians).toBeCloseTo(0);
  });

  it('길이 없으면 끝까지 누른 자리에 제 크기로 머문다', () => {
    // Given
    const flight = createFlight({ composerTop: 0 });

    // When
    const pose = getHeartPose(flight, getHeartFlightDurationMs(flight.road));

    // Then
    expect(pose).toMatchObject({ ...flight.start, scale: 68 / 24 });
  });
});

describe('getHeartPaint', () => {
  it('테두리를 다 그린 뒤 색이 차고, 끝나는 때에는 남김없이 사라진다', () => {
    // Given
    const flight = createFlight();

    // When
    const start = getHeartPaint(flight, 0);
    const filled = getHeartPaint(flight, 430);
    const end = getHeartPaint(flight, getHeartFlightDurationMs(flight.road));

    // Then
    expect(start).toEqual({ outline: 0, fill: 0, winding: 0, opacity: 1 });
    expect(filled).toEqual({ outline: 1, fill: 1, winding: 1, opacity: 1 });
    expect(end.opacity).toBe(0);
  });

  it('날지 않는 하트도 끝나는 때에는 사라진다', () => {
    // Given
    const flight = createFlight({ composerTop: 0 });

    // When
    const { opacity } = getHeartPaint(flight, getHeartFlightDurationMs(flight.road));

    // Then
    expect(opacity).toBe(0);
  });
});

describe('getHeartTail', () => {
  it('날아가는 동안에만 하트까지 이어진 실이 있다', () => {
    // Given
    const flight = createFlight();
    const { x, y } = getHeartPose(flight, 660);

    // When
    const tail = getHeartTail(flight, 660);

    // Then
    expect(tail.at(-1)?.x).toBeCloseTo(x);
    expect(tail.at(-1)?.y).toBeCloseTo(y);
    expect(getHeartTail(flight, 500)).toEqual([]);
    expect(getHeartTail(flight, 820)).toEqual([]);
  });
});
