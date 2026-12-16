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
