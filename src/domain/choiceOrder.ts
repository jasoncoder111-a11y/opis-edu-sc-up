/**
 * 선택지를 학습자에게 보여 줄 순서. 작성된 순서를 그대로 쓰면 정답이 한 자리(가운데 등)에 몰려
 * 내용을 읽지 않고도 맞힐 수 있다(직접 작성 37건: 가운데 57%). 그래서 화면에 그릴 때 섞는다.
 *
 * 무작위가 아니라 선택지 id로 정해지는 고정된 섞기다:
 * - 같은 장면은 새로 고침해도·다른 사람에게도 같은 순서 → 서버 렌더링과 화면이 어긋나지 않고, "B를 골랐다" 같은 이야기가 통한다
 * - 정답 위치는 장면마다 id에 따라 흩어진다
 * 콘텐츠(작성 순서)는 바꾸지 않는다. 검수 화면은 작성 순서 그대로 보인다.
 */
export function displayOrder<T extends { id: string }>(choices: readonly T[]): T[] {
  return choices
    .map((c) => ({ c, key: hash(c.id) }))
    .sort((a, b) => a.key - b.key || (a.c.id < b.c.id ? -1 : a.c.id > b.c.id ? 1 : 0))
    .map((x) => x.c);
}

/** FNV-1a 32비트 + 마무리 섞기(뒤 글자 하나만 다른 id도 고르게 흩어지게) */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
