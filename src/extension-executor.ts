export type ExtensionCall = {
  id?: string;
  // Native callback. Never send this capability to a worker.
  browserAccess?: () => { name: string; publisher: string };
  code: string;
  site: string;
  origins?: string[];
  allowPost?: boolean;
  method: 'validate' | 'popularNovels' | 'searchNovels' | 'parseNovel' | 'parsePage' | 'parseChapter';
  args: (string | number | object)[];
};

type RunExtension = (call: ExtensionCall, signal?: AbortSignal) => Promise<unknown>;
let executor: RunExtension | undefined;

export function registerExtensionExecutor(run: RunExtension) {
  executor = run;
  return () => { if (executor === run) executor = undefined; };
}

export function runExtension(call: ExtensionCall, signal?: AbortSignal) {
  if (!executor) return Promise.reject(new Error('The extension reader is unavailable.'));
  return executor(call, signal);
}
