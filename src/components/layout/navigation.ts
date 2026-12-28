import { matchPath } from 'react-router-dom';
import {
  Activity, Building2, FileText, FlaskConical, LayoutDashboard, Link, Search, ShieldCheck,
} from 'lucide-react';
import { getSearchView, SEARCH_VIEWS } from '@/lib/search-query';

export const isOfflineRoute = (pathname: string) => (pathname.toLowerCase().replace(/\/+$/, '') || '/') === '/';

export const navigationGroups = [
  {
    name: 'Verify your records',
    items: [
      { name: 'Offline Verifier', href: '/', icon: ShieldCheck },
    ],
  },
  {
    name: 'Legacy explorer',
    items: [
      { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      { name: SEARCH_VIEWS.events.title, href: SEARCH_VIEWS.events.href, icon: Search },
      { name: 'Hash Chain', href: '/chain', icon: Link },
    ],
  },
  {
    name: 'Demo verification',
    items: [
      { name: 'Evidence Demo', href: '/evidence-demo', icon: FlaskConical },
      { name: SEARCH_VIEWS.proofs.title, href: SEARCH_VIEWS.proofs.href, icon: ShieldCheck },
      { name: SEARCH_VIEWS.certificates.title, href: SEARCH_VIEWS.certificates.href, icon: FileText },
    ],
  },
  {
    name: 'Resources',
    items: [
      { name: 'Demo Entities', href: '/entities', icon: Building2 },
      { name: 'System Status', href: '/status', icon: Activity },
    ],
  },
];

export function currentNavigationHref(pathname: string, search: string) {
  if (matchPath('/search', pathname)) return getSearchView(new URLSearchParams(search)).href;
  if (matchPath('/events/:eventId/proof', pathname)) return SEARCH_VIEWS.proofs.href;
  if (matchPath('/events/:eventId/certificate', pathname)) return SEARCH_VIEWS.certificates.href;
  if (matchPath('/events/:eventId', pathname)) return SEARCH_VIEWS.events.href;
  if (matchPath('/chain/:traceId', pathname)) return '/chain';
  return pathname.toLowerCase().replace(/\/+$/, '') || '/';
}
