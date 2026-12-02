/**
 * Service contracts. UI code depends on these interfaces only, never on mock
 * arrays, localStorage or fetch. Swapping an implementation (for example a
 * future HTTP quote service) is a one-line change in `index.ts`.
 *
 *   UI components -> hooks / state -> Services (these interfaces)
 *                                        |- catalog: mock, or HTTP (/api/materials, /api/pricing-config)
 *                                        |- jobs:    local, or HTTP (/api/jobs)
 *                                        '- quotes:  local, or HTTP (/api/quotes)
 */
import type { Job, NewJob } from '../api';
import type { Material, PricingConfig, Quote } from '../domain/types';

/** Read-only reference data: materials and the pricing configuration. */
export interface CatalogService {
  getMaterials(): Promise<Material[]>;
  getPricingConfig(): Promise<PricingConfig>;
}

/** Jobs (customer + material). Backed by the existing backend. */
export interface JobService {
  listJobs(): Promise<Job[]>;
  getJob(id: number): Promise<Job>;
  createJob(job: NewJob): Promise<Job>;
  updateJob(job: Job): Promise<Job>;
}

/**
 * Quotes: the drawing, choices and calculated estimate for a job.
 * The HTTP implementation persists them in the backend, which recalculates the estimate on save.
 */
export interface QuoteService {
  listQuotes(): Promise<Quote[]>;
  getQuote(id: string): Promise<Quote | null>;
  getQuoteForJob(jobId: number): Promise<Quote | null>;
  createQuote(quote: Quote): Promise<Quote>;
  updateQuote(quote: Quote): Promise<Quote>;
}

export interface Services {
  catalog: CatalogService;
  jobs: JobService;
  quotes: QuoteService;
}
