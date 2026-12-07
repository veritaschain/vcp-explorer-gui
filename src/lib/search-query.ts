import { EVENT_TYPE_CODES } from '../types/vcp.ts';
import type { EventSearchParams, EventType } from '../types/vcp.ts';

export const SEARCH_SYMBOLS = ['XAUUSD', 'EURUSD', 'BTCUSDT', 'USDJPY', 'GBPUSD'];

export const SEARCH_VIEWS = {
  events: {
    title: 'Search Events', href: '/search', eventSuffix: '', eventIdLink: 'Open as Event ID',
    description: 'Search by Trace ID, event type, symbol, or time range. Open individual Event IDs separately.',
  },
  proofs: {
    title: 'Merkle Proofs', href: '/search?view=proofs', eventSuffix: '/proof', eventIdLink: 'Open proof for this Event ID',
    description: 'Find an event and open its Merkle inclusion proof.',
  },
  certificates: {
    title: 'Certificates', href: '/search?view=certificates', eventSuffix: '/certificate', eventIdLink: 'Open certificate for this Event ID',
    description: 'Find an event and open its demonstration certificate.',
  },
} as const;

export function getSearchView(params: URLSearchParams) {
  const view = params.get('view');
  return view === 'proofs' || view === 'certificates' ? SEARCH_VIEWS[view] : SEARCH_VIEWS.events;
}

export function resolveSearchQuery(query: string): {
  params: EventSearchParams;
  eventId: string | null;
  error: string | null;
} {
  const value = query.trim();
  if (!value) return { params: {}, eventId: null, error: null };
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    const id = value.toLowerCase();
    // UUID list searches use the API's trace_id filter. Opening an individual
    // event is a separate, explicit navigation to the event-detail endpoint.
    return { params: { trace_id: id }, eventId: id, error: null };
  }
  const upper = value.toUpperCase();
  if (SEARCH_SYMBOLS.includes(upper)) return { params: { symbol: upper }, eventId: null, error: null };
  if (Object.prototype.hasOwnProperty.call(EVENT_TYPE_CODES, upper)) {
    return { params: { event_type: upper as EventType }, eventId: null, error: null };
  }
  return {
    params: {}, eventId: null,
    error: 'Unsupported search. Enter a Trace ID (UUID), a symbol from the filters, or an event type. Hash and free-text searches are not supported.',
  };
}
