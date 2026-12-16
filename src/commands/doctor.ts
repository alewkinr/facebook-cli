import { defineCommand } from '@bunli/core';
import { installedChrome, marketplaceChrome } from '../lib/chrome';
import { browserManager } from '../lib/browser';
import { authManager, assertNoLoginPrompt } from '../lib/auth';
import { classify, describeFailure, Failure, type Code } from '../lib/errors';

const checks = {
  chrome: installedChrome,
  profile: () => marketplaceChrome(),
  connection: () => browserManager.launch(),
  signIn: () => authManager.ensureLoggedIn(),
  marketplace: async () => {
    const page = browserManager.getPage();
    await page.navigate('https://www.facebook.com/marketplace/');
    await browserManager.humanDelay();
    const url = await page.getUrl();
    await assertNoLoginPrompt(page,url);
    if (!url.startsWith('https://www.facebook.com/marketplace/')
      || !await page.getCount('[role="main"] a[href*="/marketplace/item/"], a[href*="/marketplace/category/"]')) {
      throw new Failure('SCRAPE');
    }
  },
};
type Stage = keyof typeof checks;
const fallback: Record<Stage,Code> = {
  chrome:'BROWSER', profile:'PROFILE', connection:'BROWSER', signIn:'AUTH', marketplace:'NAVIGATION',
};

export async function diagnose(steps: Record<Stage,()=>unknown> = checks, close = () => browserManager.close()) {
  const results = [];
  let failed = false;
  for (const stage of Object.keys(fallback) as Stage[]) {
    if (failed) {
      results.push({stage,status:'skipped'});
      continue;
    }
    try {
      await steps[stage]();
      results.push({stage,status:'ok'});
    } catch (error) {
      failed = true;
      results.push({stage,status:'failed',...describeFailure(classify(error,fallback[stage]))});
    }
  }
  try { await close(); } catch {
    results.push({stage:'cleanup',status:'failed',...describeFailure(new Failure('BROWSER'))});
  }
  return results;
}

export const doctorCommand = defineCommand({
  name:'doctor',
  description:'Check Chrome, profile, connectivity, sign-in and Marketplace access',
  handler: async () => {
    const results = await diagnose();
    console.log(JSON.stringify({results},null,2));
    if (results.some(row => row.status === 'failed')) process.exitCode = 1;
  },
});
