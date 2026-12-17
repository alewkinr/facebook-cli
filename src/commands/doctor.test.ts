import { test, expect } from 'bun:test';
import { diagnose } from './doctor';

test('diagnostic failures skip dependent checks and hide private values',async () => {
  const ok = () => true;
  const steps = {chrome:ok,profile:ok,connection:ok,signIn:ok,marketplace:ok};
  for (const [index,key] of Object.keys(steps).entries()) {
    let closed = false;
    const rows = await diagnose({...steps,[key]:()=>{throw Error('https://private.example');}},async()=>{closed=true;});
    expect(rows[index]?.status).toBe('failed');
    expect(rows.slice(index+1).every(r=>r.status==='skipped')).toBe(true);
    expect(JSON.stringify(rows)).not.toContain('private');
    expect(closed).toBe(true);
  }
});

test('a coverage report is passed through and a warning does not fail the run', async () => {
  const ok = () => true;
  const coverage = { cards: 10, title: 0.2, price: 1, location: 0.9, image: 1 };
  const rows = await diagnose({chrome:ok,profile:ok,connection:ok,signIn:ok,
    marketplace:() => ({coverage, warning:'Few cards with title; Marketplace layout may have changed.'})},async()=>{});
  expect(rows.at(-1)).toEqual({stage:'marketplace',status:'warning',coverage,
    warning:'Few cards with title; Marketplace layout may have changed.'});
  expect(rows.some(row => row.status === 'failed')).toBe(false);
  const healthy = await diagnose({chrome:ok,profile:ok,connection:ok,signIn:ok,marketplace:() => ({coverage})},async()=>{});
  expect(healthy.at(-1)).toEqual({stage:'marketplace',status:'ok',coverage});
});
