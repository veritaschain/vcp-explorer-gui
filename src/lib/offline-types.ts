import type { Check, Status } from '../../vendor/vcp-sdk/typescript/src/index';

export const SDK_COMMIT = 'adc72f0eadd3fb30e462b7d4ed51ec225e178c81';
export const OFFLINE_LIMITS = { events: 2 * 1024 * 1024, anchor: 128 * 1024, trust: 64 * 1024, eventCount: 2000, timeoutMs: 120_000 };
export type InputKind = 'events' | 'anchor' | 'trust' | 'chain' | 'runtime';
export interface OfflineInputs {
  eventsBytes: Uint8Array;
  anchorBytes: Uint8Array | null;
  trustBytes: Uint8Array | null;
  checkChain?: boolean;
  priorHash?: string;
  requireEd25519?: boolean;
}
export interface WorkerRequest {
  eventsBytes: ArrayBuffer;
  anchorBytes: ArrayBuffer | null;
  trustBytes: ArrayBuffer | null;
  checkChain: boolean;
  priorHash: string;
  requireEd25519: boolean;
}
export type OfflineCheck = Check & { group: 'batch' | 'chain'; scope: 'local' | 'external' };
export interface OfflineReport {
  format: 'vcp-offline-report/1';
  sdk: { version: string; commit: string; spec: string; specCommit: string };
  inputs: {
    eventsSha256: string; anchorSha256: string | null; trustSha256: string | null;
    events: number; trustedActorIds: string[]; explicitAnchorKey: boolean;
    requireEd25519: boolean; chainRequested: boolean; priorHash: string | null;
  };
  localStatus: Status; overallStatus: Status; batchStatus: Status;
  chainStatus: Status | null; externalStatus: Status | null;
  checks: OfflineCheck[]; notes: string[]; limits: string[];
  preview: { events: string; anchor: string | null; timestamps: (string | null)[] };
}
export type WorkerResponse = { ok: true; result: OfflineReport; reportText: string } |
  { ok: false; kind: InputKind; message: string };
