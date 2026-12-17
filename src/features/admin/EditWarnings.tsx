/** 규칙 경고 (노란색, UX 5.9 "인용 없는 항목은 노란 경고"). 색만으로 전하지 않게 ⚠ 글자를 함께 쓴다 */
export function EditWarnings({ warnings, label = "규칙 경고" }: { warnings: string[]; label?: string }) {
  if (warnings.length === 0) return null;
  return (
    <ul aria-label={label} className="mt-2 space-y-0.5 rounded-button bg-caution/15 px-3 py-2 text-caption text-amber-800 dark:text-amber-300">
      {warnings.map((w) => (
        <li key={w}>⚠ {w}</li>
      ))}
    </ul>
  );
}
