import type { ComparisonRow, MemberRef, Selection } from '@/lib/types';

/** Selections with `refs` added. A type already selected as a whole is left alone. */
function withMembers(selections: Selection[], refs: MemberRef[]): Selection[] {
  const next = new Map(selections.map((selection) => [selection.type, new Set(selection.members)]));
  for (const { type, fullName } of refs) {
    const members = next.get(type) ?? new Set<string>();
    if (!members.has('*')) next.set(type, members.add(fullName));
  }
  return [...next].map(([type, members]) => ({ type, members: [...members] }));
}

/** The types Metadata API format keeps inside an object's file. */
const IN_OBJECT = new Set(['CustomField', 'ValidationRule', 'RecordType', 'ListView', 'WebLink', 'CompactLayout', 'FieldSet', 'BusinessProcess']);

/** Whether ticking `row` deploys `ref`, either as the row itself or inside the row's file. */
export function rowHolds(row: ComparisonRow, { type, fullName }: MemberRef): boolean {
  if (row.type === type && row.fullName === fullName) return true;
  if (type === 'CustomLabel') return row.files.some((file) => file.endsWith('labels/CustomLabels.labels'));
  if (!IN_OBJECT.has(type)) return false;
  const object = fullName.split('.')[0];
  return row.files.some((file) => file.endsWith(`objects/${object}.object`));
}

/**
 * Selections with `refs` added. Where that brings back a row the user had unticked, everything
 * else the row stood for is dropped first, so only what is being added comes with it.
 */
export function selectionsAdding(selections: Selection[], unticked: ComparisonRow[], refs: MemberRef[]): Selection[] {
  const returning = unticked.filter((row) => refs.some((ref) => rowHolds(row, ref)));
  const kept = selections
    .map(({ type, members }) => ({ type, members: members.filter((fullName) => !returning.some((row) => rowHolds(row, { type, fullName }))) }))
    .filter((selection) => selection.members.length);
  return withMembers(kept, refs);
}
