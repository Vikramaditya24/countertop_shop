import type { Services } from './contracts';
import { httpCatalogService } from './http/catalogService';
import { httpJobService } from './http/jobService';
import { httpQuoteService } from './http/quoteService';
import { createLocalJobService } from './local/jobService';
import { createLocalQuoteService } from './local/quoteService';
import { mockCatalogService } from './mock/catalogService';

/**
 * Composition root: the only place that decides which implementation backs
 * each service. To move quotes or the catalog to the backend, swap the line here.
 */
export function createServices(): Services {
  // Local by default so the app runs with no backend.
  //   VITE_BACKEND=http       catalog, jobs and quotes all come from the API (they must be switched together:
  //                           quotes reference job ids, which differ between local storage and the database).
  //   VITE_JOBS_BACKEND=http  legacy switch: only jobs use the API.
  const backend = import.meta.env.VITE_BACKEND === 'http';
  return {
    catalog: backend ? httpCatalogService : mockCatalogService,
    jobs: backend || import.meta.env.VITE_JOBS_BACKEND === 'http' ? httpJobService : createLocalJobService(),
    quotes: backend ? httpQuoteService : createLocalQuoteService(),
  };
}
