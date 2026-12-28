import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { currentNavigationHref, navigationGroups } from './navigation';

export function Sidebar() {
  const { pathname, search } = useLocation();
  const currentHref = currentNavigationHref(pathname, search);
  const isOffline = currentHref === '/';
  const isEvidenceDemo = currentHref === '/evidence-demo';
  return (
    <aside aria-label="Desktop navigation" className="fixed left-0 top-16 bottom-0 hidden w-64 overflow-y-auto border-r border-vcp-800/50 bg-vcp-900/50 backdrop-blur-sm custom-scrollbar lg:block">
      <nav className="p-4 space-y-6">
        {navigationGroups.map(group => (
          <div key={group.name}>
            <h3 className="px-3 mb-2 text-xs font-semibold text-vcp-500 uppercase tracking-wider">
              {group.name}
            </h3>
            <div className="space-y-1">
              {group.items.map(({ name, href, icon: Icon }) => (
                <Link
                  key={href}
                  to={href}
                  aria-current={href === currentHref ? 'page' : undefined}
                  className={cn(
                    'group flex items-center gap-3 rounded-lg border-l-2 px-3 py-2.5 text-sm font-medium transition-colors',
                    href === currentHref
                      ? 'border-vcp-400 bg-vcp-600/20 text-white'
                      : 'border-transparent text-vcp-400 hover:bg-vcp-800/50 hover:text-white',
                  )}
                >
                  <Icon aria-hidden="true" className="w-5 h-5 flex-shrink-0" />
                  <span className="flex-1">{name}</span>
                  <ChevronRight aria-hidden="true" className="w-4 h-4 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                </Link>
              ))}
            </div>
          </div>
        ))}

        {/* Quick Stats */}
        {!isOffline && !isEvidenceDemo && <div className="mt-8 mx-3 p-4 bg-vcp-800/30 rounded-lg border border-vcp-700/30">
          <h4 className="text-xs font-semibold text-vcp-400 uppercase tracking-wider mb-3">
            Demo Network Stats
          </h4>
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs text-vcp-500">Total Events</span>
              <span className="text-sm font-mono text-white">12,160,243</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-vcp-500">Active Nodes</span>
              <span className="text-sm font-mono text-white">42</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-vcp-500">Anchor Time (sample)</span>
              <span className="text-sm font-mono text-vcp-300">5m ago</span>
            </div>
          </div>
        </div>}

        {/* VCP Version Badge */}
        <div className="mx-3 p-3 bg-gradient-to-br from-vcp-600/20 to-verify-600/10 rounded-lg border border-vcp-600/20">
          <div className="flex items-center gap-2 mb-1">
            <div className="w-2 h-2 bg-verify-500 rounded-full" />
            <span className="text-xs font-semibold text-white">{isOffline ? 'VCP v1.2 · Offline verification' : isEvidenceDemo ? 'VCP v1.2 · SDK evidence demo' : 'Spec: VCP v1.2 · demo data v1.0'}</span>
          </div>
          <p className="text-xs text-vcp-400">
            {isOffline ? 'User-supplied evidence · no API' : isEvidenceDemo ? 'Synthetic inputs · limited verification' : 'Demo data — not verified · SHA-256 · Ed25519'}
          </p>
        </div>
      </nav>
    </aside>
  );
}
