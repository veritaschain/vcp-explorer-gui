import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  Search,
  ArrowRight,
  Activity,
  Database,
  Shield,
  Clock,
  TrendingUp,
  AlertCircle,
} from 'lucide-react';
import { vcpClient } from '@/lib/api-client';
import { formatDate, formatNumber } from '@/lib/utils';
import { EventTypeBadge } from '@/components/features/EventTypeBadge';
import { StatusBadge } from '@/components/features/StatusBadge';
import type { EventType, SystemStatusResponse, EventSearchResponse } from '@/types/vcp';

// A reverse-proxy error page can arrive as HTTP 200 HTML. Do not render
// mistyped content or stale metadata as current data.
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const string = (v: unknown) => typeof v === 'string';
function validMetadata(v: unknown): v is SystemStatusResponse {
  if (!object(v) || !count(v.total_events) || !count(v.active_nodes) || !string(v.tier) || !string(v.precision)) return false;
  const anchor = v.last_anchor;
  return anchor == null || (object(anchor) && count(anchor.block_number) && string(anchor.network) && string(anchor.tx_hash) && string(anchor.anchored_at));
}
function validRecent(v: unknown): v is EventSearchResponse {
  return object(v) && Array.isArray(v.events) && v.events.every(e =>
    object(e) && string(e.event_id) && string(e.type) && string(e.timestamp) && string(e.symbol) && string(e.status));
}

export function Dashboard() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');

  // Fetch system status
  const systemQuery = useQuery({
    queryKey: ['systemStatus'],
    queryFn: () => vcpClient.getSystemStatus(),
    refetchInterval: 30000,
  });

  // Fetch recent events
  const eventsQuery = useQuery({
    queryKey: ['recentEvents'],
    queryFn: () => vcpClient.searchEvents({ limit: 10 }),
    refetchInterval: 10000,
  });
  // Failed or offline-paused refreshes cannot present cached data as current.
  const systemPaused = systemQuery.fetchStatus === 'paused';
  const eventsPaused = eventsQuery.fetchStatus === 'paused';
  const systemUnavailable = systemQuery.isError || (systemQuery.isSuccess && !validMetadata(systemQuery.data));
  const eventsUnavailable = eventsQuery.isError || (eventsQuery.isSuccess && !validRecent(eventsQuery.data));
  const systemStatus = systemUnavailable || systemPaused ? undefined : systemQuery.data;
  const recentEvents = eventsUnavailable || eventsPaused ? undefined : eventsQuery.data;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <div className="space-y-8">
      {/* Hero Section */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-vcp-800/50 to-vcp-900/50 border border-vcp-700/30 p-8">
        {/* Background decoration */}
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute -top-24 -right-24 w-96 h-96 bg-vcp-500/10 rounded-full blur-3xl" />
          <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-verify-500/10 rounded-full blur-3xl" />
        </div>

        <div className="relative z-10">
          <h1 className="text-3xl font-bold text-white mb-2">
            VCP Explorer
          </h1>
          <p className="text-vcp-300 mb-6 max-w-2xl">
            Search, verify, and explore VeritasChain Protocol events. 
            Cryptographic audit trails for algorithmic trading systems.
          </p>

          {/* Search Form */}
          <form onSubmit={handleSearch} className="max-w-2xl">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-vcp-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Trace ID, Symbol, or Event Type..."
                className="w-full pl-12 pr-32 py-4 bg-vcp-900/80 border border-vcp-700/50 rounded-xl
                         text-white placeholder-vcp-500
                         focus:outline-none focus:ring-2 focus:ring-vcp-500/50 focus:border-vcp-500
                         transition-all duration-200"
              />
              <button
                type="submit"
                className="absolute right-2 top-1/2 -translate-y-1/2 px-5 py-2
                         bg-vcp-600 hover:bg-vcp-500 text-white font-medium rounded-lg
                         transition-all duration-200"
              >
                Search
              </button>
            </div>
          </form>

          {/* Quick Search Tags */}
          <div className="flex flex-wrap gap-2 mt-4">
            <span className="text-xs text-vcp-500">Quick search:</span>
            {['XAUUSD', 'EURUSD', 'BTCUSDT', 'SIG', 'ORD', 'EXE'].map((tag) => (
              <button
                key={tag}
                onClick={() => navigate(`/search?q=${tag}`)}
                className="px-2.5 py-1 text-xs font-medium text-vcp-300 bg-vcp-800/50 
                         border border-vcp-700/30 rounded-full hover:bg-vcp-700/50 
                         hover:border-vcp-600/50 transition-all"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      </div>

      <Link to="/evidence-demo" className="glass-card flex items-center justify-between gap-4 p-5 transition-colors hover:border-vcp-400">
        <div>
          <h2 className="font-semibold text-white">SDK Evidence Demo</h2>
          <p className="mt-1 text-sm text-vcp-300">Compare intact, tampered and missing-key evidence through a connected verification API.</p>
        </div>
        <ArrowRight aria-hidden="true" className="h-5 w-5 shrink-0 text-vcp-300" />
      </Link>

      {/* Stats Grid */}
      {systemPaused ? (
        <p role="status" className="glass-card p-5 text-sm text-vcp-300">
          Waiting for a connection to load system metadata. No current metadata is shown.
        </p>
      ) : systemUnavailable && (
        <div role="alert" className="glass-card border-reject-500/40 p-5">
          <h2 className="font-semibold text-white">System metadata unavailable</h2>
          <p className="mt-2 text-sm text-vcp-300">Could not load current system metadata. No current node, tier or anchor information is available.</p>
          <button type="button" className="btn-secondary mt-3" onClick={() => void systemQuery.refetch()} disabled={systemQuery.isFetching}>
            Retry system metadata
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={Database}
          label="Total Events"
          value={systemStatus ? formatNumber(systemStatus.total_events) : '---'}
          subtext="Demo events (VCP v1.0 format)"
          color="blue"
        />
        <StatCard
          icon={Activity}
          label="Reported Nodes"
          value={systemStatus?.active_nodes?.toString() || '---'}
          subtext="Demo system metadata"
          color="green"
        />
        <StatCard
          icon={Shield}
          label="Reported Tier"
          value={systemStatus?.tier || '---'}
          subtext="Not a certification"
          color="purple"
        />
        <StatCard
          icon={Clock}
          label="Reported Precision"
          value={systemStatus?.precision || '---'}
          subtext="Clock accuracy not verified"
          color="amber"
        />
      </div>

      {/* Recent Events & System Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Events */}
        <div className="lg:col-span-2 glass-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-vcp-400" />
              Recent Events
            </h2>
            <Link
              to="/search"
              className="text-sm text-vcp-400 hover:text-white flex items-center gap-1 transition-colors"
            >
              View all
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {eventsPaused ? (
            <p role="status" className="text-sm text-vcp-300">
              Waiting for a connection to load recent events. No current results are shown.
            </p>
          ) : eventsUnavailable ? (
            <div role="alert" className="space-y-3 text-sm text-vcp-300">
              <p>Could not load recent events. No current results are available.</p>
              <button type="button" className="btn-secondary" onClick={() => void eventsQuery.refetch()} disabled={eventsQuery.isFetching}>
                Retry recent events
              </button>
            </div>
          ) : eventsQuery.isPending ? (
            <div role="status" className="space-y-3">
              <span className="sr-only">Loading recent events...</span>
              {[...Array(5)].map((_, i) => (
                <div key={i} className="h-14 bg-vcp-800/30 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : recentEvents?.events.length === 0 ? (
            <p role="status" className="text-sm text-vcp-300">No recent events returned.</p>
          ) : (
            <div className="space-y-2">
              {recentEvents?.events.map((event) => (
                <Link
                  key={event.event_id}
                  to={`/events/${event.event_id}`}
                  className="flex items-center gap-4 p-3 bg-vcp-800/30 hover:bg-vcp-800/50 
                           rounded-lg transition-all group"
                >
                  <EventTypeBadge type={event.type as EventType} />
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm text-white truncate">
                        {event.event_id.substring(0, 18)}...
                      </span>
                      <span className="text-xs text-vcp-500">{event.symbol}</span>
                    </div>
                    <span className="text-xs text-vcp-500">
                      {formatDate(event.timestamp)}
                    </span>
                  </div>

                  <StatusBadge status={event.status} />
                  
                  <ArrowRight className="w-4 h-4 text-vcp-500 opacity-0 group-hover:opacity-100 
                                       transition-opacity" />
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Last Anchor */}
        <div className="glass-card p-6">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2 mb-4">
            <Shield className="w-5 h-5 text-vcp-400" />
            Reported Anchor
          </h2>

          {systemPaused ? (
            <p role="status" className="text-sm text-vcp-300">Waiting for a connection to load anchor metadata.</p>
          ) : systemUnavailable ? (
            <p role="status" className="text-sm text-vcp-300">No current anchor metadata available.</p>
          ) : systemStatus?.last_anchor ? (
            <div className="space-y-4">
              <div className="p-4 bg-anomaly-500/10 border border-anomaly-500/20 rounded-lg">
                <div className="flex items-center gap-2 mb-2">
                  <AlertCircle className="w-4 h-4 text-anomaly-400" />
                  <span className="text-sm font-medium text-anomaly-300">Anchor not verified</span>
                </div>
                <p className="text-xs text-vcp-400">
                  Supplied metadata names {systemStatus.last_anchor.network}. This view does not check the transaction or anchor on-chain.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <span className="text-xs text-vcp-500 uppercase tracking-wider">Network</span>
                  <p className="text-sm text-white font-mono mt-1">
                    {systemStatus.last_anchor.network}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-vcp-500 uppercase tracking-wider">Block Number</span>
                  <p className="text-sm text-white font-mono mt-1">
                    #{formatNumber(systemStatus.last_anchor.block_number)}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-vcp-500 uppercase tracking-wider">TX Hash</span>
                  <p className="text-xs text-vcp-300 font-mono mt-1 truncate">
                    {systemStatus.last_anchor.tx_hash}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-vcp-500 uppercase tracking-wider">Reported Anchor Time</span>
                  <p className="text-sm text-white mt-1">
                    {formatDate(systemStatus.last_anchor.anchored_at)}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div role="status" className="flex items-center gap-2 p-4 bg-anomaly-500/10 border border-anomaly-500/20 rounded-lg">
              <AlertCircle className="w-4 h-4 text-anomaly-400" />
              <span className="text-sm text-anomaly-400">
                {systemQuery.isPending ? 'Loading anchor data...' : 'No anchor record supplied.'}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Stat Card Component
interface StatCardProps {
  icon: typeof Database;
  label: string;
  value: string;
  subtext: string;
  color: 'blue' | 'green' | 'purple' | 'amber';
}

function StatCard({ icon: Icon, label, value, subtext, color }: StatCardProps) {
  const colorClasses = {
    blue: 'from-vcp-500/20 to-vcp-600/10 border-vcp-500/30 text-vcp-400',
    green: 'from-verify-500/20 to-verify-600/10 border-verify-500/30 text-verify-400',
    purple: 'from-purple-500/20 to-purple-600/10 border-purple-500/30 text-purple-400',
    amber: 'from-anomaly-500/20 to-anomaly-600/10 border-anomaly-500/30 text-anomaly-400',
  };

  return (
    <div className={`glass-card p-5 bg-gradient-to-br ${colorClasses[color]}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-vcp-400 mb-1">{label}</p>
          <p className="text-2xl font-bold text-white">{value}</p>
          <p className="text-xs text-vcp-500 mt-1">{subtext}</p>
        </div>
        <Icon className={`w-6 h-6 ${colorClasses[color].split(' ').pop()}`} />
      </div>
    </div>
  );
}
