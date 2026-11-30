import type { Services } from './contracts';
import { httpJobService } from './http/jobService';
import { createLocalJobService } from './local/jobService';
import { createLocalQuoteService } from './local/quoteService';
import { mockCatalogService } from './mock/catalogService';

/**
 * Composition root: the only place that decides which implementation backs
 * each service. To move quotes or the catalog to the backend, swap the line here.
 */
export function createServices(): Services {
  return {
    catalog: mockCatalogService, // later: an HTTP catalog/pricing service
    // Local by default so the app runs with no backend. Set VITE_JOBS_BACKEND=http to use /api/jobs.
    jobs: import.meta.env.VITE_JOBS_BACKEND === 'http' ? httpJobService : createLocalJobService(),
    quotes: createLocalQuoteService(), // later: an HTTP quote service
  };
}
