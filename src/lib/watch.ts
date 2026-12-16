import { setTimeout as delay } from 'node:timers/promises';
import { interruption } from './interrupt';

export async function watch(
  run: (first:boolean) => Promise<boolean>,
  seconds:number,
  signal = interruption,
  sleep = (ms:number) => delay(ms,undefined,{signal}),
) {
  let first = true;
  while (!signal.aborted) {
    if (!await run(first) || signal.aborted) return;
    first = false;
    try { await sleep(seconds*1000); }
    catch (error) { if (!signal.aborted) throw error; }
  }
}
