import { request, requestOrNull } from '../../api';
import type { Quote } from '../../domain/types';
import type { QuoteService } from '../contracts';

/**
 * Quote service backed by the REST API. The server validates the design and recalculates the
 * estimate on every save; the returned quote carries the authoritative estimate and pricing version.
 * POST is safe to retry: an existing id for the same job is replaced.
 */
export const httpQuoteService: QuoteService = {
  listQuotes: () => request<Quote[]>('/api/quotes'),
  getQuote: (id) => requestOrNull<Quote>(`/api/quotes/${encodeURIComponent(id)}`),
  getQuoteForJob: (jobId) => requestOrNull<Quote>(`/api/jobs/${jobId}/quote`),
  createQuote: (quote) => request<Quote>('/api/quotes', 'POST', quote),
  updateQuote: (quote) => request<Quote>(`/api/quotes/${encodeURIComponent(quote.id)}`, 'PUT', quote),
};
