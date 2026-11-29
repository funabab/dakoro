/**
 * Progress numbers for the two model downloads. A progress bar must never go
 * backwards and must not read 100% before the model is actually ready, so the
 * reporters drop repeated and lower values and hold the last value at 0.99
 * until `finish()`.
 */
export interface ProgressReporter {
  report(fraction: number): void;
  /** Report 1 exactly once. */
  finish(): void;
}

/** The shape of phonon-tts's `onProgress` events. */
export interface LoadFileProgress {
  readonly file: string;
  readonly loaded: number;
  readonly total: number | null;
}

export interface FileProgressReporter extends ProgressReporter {
  /** Feed one file's event; the fraction covers every file seen so far. */
  update(progress: LoadFileProgress): void;
}

export function createProgressReporter(onProgress: (fraction: number) => void): ProgressReporter {
  let last = -1;

  const report = (fraction: number) => {
    if (!Number.isFinite(fraction)) return;
    const next = Math.min(0.99, Math.max(0, fraction));
    if (next > last) {
      last = next;
      onProgress(next);
    }
  };

  return {
    report,
    finish() {
      if (last < 1) {
        last = 1;
        onProgress(1);
      }
    },
  };
}

/**
 * phonon-tts downloads several files (config, tokenizer, weights, voices) and
 * reports each one separately. The weights are the checkpoint and dwarf the
 * rest, so they anchor the fraction: until their total is known the download
 * stays at 0 rather than claiming a tiny config file is the whole model. That
 * is also what a server without `content-length` produces: no movement, then a
 * jump to 1 when the load finishes.
 */
export function createFileProgressReporter(
  onProgress: (fraction: number) => void,
): FileProgressReporter {
  const files = new Map<string, { loaded: number; total: number | null }>();
  const reporter = createProgressReporter(onProgress);

  return {
    update(progress) {
      files.set(progress.file, { loaded: progress.loaded, total: progress.total });

      const weights = files.get("weights");
      if (!weights || weights.total === null || weights.total <= 0) return;

      let loaded = 0;
      let total = 0;
      for (const file of files.values()) {
        loaded += file.loaded;
        if (file.total !== null && file.total > 0) total += file.total;
      }
      if (total > 0) reporter.report(loaded / total);
    },
    report: reporter.report,
    finish: () => reporter.finish(),
  };
}
