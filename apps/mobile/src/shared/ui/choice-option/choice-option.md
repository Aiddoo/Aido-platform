# ChoiceOption

까닭을 읽고 하나를 고르는 큰 줄입니다. heroui `RadioGroup.Item`과 `Radio`에 제목, 설명, 고른 테두리를 더합니다. 설정값처럼 이름만 보고 고르는 줄은 [`SettingsListGroup.Radio`](../settings-list-group/settings-list-group.md)를 씁니다.

## 사용법

```tsx
<RadioGroup value={todoHandling} onValueChange={handleTodoHandlingChange} isDisabled={isPending}>
  <ChoiceOption value="move" title={t('move.title')} description={t('move.description')}>
    <MoveTargetInput {...moveTargetProps} />
  </ChoiceOption>
  <ChoiceOption
    tone="danger"
    value="delete"
    title={t('deleteAll.title')}
    description={t('deleteAll.description')}
  />
</RadioGroup>
```

## Props

| Prop                      | 타입                    | 기본값      | 설명                                                      |
| ------------------------- | ----------------------- | ----------- | --------------------------------------------------------- |
| `value`                   | `string`                | -           | `RadioGroup`이 받는 값(필수)                              |
| `title`                   | `string`                | -           | 고르는 이름(필수)                                         |
| `description`             | `string`                | -           | 고르면 무엇이 되는지                                      |
| `tone`                    | `'default' \| 'danger'` | `'default'` | `danger`는 골랐을 때 테두리·제목·동그라미가 빨갛다        |
| `children`                | `ReactNode`             | -           | 골랐을 때만 아래에 보이는 다음 고르기. 누르는 자리 밖이다 |
| `className`               | `string`                | -           | 바깥 상자에 더하는 클래스                                 |
| `...RadioGroup.Item` 속성 | -                       | -           | `isDisabled`, `testID` 등은 누르는 자리로 넘어간다        |

## 접근성

- 줄 하나가 라디오 하나로 읽히고 이름은 제목과 설명을 이은 글입니다.
- `children` 안의 버튼은 라디오 밖에 있어 따로 읽히고 눌립니다.
