// One CLI invocation per process. Let in-flight operations unwind through finally.
const controller = new AbortController();
export const interruption = controller.signal;

export function listenForInterrupts(target = process, source = controller) {
  const stop = () => source.abort();
  target.on('SIGINT', stop);
  target.on('SIGTERM', stop);
  return () => {
    target.off('SIGINT', stop);
    target.off('SIGTERM', stop);
  };
}
