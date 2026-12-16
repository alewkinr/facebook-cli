import { test, expect } from 'bun:test';
import { watch } from './watch';

test('watch sleeps after completion and stops on a failed poll',async()=>{
  const events:string[] = [];
  await watch(async first=>{
    events.push('start');
    await Promise.resolve();
    events.push('end');
    return first;
  },15,new AbortController().signal,async ms=>{events.push(String(ms));});
  expect(events).toEqual(['start','end','15000','start','end']);
});

test('watch interruption during sleep prevents another poll',async()=>{
  const controller = new AbortController();
  let count = 0;
  await watch(async()=>{count++;return true;},5,controller.signal,async()=>{
    controller.abort();
    throw Error('aborted');
  });
  expect(count).toBe(1);
});
