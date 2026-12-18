import { defineCommand } from '@bunli/core';
import { LocalState, type Filters } from '../lib/state';
import { Failure, reportFailure } from '../lib/errors';
import { debugOption, filterOptions, formatOption } from './filters';

type Format = 'json' | 'markdown';
type Print = (text: string) => void;

function filtersToMarkdown(name: string, filters: Filters): string {
  const lines = Object.entries(filters).map(([key, value]) =>
    `- **${key}:** ${Array.isArray(value) ? value.join(', ') : value}`);
  return `## ${name}\n${lines.join('\n')}\n`;
}

function nameFrom(positional: string[]): string {
  const name = positional[0]?.trim();
  if (!name) throw new Failure('USAGE');
  return name;
}

export function runSavedList(format: Format, state = new LocalState(), print: Print = console.log) {
  const searches = state.list();
  if (format === 'json') return print(JSON.stringify({ searches }, null, 2));
  const names = Object.keys(searches);
  print('# Saved searches\n\n' + (names.length
    ? names.map((name) => filtersToMarkdown(name, searches[name]!)).join('\n')
    : 'No saved searches.\n'));
}

export function runSavedShow(name: string, format: Format, state = new LocalState(), print: Print = console.log) {
  const filters = state.get(name);
  print(format === 'json' ? JSON.stringify({ name, filters }, null, 2) : filtersToMarkdown(name, filters));
}

export function runSavedAdd(name: string, input: Partial<Filters>, state = new LocalState(), print: Print = console.log) {
  const filters = state.put(name, input);
  print(JSON.stringify({ saved: name, filters }, null, 2));
}

export function runSavedRemove(name: string, state = new LocalState(), print: Print = console.log) {
  state.remove(name);
  print(JSON.stringify({ removed: name }));
}

const listCommand = defineCommand({
  name: 'list',
  description: 'List saved searches',
  options: { format: formatOption, debug: debugOption },
  handler: async ({ flags }) => {
    try { runSavedList(flags.format); } catch (error) { reportFailure(error, flags.debug, flags.format === 'json'); }
  },
});

const showCommand = defineCommand({
  name: 'show',
  description: 'Show the filters of a saved search: saved show <name>',
  options: { format: formatOption, debug: debugOption },
  handler: async ({ flags, positional }) => {
    try { runSavedShow(nameFrom(positional), flags.format); } catch (error) { reportFailure(error, flags.debug, flags.format === 'json'); }
  },
});

const addCommand = defineCommand({
  name: 'add',
  description: 'Save or replace a search without running it: saved add <name> --query ...',
  options: { ...filterOptions, debug: debugOption },
  handler: async ({ flags, positional }) => {
    try { runSavedAdd(nameFrom(positional), flags); } catch (error) { reportFailure(error, flags.debug, true); }
  },
});

const removeCommand = defineCommand({
  name: 'remove',
  description: 'Remove a saved search: saved remove <name>',
  options: { debug: debugOption },
  handler: async ({ flags, positional }) => {
    try { runSavedRemove(nameFrom(positional)); } catch (error) { reportFailure(error, flags.debug, true); }
  },
});

export const savedCommand = defineCommand({
  name: 'saved',
  description: 'Manage saved searches (list, show, add, remove). Run one with search --run <name>',
  commands: [listCommand, showCommand, addCommand, removeCommand],
  // Reached only without a known subcommand.
  handler: async () => reportFailure(new Failure('USAGE')),
});
