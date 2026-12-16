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

import type { Listing } from '../types';
test('unseen tracking commits only after success and isolates queries',()=>{
  const state = new LocalState(root);
  const rows = [{id:'a'},{id:'a'}] as Listing[];
  const options = {query:'bike',limit:3};
  expect(state.unseen(options,rows).listings).toHaveLength(1);
  const pending = state.unseen(options,rows);
  expect(pending.listings).toHaveLength(1);
  pending.commit();
  expect(state.unseen({...options,limit:4},rows).listings).toEqual([]);
  expect(state.unseen({...options,query:'bike rack'},rows).listings).toHaveLength(1);
  expect(state.unseen(options,rows,true).listings).toHaveLength(1);
});

test('history compares known observations only in matching currency',()=>{
  const state = new LocalState(root);
  const item = {id:'7',price:25,currency:'USD'} as Listing;
  expect(state.observe(item).priceChange).toBeUndefined();
  expect(state.observe(item).priceChange?.dropped).toBe(false);
  expect(state.observe({...item,price:null}).observedAt).toBeUndefined();
  expect(state.observe({...item,currency:'EUR',price:10}).priceChange).toBeUndefined();
  expect(new LocalState(root).observe({...item,price:20}).priceChange).toMatchObject({delta:-5,dropped:true});
});
