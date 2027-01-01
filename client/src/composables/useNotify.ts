import { useToast } from 'primevue/usetoast';
import { errorMessage } from '@/lib/api';

export interface NotifyAction {
  label: string;
  run: () => void;
}

const LIFETIME = { success: 4500, info: 6000, error: 9000 };

/** Non-blocking feedback. A message may carry one follow-up action. */
export function useNotify() {
  const toast = useToast();
  const push = (severity: 'success' | 'info' | 'error', summary: string, detail?: string, action?: NotifyAction) =>
    toast.add({ severity, summary, detail, life: LIFETIME[severity], action } as Parameters<typeof toast.add>[0]);
  return {
    success: (title: string, detail?: string, action?: NotifyAction) => push('success', title, detail, action),
    info: (title: string, detail?: string, action?: NotifyAction) => push('info', title, detail, action),
    error: (error: unknown, detail?: string, action?: NotifyAction) => push('error', errorMessage(error), detail, action),
  };
}
