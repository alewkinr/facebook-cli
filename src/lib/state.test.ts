import {test,expect,afterEach} from 'bun:test';
import {mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import { LocalState, PRICE_HISTORY_LIMIT, SEEN_LIMIT } from './state';

const root = mkdtempSync(join(tmpdir(),'fb-state-'));
afterEach(()=>rmSync(root,{recursive:true,force:true}));

test('saved filters survive restart and overrides are temporary',()=>{
  new LocalState(root).put('desk',{query:'desk',limit:3});
  const state = new LocalState(root);
  expect(state.get('desk')).toEqual({query:'desk',limit:3});
  expect(state.resolve('desk',{limit:1}).limit).toBe(1);
  expect(state.resolve('desk',{}).limit).toBe(3);
  state.remove('desk');
  expect(state.list()).toEqual({});
});

test('saved searches reject unknown names, missing queries and inverted bounds',()=>{
  const state = new LocalState(root);
  const code = (run:()=>unknown) => { try { run(); } catch (error) { return (error as {code?:string}).code; } };
  expect(code(()=>state.get('nope'))).toBe('SAVED');
  expect(code(()=>state.remove('nope'))).toBe('SAVED');
  expect(code(()=>state.resolve('nope',{}))).toBe('SAVED');
  expect(code(()=>state.put('toString',{query:'x'}))).toBe('SAVED');
  expect(code(()=>state.put('a',{limit:2}))).toBe('QUERY');
  expect(code(()=>state.resolve(undefined,{limit:2}))).toBe('QUERY');
  expect(code(()=>state.put('a',{query:'x','min-price':9,'max-price':1}))).toBe('INPUT');
  expect(state.list()).toEqual({});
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

test('price history records changes only and keeps a bounded series',()=>{
  const state = new LocalState(root);
  const item = {id:'9',price:100,currency:'USD'} as Listing;
  const at = (day:number) => new Date(Date.UTC(2026,0,day));
  state.observe(item,at(1));
  expect(state.observe(item,at(2)).priceChange).toMatchObject({previous:100,since:at(1).toISOString(),delta:0});
  expect(state.observe({...item,price:90},at(3)).priceChange).toMatchObject({since:at(1).toISOString(),delta:-10});
  for (let i = 0; i < PRICE_HISTORY_LIMIT + 5; i++) state.observe({...item,price:i},at(4));
  const stored = JSON.parse(readFileSync(join(root,'prices.json'),'utf8'));
  expect(stored[JSON.stringify(['9','USD'])]).toHaveLength(PRICE_HISTORY_LIMIT);
});

test('a commit keeps what other searches committed after it started',()=>{
  const state = new LocalState(root);
  const desk = {query:'desk',limit:5};
  const lamp = {query:'lamp',limit:5};
  const slow = state.unseen(desk,[{id:'d1'}] as Listing[]);
  state.unseen(lamp,[{id:'l1'}] as Listing[]).commit();
  state.unseen(desk,[{id:'d2'}] as Listing[]).commit();
  slow.commit();
  expect(state.unseen(lamp,[{id:'l1'}] as Listing[]).listings).toEqual([]);
  expect(state.unseen(desk,[{id:'d1'},{id:'d2'}] as Listing[]).listings).toEqual([]);
});

test('seen IDs are capped, forgetting listings no longer returned first',()=>{
  const state = new LocalState(root);
  const options = {query:'lamp',limit:20};
  const rows = (ids:string[]) => ids.map(id => ({id})) as Listing[];
  const many = Array.from({length:SEEN_LIMIT},(_,i)=>'n'+i);
  state.unseen(options,rows(['keep','old'])).commit();
  state.unseen(options,rows(['keep',...many.slice(0,SEEN_LIMIT-1)])).commit();
  const next = state.unseen(options,rows(['keep','old']));
  expect(next.listings.map(row => row.id)).toEqual(['old']);
});

test('damaged caches are moved aside, damaged saved searches fail as STATE',()=>{
  const warnings: string[] = [];
  const state = new LocalState(root, message => { warnings.push(message); });
  state.list(); // creates the private state directory
  writeFileSync(join(root,'seen.json'),'{"truncated":');
  writeFileSync(join(root,'prices.json'),'{"k":"not an array"}');
  expect(state.unseen({query:'x',limit:1},[{id:'a'}] as Listing[]).listings).toHaveLength(1);
  expect(state.observe({id:'a',price:5,currency:'USD'} as Listing).observedAt).toBeDefined();
  expect(warnings).toHaveLength(2);
  expect(readdirSync(root).filter(name => name.endsWith('.corrupt'))).toHaveLength(2);
  writeFileSync(join(root,'searches.json'),'not json');
  expect(() => state.list()).toThrow(expect.objectContaining({code:'STATE'}));
  expect(readFileSync(join(root,'searches.json'),'utf8')).toBe('not json');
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

test('excluded words are saved but keep the seen history of the search',()=>{
  const state = new LocalState(root);
  state.put('desk',{query:'desk',exclude:['case']});
  expect(state.get('desk').exclude).toEqual(['case']);
  const row = {id:'1'} as Listing;
  state.unseen({query:'desk',limit:20},[row]).commit();
  expect(state.seenIds({query:'desk',limit:20,exclude:['case','wanted']})).toEqual(new Set(['1']));
});
