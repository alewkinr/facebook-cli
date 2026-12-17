import type { Listing } from '../types';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { ensureSessionDir } from '../config';
import { Failure } from './errors';

const filters = z.object({
  query:z.string().min(1), limit:z.number().int().positive().default(20),
  category:z.string().optional(), location:z.string().optional(), radius:z.number().positive().optional(),
  'min-price':z.number().nonnegative().optional(), 'max-price':z.number().nonnegative().optional(),
  sort:z.enum(['newest','cheapest']).optional(),
});
export type Filters = z.infer<typeof filters>;

function validate(input:Partial<Filters>): Filters {
  if (!input.query) throw new Failure('QUERY');
  const result = filters.safeParse(input);
  if (!result.success) throw new Failure('USAGE');
  const {'min-price':min,'max-price':max} = result.data;
  if (min !== undefined && max !== undefined && min > max) throw new Failure('INPUT');
  return result.data;
}

export class LocalState {
  constructor(private root = join(homedir(),'.facebook-cli')) {}

  private read<T>(name:string, schema:z.ZodType<T>):T {
    ensureSessionDir(this.root);
    const path = join(this.root,name+'.json');
    return schema.parse(existsSync(path) ? JSON.parse(readFileSync(path,'utf8')) : {});
  }

  private write(name:string,value:unknown) {
    const path = join(this.root,name+'.json');
    const temp = path+'.'+crypto.randomUUID();
    writeFileSync(temp, JSON.stringify(value), {flag:'wx',mode:0o600});
    renameSync(temp,path);
  }

  observe(row: Listing, now = new Date()): Listing {
    if (row.price === null) return row;
    const observation = z.object({at:z.string(),price:z.number()});
    const data = this.read('prices',z.record(z.string(),z.array(observation)));
    const key = JSON.stringify([row.id,row.currency]);
    const series = data[key] ?? [];
    const previous = series.at(-1);
    const current = {at:now.toISOString(),price:row.price};
    series.push(current);
    this.write('prices',{...data,[key]:series});
    if (!previous) return {...row,observedAt:current.at};
    const delta = Number((row.price-previous.price).toFixed(2));
    return {...row,observedAt:current.at,priceChange:{
      previous:previous.price, since:previous.at, delta, dropped:delta < 0,
    }};
  }

  unseen(options: Filters, rows: Listing[], reset = false) {
    const data = this.read('seen',z.record(z.string(),z.array(z.string())));
    // Zod normalizes property order. Changing the page size keeps the same identity.
    const key = JSON.stringify({...filters.parse(options),limit:undefined});
    const ids = new Set(reset ? [] : data[key]);
    const listings = rows.filter(row => {
      if (ids.has(row.id)) return false;
      ids.add(row.id);
      return true;
    });
    return { listings, commit: () => this.write('seen',{...data,[key]:[...ids]}) };
  }

  list(): Record<string, Filters> {
    return this.read('searches',z.record(z.string(),filters));
  }

  get(name:string): Filters {
    const data = this.list();
    if (!Object.hasOwn(data,name)) throw new Failure('SAVED');
    return data[name]!;
  }

  put(name:string, input:Partial<Filters>): Filters {
    if (!name.trim() || name in Object.prototype) throw new Failure('SAVED');
    const data = this.list();
    data[name] = validate(input);
    this.write('searches',data);
    return data[name];
  }

  remove(name:string): void {
    const data = this.list();
    if (!Object.hasOwn(data,name)) throw new Failure('SAVED');
    delete data[name];
    this.write('searches',data);
  }

  /** Saved filters for name, if any, with defined overrides applied for this run only. */
  resolve(name:string|undefined, overrides:Partial<Filters>): Filters {
    const base = name ? this.get(name) : undefined;
    const defined = Object.fromEntries(Object.entries(overrides).filter(([,v])=>v!==undefined));
    return validate({...base,...defined});
  }
}
