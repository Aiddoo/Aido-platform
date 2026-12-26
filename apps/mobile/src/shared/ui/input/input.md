# Input

한 줄 입력 칸입니다. RN `TextInput`에 이름, 테두리, 오류 문장 줄을 더합니다. 카드로 한 번 더 싸지 않고 화면 바탕에 바로 둡니다.

## 사용법

```tsx
<Input
  ref={ref}
  label={t('auth:signUp.emailLabel')}
  placeholder={t('auth:signUp.emailPlaceholder')}
  value={value}
  onChange={onChange}
  isInvalid={error != null}
  errorMessage={resolveValidationMessage(error, { default: 'email.invalid' })}
/>
```

## Props

| Prop                | 타입                      | 기본값  | 설명                                                                  |
| ------------------- | ------------------------- | ------- | --------------------------------------------------------------------- |
| `value`             | `string`                  | -       | 입력값(필수)                                                          |
| `onChange`          | `(value: string) => void` | -       | 글자가 바뀌면 부른다(필수)                                            |
| `label`             | `string`                  | -       | 칸 위의 이름. 읽기 도구도 이 이름으로 읽는다                          |
| `isDisabled`        | `boolean`                 | `false` | 쓸 수 없는 칸. 투명도 0.5                                             |
| `isInvalid`         | `boolean`                 | `false` | 테두리와 이름을 빨강으로 바꾼다                                       |
| `errorMessage`      | `string`                  | -       | 칸 아래 오류 문장. 나올 때 읽기 도구가 한 번 읽는다                   |
| `counter`           | `ReactNode`               | -       | 오류 문장 줄의 오른쪽(글자 수)                                        |
| `hasErrorMessage`   | `boolean`                 | `true`  | 오류 문장 줄을 둘지. 비밀번호 규칙처럼 다른 안내가 대신 알리면 끈다   |
| `right`             | `ReactNode`               | -       | 칸 안 오른쪽(비밀번호 보기 버튼)                                      |
| `className`         | `string`                  | -       | 상자에 더하는 클래스                                                  |
| `...TextInputProps` | -                         | -       | `keyboardType`, `autoComplete`, `submitBehavior` 등은 그대로 넘어간다 |

## 모양

- 상자는 최소 높이 52, 모서리 `rounded-field`(14), 테두리 1.5다. 테두리는 평소 `field-border`, 적는 동안 `accent`, 오류면 `danger-soft-foreground`다. `TextArea`의 `filled`와 `fieldBoxVariants`를 함께 쓴다.
- 오류 문장 줄은 비어 있어도 한 줄을 차지해 오류가 나와도 아래가 밀리지 않는다. 문장이 길거나 글자를 크게 해 두 줄이 되면 그만큼 늘고, 키보드 시트와 폼에 칸 높이를 다시 알린다.
- 안내 글자 색은 `placeholderTextColorClassName`으로 준다. uniwind는 네이티브에서 `placeholder:` 클래스를 버린다.

## 글자 크기

글자는 앱 글자 크기 설정의 `b1`(17)을 따르고 OS 글꼴 배율은 끈다(`allowFontScaling={false}`). `text-(length:--text-b1)`로 크기만 준다. 줄 높이까지 주면 iOS의 한 줄 칸에서 글자가 위아래로 치우친다. 높이는 `min-h`라 글자가 커지면 칸도 자란다.
