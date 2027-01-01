import type { MemberRef } from '@/lib/types';

function read(problem: string): MemberRef | undefined {
  let match = /\bno (\w+) named ([\w.-]+?)\.? found/i.exec(problem);
  // "No MODULE named markup://c:name" is how a missing child component is reported.
  const module = /No MODULE named markup:\/\/c:(\w+)/i.exec(problem);
  if (module) return { type: 'LightningComponentBundle', fullName: module[1] };
  if (match) return { type: match[1], fullName: match[2] };
  match = /referenced as '(\w+)'/.exec(problem);
  if (match) return { type: 'ApexClass', fullName: match[1] };
  match = /Invalid type: ([\w.]+)/.exec(problem);
  if (!match) return undefined;
  const parts = match[1].split('.').filter((part) => part !== 'Schema');
  // Anything after the first part is an inner class of it.
  return parts[0] ? { type: parts[0].endsWith('__c') ? 'CustomObject' : 'ApexClass', fullName: parts[0] } : undefined;
}

/** The components a failed deployment says it could not find. */
export function missingFromFailures(failures: { problem?: string }[]): MemberRef[] {
  const found = new Map<string, MemberRef>();
  for (const failure of failures) {
    const ref = read(failure.problem ?? '');
    if (ref) found.set(`${ref.type}:${ref.fullName}`, ref);
  }
  return [...found.values()];
}
