import {test,expect,afterEach} from 'bun:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import { LocalState } from './state';

const root = mkdtempSync(join(tmpdir(),'fb-state-'));
afterEach(()=>rmSync(root,{recursive:true,force:true}));

test('saved filters survive restart and overrides are temporary',()=>{
  new LocalState(root).saved('desk',{query:'desk',limit:3});
  const state = new LocalState(root);
  expect(state.resolve('desk',{limit:1}).limit).toBe(1);
  expect(state.resolve('desk',{}).limit).toBe(3);
  expect(state.saved('desk',null)).toEqual({});
});
