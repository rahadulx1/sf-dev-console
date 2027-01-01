import type { ComparisonStatus } from '@/lib/types';

export const STATUS_LABEL: Record<ComparisonStatus, string> = {
  new: 'New',
  changed: 'Changed',
  identical: 'No difference',
  'missing-source': 'Target only',
  unknown: 'Unknown',
};

export const STATUS_BADGE: Record<ComparisonStatus, string> = {
  new: 'badge-success',
  changed: 'badge-accent',
  identical: '',
  'missing-source': 'badge-danger',
  unknown: 'badge-warning',
};
