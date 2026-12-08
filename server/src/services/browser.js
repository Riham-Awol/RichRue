import { config } from '../config.js';

/** Launch Chromium via Playwright. Uses CHROMIUM_PATH if set, otherwise Playwright's own browser. */
export async function launchBrowser({ headless = config.automation.headless } = {}) {
  let pw;
  try {
    pw = await import('playwright');
  } catch {
    throw new Error('Playwright is not installed. Run `npm install` and `npx playwright install chromium` in the project folder.');
  }
  const opts = { headless };
  if (config.automation.chromiumPath) opts.executablePath = config.automation.chromiumPath;
  try {
    return await pw.chromium.launch(opts);
  } catch (e) {
    if (!headless && /display|X server|XServer/i.test(e.message)) {
      return pw.chromium.launch({ ...opts, headless: true });
    }
    if (/Executable doesn't exist/i.test(e.message)) {
      throw new Error('Chromium for Playwright is not installed. Run `npx playwright install chromium` (or set CHROMIUM_PATH).');
    }
    throw e;
  }
}
