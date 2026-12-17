const guidance = {
  AUTH: ['Facebook sign-in or verification required', 'Run facebook-cli login and quit dedicated Chrome after signing in.'],
  PROFILE: ['Dedicated Chrome profile unavailable', 'Quit dedicated Chrome and check profile permissions.'],
  BROWSER: ['Chrome connection failed', 'Check the Google Chrome installation (or FACEBOOK_CLI_CHROME) and retry.'],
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
  const failure = classify(error);
  const [message,recovery] = guidance[failure.code];
  // Usage details only restate the command line, so unlike other details they are safe to show.
  const detail = failure.code === 'USAGE' && failure.message !== message ? failure.message : undefined;
  return {code:failure.code,message,recovery,detail};
}

export function renderFailure(error: unknown, debug = false) {
  const info = describeFailure(error);
  // Only allow source coordinates, never exception text, URLs or local paths.
  const frames = debug && error instanceof Error
    ? error.stack?.match(/[\w-]+\.[jt]s:\d+:\d+/g)?.slice(0,6) : undefined;
  const detail = info.detail ? ` (${info.detail})` : '';
  return info.message + detail + '. ' + info.recovery + (debug ? '\n' + info.code + ' ' + (frames ?? []).join(' ') : '');
}

export function reportFailure(error: unknown, debug = false, json = false) {
  const detail = renderFailure(error,debug);
  console.error(json ? JSON.stringify({error: {
    ...describeFailure(error), debug: debug ? detail.split('\n')[1] : undefined,
  }}) : detail);
  process.exitCode = 1;
}

const ANSI_COLOR = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');

export type Dispatchable = { handler?: (args: never) => unknown; commands?: Dispatchable[] };

/**
 * Bunli 0.5 has no validation hook: before dispatch it prints its errors with console.error
 * and calls process.exit(1). In JSON mode, buffer those lines and report them as one USAGE
 * error with Bunli's text as `detail`. The console is restored as soon as one of our handlers
 * starts, so diagnostics written while a command runs pass through untouched.
 */
export function captureParseErrors(commands: readonly Dispatchable[], stderr: typeof console.error) {
  const lines: string[] = [];
  const restore = () => {
    if (console.error !== capture) return;
    console.error = stderr;
    for (const line of lines.splice(0)) stderr(line);
  };
  const capture = (...parts: unknown[]) => {
    if (String(parts[0]).startsWith('{"error":')) return stderr(...parts);
    lines.push(parts.map(String).join(' '));
  };
  const wrap = (list: readonly Dispatchable[]) => {
    for (const command of list) {
      const handler = command.handler;
      if (handler) command.handler = ((handlerArgs: never) => { restore(); return handler(handlerArgs); }) as never;
      if (command.commands) wrap(command.commands);
    }
  };
  wrap(commands);
  console.error = capture;
  process.once('exit', () => {
    if (console.error !== capture) return;
    console.error = stderr;
    const detail = lines.join(' ').replace(ANSI_COLOR, '').replace(/\s+/g, ' ').trim();
    if (detail) stderr(JSON.stringify({error: {...describeFailure(new Failure('USAGE')), detail}}));
  });
}
