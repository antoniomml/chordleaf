import SeparationWorker from "./separate.worker.js?worker";

// Terminate this worker before loading the lyric/chord models so its WASM
// heap is not retained for the rest of the analysis.
export async function separate(mono, signal, progress, model) {
  signal.throwIfAborted();
  const worker = new SeparationWorker();
  let abort, timer;
  try {
    return await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      const failed = () =>
        reject(
          new Error(
            "No se pudo separar el audio. Prueba sin separación o con un fragmento más corto.",
          ),
        );
      const watchdog = () => {
        clearTimeout(timer);
        timer = setTimeout(failed, 120000);
      };
      worker.onerror = failed;
      worker.onmessage = ({ data }) => {
        if (data.failed) return failed();
        if (data.voice) return resolve(data);
        watchdog();
        progress(data.fraction);
      };
      watchdog();
      worker.postMessage({ mono, model }, [mono.buffer]);
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    worker.terminate();
  }
}
