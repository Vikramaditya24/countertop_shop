import type { Quote } from '../../domain/types';
import type { QuoteService } from '../contracts';

/** Minimal storage abstraction so tests (or another backend) can replace localStorage. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const STORAGE_KEY = 'counterquote.quotes.v1';

/**
 * Local-only quote persistence, used until the backend can store quotes.
 * Quotes are stored as one JSON array of the same serializable `Quote` objects
 * that would be sent to an API, so nothing here leaks into the UI.
 */
export function createLocalQuoteService(
  store: KeyValueStore = window.localStorage,
  simulatedLatencyMs = 150,
): QuoteService {
  const wait = () => new Promise((resolve) => setTimeout(resolve, simulatedLatencyMs));

  const readAll = (): Quote[] => {
    try {
      const parsed: unknown = JSON.parse(store.getItem(STORAGE_KEY) ?? '[]');
      return Array.isArray(parsed) ? (parsed as Quote[]) : [];
    } catch {
      return []; // corrupt data: start fresh rather than crash the app
    }
  };
  const writeAll = (quotes: Quote[]) => store.setItem(STORAGE_KEY, JSON.stringify(quotes));

  return {
    async listQuotes() {
      await wait();
      return readAll();
    },
    async getQuote(id) {
      await wait();
      return readAll().find((q) => q.id === id) ?? null;
    },
    async getQuoteForJob(jobId) {
      await wait();
      return readAll().find((q) => q.jobId === jobId) ?? null;
    },
    async createQuote(quote) {
      await wait();
      const all = readAll().filter((q) => q.id !== quote.id);
      writeAll([...all, quote]);
      return quote;
    },
    async updateQuote(quote) {
      await wait();
      const all = readAll();
      if (!all.some((q) => q.id === quote.id)) throw new Error('Quote not found');
      writeAll(all.map((q) => (q.id === quote.id ? quote : q)));
      return quote;
    },
  };
}
