import type { ComparisonRow, MemberRef, Selection } from '@/lib/types';

/** Selections with `refs` added. A type already selected as a whole is left alone. */
export function withMembers(selections: Selection[], refs: MemberRef[]): Selection[] {
  const next = new Map(selections.map((selection) => [selection.type, new Set(selection.members)]));
  for (const { type, fullName } of refs) {
    const members = next.get(type) ?? new Set<string>();
    if (!members.has('*')) next.set(type, members.add(fullName));
  }
  return [...next].map(([type, members]) => ({ type, members: [...members] }));
}

/** Whether ticking `row` deploys `ref`, either as the row itself or inside the row's file. */
export function rowHolds(row: ComparisonRow, { type, fullName }: MemberRef): boolean {
  if (row.type === type && row.fullName === fullName) return true;
  if (type === 'CustomLabel') return row.files.some((file) => file.endsWith('labels/CustomLabels.labels'));
  const object = fullName.split('.')[0];
  return fullName.includes('.') && row.files.some((file) => file.endsWith(`objects/${object}.object`));
}
