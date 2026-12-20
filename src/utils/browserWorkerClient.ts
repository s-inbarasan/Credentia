import type { BrowserTaskId, BrowserTaskMessage } from '../workers/browserTools.worker';

export interface BrowserWorkerHandle {
  cancel: () => void;
  promise: Promise<BrowserTaskMessage>;
}

export function runBrowserWorkerTask(
  taskId: BrowserTaskId,
  input: string,
  onProgress?: (pct: number, stage: string) => void
): BrowserWorkerHandle {
  const worker = new Worker(new URL('../workers/browserTools.worker.ts', import.meta.url), {
    type: 'module',
  });

  let settled = false;
  let rejectRef: ((err: Error) => void) | null = null;

  const promise = new Promise<BrowserTaskMessage>((resolve, reject) => {
    rejectRef = reject;
    worker.onmessage = (event: MessageEvent<BrowserTaskMessage>) => {
      const msg = event.data;
      if (msg.type === 'progress') {
        onProgress?.(msg.progressPct ?? 0, msg.stage ?? 'working');
      } else if (msg.type === 'done') {
        settled = true;
        worker.terminate();
        resolve(msg);
      } else if (msg.type === 'error') {
        settled = true;
        worker.terminate();
        reject(new Error(msg.error || 'Browser worker task failed.'));
      }
    };
    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      reject(new Error(err.message || 'Browser worker crashed.'));
    };
    worker.postMessage({ taskId, input });
  });

  return {
    cancel: () => {
      if (settled) return;
      settled = true;
      worker.terminate();
      rejectRef?.(new Error('Task cancelled by user.'));
    },
    promise,
  };
}
