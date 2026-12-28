import { verifyOfflineInputs, offlineReportText, InputError } from './offline-verifier';
import type { WorkerRequest, WorkerResponse } from './offline-types';

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  let response: WorkerResponse;
  try {
    const result = verifyOfflineInputs({
      ...data,
      eventsBytes: new Uint8Array(data.eventsBytes),
      anchorBytes: data.anchorBytes === null ? null : new Uint8Array(data.anchorBytes),
      trustBytes: data.trustBytes === null ? null : new Uint8Array(data.trustBytes),
    });
    response = { ok: true, result, reportText: offlineReportText(result) };
  } catch (e) {
    response = { ok: false, kind: e instanceof InputError ? e.kind : 'runtime', message: e instanceof Error ? e.message : String(e) };
  }
  self.postMessage(response);
};
