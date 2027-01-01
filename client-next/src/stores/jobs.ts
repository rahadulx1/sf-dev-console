import { defineStore } from 'pinia';
import { ref } from 'vue';

/**
 * Deployments run asynchronously in Salesforce and are only addressable by job ID, so the
 * application tracks the ones it started for the life of the window. Retrievals are tracked
 * by the server instead and read back from /api/retrievals.
 */
export interface DeployJob {
  id: string;
  org: string;
  label: string;
  startedAt: number;
  status: 'running' | 'success' | 'failed';
  detail?: string;
}

export const useJobsStore = defineStore('jobs', () => {
  const jobs = ref<DeployJob[]>([]);

  function trackDeploy(job: Omit<DeployJob, 'startedAt' | 'status'>) {
    if (jobs.value.some((existing) => existing.id === job.id)) return;
    jobs.value = [...jobs.value, { ...job, startedAt: Date.now(), status: 'running' }];
  }

  function dismissDeploy(id: string) {
    jobs.value = jobs.value.filter((job) => job.id !== id);
  }

  function updateDeploy(id: string, status: DeployJob['status'], detail?: string) {
    const job = jobs.value.find((existing) => existing.id === id);
    if (!job || job.status === status) return;
    jobs.value = jobs.value.map((existing) => (existing.id === id ? { ...existing, status, detail } : existing));
    // Finished jobs linger briefly so the outcome is visible, then clear themselves.
    if (status !== 'running') setTimeout(() => dismissDeploy(id), 20_000);
  }

  return { jobs, trackDeploy, updateDeploy, dismissDeploy };
});
