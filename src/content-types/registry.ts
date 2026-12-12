/**
 * 학습 형식 레지스트리 (OCP, TRD 14.2).
 * 새 형식(마이크로카드·튜터)은 폴더를 추가하고 register만 하면 된다.
 */
export interface ContentType<T> {
  kind: string;
  label: string;
  validate(item: T): string[];
  href(item: T): string;
}

const registry = new Map<string, ContentType<unknown>>();

export function registerContentType<T>(type: ContentType<T>): void {
  if (registry.has(type.kind)) throw new Error(`이미 등록된 학습 형식: ${type.kind}`);
  registry.set(type.kind, type as ContentType<unknown>);
}

export function getContentType<T>(kind: string): ContentType<T> | undefined {
  return registry.get(kind) as ContentType<T> | undefined;
}

export function listContentTypes(): ContentType<unknown>[] {
  return [...registry.values()];
}
