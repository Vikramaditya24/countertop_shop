import type { Job } from '../../api';
import type { JobService } from '../contracts';
import type { KeyValueStore } from './quoteService';

const STORAGE_KEY = 'counterquote.jobs.v1';

const seed = (): Job[] => {
  const now = new Date().toISOString();
  return [
    { id: 1, customerName: 'Sample: Kitchen', material: 'Granite', createdDate: now },
    { id: 2, customerName: 'Sample: Bathroom', material: 'Quartz', createdDate: now },
  ];
};

/** Local-only job service (same contract as the HTTP one) so the app runs with no backend. */
export function createLocalJobService(store: KeyValueStore = window.localStorage, latencyMs = 120): JobService {
  const wait = () => new Promise((r) => setTimeout(r, latencyMs));
  const read = (): Job[] => {
    try {
      const parsed: unknown = JSON.parse(store.getItem(STORAGE_KEY) ?? 'null');
      if (Array.isArray(parsed)) return parsed as Job[];
    } catch { /* fall through to seed */ }
    const jobs = seed();
    store.setItem(STORAGE_KEY, JSON.stringify(jobs));
    return jobs;
  };
  const write = (jobs: Job[]) => store.setItem(STORAGE_KEY, JSON.stringify(jobs));

  return {
    async listJobs() { await wait(); return [...read()].sort((a, b) => b.id - a.id); },
    async getJob(id) {
      await wait();
      const job = read().find((j) => j.id === id);
      if (!job) throw new Error(`Job ${id} not found`);
      return job;
    },
    async createJob(input) {
      await wait();
      if (!input.customerName.trim()) throw new Error('Customer name is required.');
      const jobs = read();
      const job: Job = { ...input, id: Math.max(0, ...jobs.map((j) => j.id)) + 1, createdDate: new Date().toISOString() };
      write([...jobs, job]);
      return job;
    },
    async updateJob(job) {
      await wait();
      const jobs = read();
      const existing = jobs.find((j) => j.id === job.id);
      if (!existing) throw new Error(`Job ${job.id} not found`);
      const updated = { ...job, createdDate: existing.createdDate };
      write(jobs.map((j) => (j.id === job.id ? updated : j)));
      return updated;
    },
  };
}
