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
  exclude:z.array(z.string().min(1)).min(1).optional(),
});
export type Filters = z.infer<typeof filters>;

/** Price changes kept per listing and currency; older ones are dropped first. */
export const PRICE_HISTORY_LIMIT = 100;
/** IDs remembered per filter set; the least recently returned are forgotten first. */
export const SEEN_LIMIT = 2000;

function validate(input:Partial<Filters>): Filters {
  if (!input.query) throw new Failure('QUERY');
  const result = filters.safeParse(input);
  if (!result.success) throw new Failure('USAGE');
  const {'min-price':min,'max-price':max} = result.data;
  if (min !== undefined && max !== undefined && min > max) throw new Failure('INPUT');
  return result.data;
}

const CACHES = new Set(['seen','prices']);

export class LocalState {
  constructor(
    private root = join(homedir(),'.facebook-cli'),
    private warn: (message:string) => void = message => console.error(message),
  ) {}

  private read<T>(name:string, schema:z.ZodType<T>):T {
    ensureSessionDir(this.root);
    const path = join(this.root,name+'.json');
    if (!existsSync(path)) return schema.parse({});
    try {
      return schema.parse(JSON.parse(readFileSync(path,'utf8')));
    } catch (error) {
      // Saved searches are user data: never discard them. Seen IDs and prices are caches.
      if (!CACHES.has(name)) throw new Failure('STATE', error);
      const aside = `${path}.${Date.now()}.corrupt`;
      renameSync(path,aside);
      this.warn(`Unreadable ${name}.json moved to ${aside}; starting it afresh.`);
      return schema.parse({});
    }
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
    // Record changes only, so `since` is when the previous price was first seen.
    if (previous?.price !== current.price) {
      series.push(current);
      this.write('prices',{...data,[key]:series.slice(-PRICE_HISTORY_LIMIT)});
    }
    if (!previous) return {...row,observedAt:current.at};
    const delta = Number((row.price-previous.price).toFixed(2));
    return {...row,observedAt:current.at,priceChange:{
      previous:previous.price, since:previous.at, delta, dropped:delta < 0,
    }};
  }

  private seenKey(options: Filters) {
    // Zod normalizes property order. Changing the page size or the excluded words only changes
    // which listings are shown, so it keeps the same identity and the same seen history.
    return JSON.stringify({...filters.parse(options),limit:undefined,exclude:undefined});
  }

  /** IDs already returned for these filters. */
  seenIds(options: Filters): Set<string> {
    return new Set(this.read('seen',z.record(z.string(),z.array(z.string())))[this.seenKey(options)]);
  }

  unseen(options: Filters, rows: Listing[], reset = false) {
    const schema = z.record(z.string(),z.array(z.string()));
    const data = this.read('seen',schema);
    const key = this.seenKey(options);
    const ids = new Set(reset ? [] : data[key]);
    const returned = new Set<string>();
    const listings = rows.filter(row => {
      if (ids.has(row.id) || returned.has(row.id)) return false;
      returned.add(row.id);
      return true;
    });
    const commit = () => {
      // Re-read: other searches may have committed since this one started. Keep their keys,
      // and IDs another run of these filters added, then move this run's IDs to the end so
      // only listings no longer returned age out of the cap.
      const fresh = this.read('seen',schema);
      const merged = new Set(reset ? ids : [...(fresh[key] ?? []),...ids]);
      for (const row of rows) { merged.delete(row.id); merged.add(row.id); }
      this.write('seen',{...fresh,[key]:[...merged].slice(-SEEN_LIMIT)});
    };
    return { listings, commit };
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
