import { getMockCertifiedEntities } from '@/mock-data/events';
import type { CertifiedEntity } from '@/types/vcp';

const entityTypes: Record<CertifiedEntity['type'], string> = {
  EXCHANGE: 'Exchange',
  BROKER: 'Broker',
  PROP_FIRM: 'Proprietary trading firm',
  FUND: 'Fund',
};

export function DemoEntitiesPage() {
  const { entities } = getMockCertifiedEntities();

  return (
    <section aria-labelledby="entities-title" className="space-y-6">
      <header>
        <h1 id="entities-title" className="text-2xl font-bold text-white">Demo Entities</h1>
        <p className="mt-1 max-w-2xl text-vcp-300">
          These fictional organizations illustrate the entity records bundled with the Explorer.
          Their sample tiers do not establish certification.
        </p>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2">
        {entities.map(entity => (
          <li key={entity.name} className="glass-card min-w-0 p-5">
            <h2 className="text-lg font-semibold text-white">{entity.name}</h2>
            <p className="mt-1 text-sm text-vcp-300">{entityTypes[entity.type]}</p>
            <dl className="mt-4 flex flex-wrap gap-x-3 gap-y-1 border-t border-vcp-700/50 pt-3 text-sm">
              <dt className="text-vcp-300">Sample tier</dt>
              <dd className="font-medium text-white">{entity.tier}</dd>
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}
