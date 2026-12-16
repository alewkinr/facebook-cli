import { expect, test } from 'bun:test';
import { AuthManager } from './auth';
import type { BrowserManager } from './browser';

function session(path: string, signedIn: boolean, prompt = false) {
  const page = {
    navigate: async () => {},
    getUrl: async () => 'https://www.facebook.com' + path,
    getCount: async (selector: string) => Number(selector.includes('pass') ? prompt : signedIn),
  };
  let authenticated = false;
  const auth = new AuthManager({
    launch: async () => page,
    humanDelay: async () => {},
    isAuthenticated: () => authenticated,
    markAuthenticated: () => { authenticated = true; },
  } as unknown as BrowserManager);
  return auth.ensureLoggedIn();
}

test('accepts signed-in UI without credentials or cookie access', async () => {
  await session('/', true);
});

test('missing session, prompts and checkpoints require manual login', async () => {
  for (const path of ['/login.php', '/checkpoint/', '/two_factor/', '/']) {
    await expect(session(path, path !== '/')).rejects.toThrow('facebook-cli login');
  }
  await expect(session('/', true, true)).rejects.toThrow('facebook-cli login');
});
