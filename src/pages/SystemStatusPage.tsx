import { useQuery } from '@tanstack/react-query';
import { vcpClient } from '@/lib/api-client';
import { formatNumber } from '@/lib/utils';

function isCount(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function SystemStatusPage() {
  const usingMock = vcpClient.isUsingMock();
  const status = useQuery({
    queryKey: ['explorer-system-status', usingMock],
    networkMode: usingMock ? 'always' : 'online',
    queryFn: () => vcpClient.getSystemStatus(),
  });

  const data = status.data;
  let content;
  if (status.fetchStatus === 'paused') {
    content = <p role="status">Waiting for a connection to load system metadata.</p>;
  } else if (status.isPending) {
    content = <p role="status">Loading system metadata…</p>;
  } else if (status.isError || !data || !isCount(data.total_events) || !isCount(data.active_nodes)) {
    content = (
      <div role="alert">
        <p>System metadata is unavailable.</p>
        <button type="button" className="btn-secondary mt-3" onClick={() => void status.refetch()}>
          Retry system metadata
        </button>
      </div>
    );
  } else {
    content = (
      <dl className="grid gap-6 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-vcp-300">Reported events</dt>
          <dd className="mt-1 text-2xl font-semibold text-white">{formatNumber(data.total_events)}</dd>
        </div>
        <div>
          <dt className="text-sm text-vcp-300">Reported nodes</dt>
          <dd className="mt-1 text-2xl font-semibold text-white">{formatNumber(data.active_nodes)}</dd>
        </div>
      </dl>
    );
  }

  return (
    <section aria-labelledby="status-title" className="space-y-6">
      <header>
        <h1 id="status-title" className="text-2xl font-bold text-white">System Status</h1>
        <p className="mt-1 max-w-2xl text-vcp-300">
          {usingMock
            ? 'This Explorer uses bundled demo data. The counts below illustrate a network and do not measure live traffic or service availability.'
            : 'This Explorer reads system metadata from its configured API. The reported counts do not measure service uptime.'}
        </p>
      </header>
      <section className="glass-card p-5" aria-labelledby="status-source">
        <h2 id="status-source" className="mb-4 text-lg font-semibold text-white">
          {usingMock ? 'Demo network snapshot' : 'API-reported network snapshot'}
        </h2>
        {content}
      </section>
    </section>
  );
}
