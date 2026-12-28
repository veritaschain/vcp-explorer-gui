/** Adapter for the unmodified, commit-pinned TypeScript VCP SDK. */
import { parseJson, parseJsonLines, VerifyKey, verifyBatch, verifyChain, combine, toJson, parseHash, VERSION, VCP_SPEC_VERSION, VCP_SPEC_COMMIT, toHex } from '../../vendor/vcp-sdk/typescript/src/index';
import type { JsonValue } from '../../vendor/vcp-sdk/typescript/src/index';
import { sha256 } from '@noble/hashes/sha2.js';
import { SDK_COMMIT, OFFLINE_LIMITS } from './offline-types';
import type { InputKind, OfflineInputs, OfflineReport, OfflineCheck } from './offline-types';

const obj = (x: unknown): x is Record<string, JsonValue> => x !== null && typeof x === 'object' && !Array.isArray(x);
const own = (x: object, k: string) => Object.prototype.hasOwnProperty.call(x, k);
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export class InputError extends Error {
  constructor(public readonly kind: InputKind, message: string) {
    super(message);
    this.name = 'InputError';
  }
}
function input<T>(kind: InputKind, fn: () => T): T {
  try { return fn(); } catch (e) {
    if (e instanceof InputError) throw e;
    throw new InputError(kind, e instanceof Error ? e.message : String(e));
  }
}
function read(kind: 'events' | 'anchor' | 'trust', bytes: Uint8Array | null, required = false): string | null {
  if (bytes === null) {
    if (required) throw new InputError(kind, 'Select a file.');
    return null;
  }
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > OFFLINE_LIMITS[kind]) throw new InputError(kind, 'File exceeds byte limit or is not bytes.');
  return input(kind, () => decoder.decode(bytes));
}
// The SDK preserves exact integer literals as bigint. Decimal and exponent
// literals follow binary64. Refuse unsafe integer-valued Numbers at import.
function assertIntegerSafety<T extends JsonValue | JsonValue[]>(root: T): T {
  const stack: JsonValue[] = [root];
  while (stack.length) {
    const x = stack.pop();
    if (typeof x === 'number' && Number.isInteger(x) && !Number.isSafeInteger(x))
      throw Error('Unsafe integer represented as a decimal/exponent number; supply exact integer digits.');
    if (obj(x) || Array.isArray(x)) for (const child of Object.values(x)) stack.push(child);
  }
  return root;
}
function parseTrust(text: string | null) {
  // No automatic fallback to the actor key for root signature verification.
  const publicKey: Record<string, VerifyKey> = Object.create(null);
  if (text === null) return { publicKey, anchorPublicKey: null, actors: [] as string[], anchor: false };
  const t = parseJson(text);
  if (!obj(t) || !own(t, 'actor_public_keys') || !obj(t.actor_public_keys) || !own(t, 'anchor_public_key') ||
      Object.keys(t).some(k => !['actor_public_keys', 'anchor_public_key'].includes(k)))
    throw Error('Expected actor_public_keys object and explicit anchor_public_key (string or null).');
  const entries = Object.entries(t.actor_public_keys);
  if (entries.length > 100) throw Error('At most 100 actor keys.');
  for (const [actor, key] of entries) {
    if (!actor || typeof key !== 'string') throw Error('Each actor must have an explicit string public key.');
    publicKey[actor] = new VerifyKey(key);
  }
  if (t.anchor_public_key !== null && typeof t.anchor_public_key !== 'string') throw Error('Anchor key must be a string or null.');
  const anchorPublicKey = t.anchor_public_key === null ? null : new VerifyKey(t.anchor_public_key);
  return { publicKey, anchorPublicKey, actors: entries.map(([actor]) => actor), anchor: anchorPublicKey !== null };
}
function fingerprint(bytes: Uint8Array | null): string | null { return bytes === null ? null : toHex(sha256(bytes)); }

export function verifyOfflineInputs({ eventsBytes, anchorBytes = null, trustBytes = null, checkChain = false, priorHash = '', requireEd25519 = false }: OfflineInputs): OfflineReport {
  const eventsText = read('events', eventsBytes, true)!;
  const anchorText = read('anchor', anchorBytes);
  const trustText = read('trust', trustBytes);
  const events = input('events', () => assertIntegerSafety(parseJsonLines(eventsText)));
  if (events.length > OFFLINE_LIMITS.eventCount) throw new InputError('events', 'Too many events for the bounded verifier.');
  const anchor = anchorText === null ? null : input('anchor', () => {
    const a = assertIntegerSafety(parseJson(anchorText));
    if (a === null) throw Error('JSON null is not an AnchorRecord; clear the file if no record is available.');
    return a;
  });
  const trust = input('trust', () => parseTrust(trustText));
  if (priorHash && !checkChain) throw new InputError('chain', 'Enable chain verification before supplying a prior hash.');
  const prior = priorHash ? input('chain', () => parseHash(priorHash)) : null;
  const batch = verifyBatch(events, anchor, { publicKey: trust.publicKey, anchorPublicKey: trust.anchorPublicKey, requireSignAlgo: requireEd25519 ? 'ED25519' : null });
  const chain = checkChain ? verifyChain(events, prior) : null;
  const checks: OfflineCheck[] = [
    ...batch.checks.map(c => ({ ...c, group: 'batch' as const, scope: c.name === 'external_anchor' ? 'external' as const : 'local' as const })),
    ...(chain?.checks ?? []).map(c => ({ ...c, group: 'chain' as const, scope: 'local' as const })),
  ];
  return {
    format: 'vcp-offline-report/1',
    sdk: { version: VERSION, commit: SDK_COMMIT, spec: VCP_SPEC_VERSION, specCommit: VCP_SPEC_COMMIT },
    inputs: {
      eventsSha256: toHex(sha256(eventsBytes)), anchorSha256: fingerprint(anchorBytes), trustSha256: fingerprint(trustBytes),
      events: events.length, trustedActorIds: trust.actors, explicitAnchorKey: trust.anchor,
      requireEd25519, chainRequested: checkChain, priorHash: prior,
    },
    localStatus: combine(checks.filter(c => c.scope === 'local').map(c => c.status)),
    overallStatus: combine([batch.status, ...(chain ? [chain.status] : [])]),
    batchStatus: batch.status, chainStatus: chain?.status ?? null,
    externalStatus: checks.find(c => c.name === 'external_anchor')?.status ?? null,
    checks, notes: [...new Set([...batch.notes, ...(chain?.notes ?? [])])],
    limits: [
      'Only supplied records and caller-selected keys are assessed. Key ownership and revocation are not established.',
      'No external anchor verifier is provided. An opaque proof string cannot authenticate an anchor.',
      'Optional chain verification assumes one ActorID / ChainID in supplied order. No completeness, certification or conformance claim.',
      'First-party development SDK; exact integer interpretation I-4, not an independent implementation.',
    ],
    preview: {
      events: eventsText.slice(0, 4000), anchor: anchorText?.slice(0, 4000) ?? null,
      timestamps: events.slice(0, 8).map(e => {
        const n = obj(e) && obj(e.Header) ? e.Header.TimestampInt : null;
        return typeof n === 'bigint' || typeof n === 'number' ? String(n) : null;
      }),
    },
  };
}

export function offlineReportText(result: OfflineReport): string {
  const { preview, ...rest } = result;
  // Raw data remains in memory only; exported diagnostics may still be sensitive.
  void preview;
  return toJson(rest);
}
