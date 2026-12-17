const guidance = {
  AUTH: ['Facebook sign-in or verification required', 'Run facebook-cli login and quit dedicated Chrome after signing in.'],
  PROFILE: ['Dedicated Chrome profile unavailable', 'Quit dedicated Chrome and check profile permissions.'],
  BROWSER: ['Chrome connection failed', 'Check Google Chrome installation and retry.'],
  NAVIGATION: ['Page navigation failed', 'Check connectivity and retry.'],
  SCRAPE: ['Marketplace layout unavailable', 'Check Marketplace access and update the CLI.'],
  CATEGORY: ['Unsupported or unverified category', 'Use an exact visible category label or omit --category.'],
  SAVED: ['Invalid or missing saved search', 'Check facebook-cli saved list.'],
  QUERY: ['Missing search query', 'Pass --query, or run a saved search with search --run <name>.'],
  USAGE: ['Invalid command or options', 'Check --help for required flags.'],
  INPUT: ['Minimum price cannot exceed maximum price', 'Check the search bounds.'],
  MISSING: ['Listing not found', 'Check the listing ID and availability.'],
  INTERNAL: ['Command or output failed', 'Retry with --debug.'],
} as const;

export type Code = keyof typeof guidance;
export class Failure extends Error {
  constructor(readonly code: Code, cause?: unknown) {
    super(guidance[code][0], { cause });
  }
}

export function classify(error: unknown, fallback: Code = 'INTERNAL'): Failure {
  if (error instanceof Failure) return error;
  const message = error instanceof Error ? error.message : '';
  if (/profile|locked/i.test(message)) return new Failure('PROFILE', error);
  if (/verification|session expired|facebook-cli login/i.test(message)) return new Failure('AUTH', error);
  if (/category/i.test(message)) return new Failure('CATEGORY', error);
  if (/Minimum price cannot exceed/.test(message)) return new Failure('INPUT', error);
  if (/Listing not found/.test(message)) return new Failure('MISSING', error);
  if (/Marketplace|selector/.test(message)) return new Failure('SCRAPE', error);
  if (/Chrome|agent-browser|browser/i.test(message)) return new Failure('BROWSER', error);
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
