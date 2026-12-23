import { debounce } from 'es-toolkit';
import { useEffect, useState } from 'react';

const SETTLE_DELAY_MS = 300;

/** 입력칸에 보일 `query`와, 입력이 멈춘 뒤 서버에서 찾을 `settledQuery`를 나눈다 */
export function useSearchQuery() {
  const [query, setQuery] = useState('');
  const [settledQuery, setSettledQuery] = useState('');
  const [settleLater] = useState(() => debounce(setSettledQuery, SETTLE_DELAY_MS));

  useEffect(() => () => settleLater.cancel(), [settleLater]);

  // 검색 버튼이나 최근 검색어처럼 다 정해진 글은 기다리지 않는다
  const submitQuery = (text: string) => {
    settleLater.cancel();
    setQuery(text);
    setSettledQuery(text);
  };

  const changeQuery = (text: string) => {
    // 다 지웠을 때 기다리면 앞 결과가 잠깐 남아 보인다
    if (text.trim() === '') {
      submitQuery(text);
      return;
    }
    setQuery(text);
    settleLater(text);
  };

  return { query, settledQuery, changeQuery, submitQuery };
}
