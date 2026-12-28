# Button

일을 시키는 버튼이다. heroui `Button`에 우리 면 색과 높이, 기다리는 표시를 더했다. 글자만 있는 조용한 버튼은 `TextButton`, 아이콘만 있는 버튼은 `IconButton`이다.

## 사용법

```tsx
<Button onPress={save}>{t('actions.save')}</Button>
<Button size="sm" variant="secondary" onPress={accept}>{t('list.accept')}</Button>
<Button isLoading={mutation.isPending} onPress={submit}>{t('actions.submit')}</Button>

<Button variant="tertiary" onPress={copy}>
  <CopyIcon width={iconSize} height={iconSize} colorClassName="text-foreground" />
  <Button.Label>{t('actions.copy')}</Button.Label>
</Button>
```

글자만 넣으면 `Button.Label`로 감싸진다. 아이콘과 나란히 둘 때는 `Button.Label`을 직접 쓴다. 색과 크기는 버튼이 정한다.

## Props

heroui `Button`의 속성을 그대로 받는다. 누르는 느낌(`animation`, `feedbackVariant`)과 `background`, `isIconOnly`는 뺐다.

| Prop        | 타입                                                 | 기본값      | 설명                                                                    |
| ----------- | ---------------------------------------------------- | ----------- | ----------------------------------------------------------------------- |
| `variant`   | `'primary' \| 'secondary' \| 'tertiary' \| 'danger'` | `'primary'` | 아래 표                                                                 |
| `size`      | `'sm' \| 'md' \| 'lg'`                               | `'lg'`      | 아래 표                                                                 |
| `isLoading` | `boolean`                                            | `false`     | 재입력을 막고 화면 읽기 도구에 처리 중임을 알린다. 글자와 폭을 유지한다 |

| `variant`   | 면        | 쓰는 곳                          |
| ----------- | --------- | -------------------------------- |
| `primary`   | 주황      | 화면의 주 행동 하나              |
| `secondary` | 연한 주황 | 주 행동이 아니지만 권하는 행동   |
| `tertiary`  | 회색      | 그 밖의 행동, 목록의 거절과 취소 |
| `danger`    | 빨강      | 되돌릴 수 없는 일의 마지막 확인  |

| `size` | 보이는 높이 | 누르는 높이 | 쓰는 곳                    |
| ------ | ----------- | ----------- | -------------------------- |
| `sm`   | 36          | 44          | 목록 줄 끝, 카드와 안내 줄 |
| `md`   | 44          | 44          | 화면 중간                  |
| `lg`   | 54          | 54          | 화면과 시트 아래           |

## 동작

- 높이는 최소값이다. 글이 길거나 글자가 크면 두 줄이 되며 버튼이 늘어난다. `h-*`로 높이를 못 박지 않는다.
- 폭은 부모가 정한다. 세로로 쌓으면 가득 차고 가로로 놓으면 글자만큼이다. 줄이려면 `className="self-start"`를 준다.
- 기다리는 동안은 눌리지 않고 스크린 리더에 바쁨으로 읽힌다.
- 누를 수 없는 버튼은 면이 `track`으로 바뀌고 글자만 흐려진다. 글자 대비는 라이트 5.43:1, 다크 6.08:1이다.

## ButtonGroup

버튼 두 개를 같은 폭으로 둔다. 권하는 버튼이 오른쪽이고, 가장 큰 글자에서는 위아래로 쌓으며 권하는 버튼이 위로 온다. 나머지 props는 바깥 묶음(`Box`)이 그대로 받는다.

```tsx
<ButtonGroup
  primary={<Button onPress={save}>{t('actions.save')}</Button>}
  secondary={
    <Button variant="tertiary" onPress={close}>
      {t('actions.cancel')}
    </Button>
  }
/>
```

## ActionBar

읽고 누르기만 하는 화면의 아래 버튼 자리다. 버튼, `ButtonGroup`, 버튼과 `TextButton`을 넣는다. 스크롤 밖 아래에 둔다. `Box`의 속성을 그대로 받고 `gap`의 기본값은 8이다.

```tsx
<ActionBar>
  <Button onPress={done}>{t('welcome.done')}</Button>
</ActionBar>
```

- 옆 16, 아래는 안전 영역 + 8을 띄운다. 안전 영역이 없으면 16이다. `KeyboardAdaptiveButton`과 같은 자리에 온다.
- 넓은 화면에서는 읽기 폭(`ReadableContent`)에서 멈춘다. 부모에 아래와 가로 `SafeAreaView`를 두지 않는다.

## KeyboardAdaptiveButton

입력 칸이 있는 화면의 아래 버튼이다. `Button`의 속성에서 모양(`size`, `className`, `style`)만 뺐다. `FormScrollView`와 `FormStepLayout`의 `footer`로 넘긴다.

```tsx
<KeyboardAdaptiveButton onPress={submit}>{t('signUp.submit')}</KeyboardAdaptiveButton>
```

- 키보드가 닫히면 옆 16, 아래는 안전 영역 + 8을 띄우고 모서리가 둥글다.
- 키보드가 열리면 따라 올라간다. 좁은 창에서는 창 폭을 채우고, 넓은 창에서는 읽기 폭으로 내용과 같은 자리에 온다. `isSticky={false}`면 따라가지 않는다.
- 가로 안전 영역과 읽기 폭은 늘 스스로 잡는다. 부모에 가로 `SafeAreaView`나 `ReadableContent`를 두지 않는다.
- 키보드가 열렸을 때의 높이를 폼에 알려, 폼이 고른 칸 전체를 버튼 위로 올린다.
