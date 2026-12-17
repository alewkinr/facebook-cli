const guidance = {
  AUTH: ['Facebook sign-in or verification required', 'Run facebook-cli login and quit dedicated Chrome after signing in.'],
  PROFILE: ['Dedicated Chrome profile unavailable', 'Quit dedicated Chrome and check profile permissions.'],
  BROWSER: ['Chrome connection failed', 'Check Google Chrome installation and retry.'],
  NAVIGATION: ['Page navigation failed', 'Check connectivity and retry.'],
  SCRAPE: ['Marketplace layout unavailable', 'Check Marketplace access and update the CLI.'],
  LOCATION: ['Marketplace location or radius could not be set', 'Check the --location spelling, retry with --headed, or omit --location.'],
  CATEGORY: ['Unsupported or unverified category', 'Use an exact visible category label or omit --category.'],
  STATE: ['Saved searches file is unreadable', 'Fix or remove ~/.facebook-cli/searches.json; it holds your saved searches.'],
  SAVED: ['Invalid or missing saved search', 'Check facebook-cli saved list.'],
  QUERY: ['Missing search query', 'Pass --query, or run a saved search with search --run <name>.'],
  USAGE: ['Invalid command or options', 'Check --help for required flags.'],
  INPUT: ['Minimum price cannot exceed maximum price', 'Check the search bounds.'],
  MISSING: ['Listing not found', 'Check the listing ID and availability.'],
  INTERNAL: ['Command or output failed', 'Retry with --debug.'],
} as const;

export type Code = keyof typeof guidance;
/**
 * An error with an explicit exit category. Output always uses the code's guidance; `detail`
 * only replaces the internal message (kept for --debug stacks and tests), never what users see.
 */
export class Failure extends Error {
  constructor(readonly code: Code, cause?: unknown, detail?: string) {
    super(detail ?? guidance[code][0], { cause });
  }
}

export function classify(error: unknown, fallback: Code = 'INTERNAL'): Failure {
  if (error instanceof Failure) return error;
  // Code in this repository throws Failure with an explicit code. Anything else comes from
  // outside: the agent-browser process adapter, or the runtime itself.
  if (error instanceof Error && error.name === 'AgentBrowserError') return new Failure('BROWSER', error);
  return new Failure(fallback, error);
}

export function describeFailure(error: unknown) {
  const {code} = classify(error);
  const [message,recovery] = guidance[code];
  return {code,message,recovery};
}

export function renderFailure(error: unknown, debug = false) {
  const info = describeFailure(error);
  // Only allow source coordinates, never exception text, URLs or local paths.
  const frames = debug && error instanceof Error
    ? error.stack?.match(/[\w-]+\.[jt]s:\d+:\d+/g)?.slice(0,6) : undefined;
  return info.message + '. ' + info.recovery + (debug ? '\n' + info.code + ' ' + (frames ?? []).join(' ') : '');
}

export function reportFailure(error: unknown, debug = false, json = false) {
  const detail = renderFailure(error,debug);
  console.error(json ? JSON.stringify({error: {
    ...describeFailure(error), debug: debug ? detail.split('\n')[1] : undefined,
  }}) : detail);
  process.exitCode = 1;
}
