import { Browser, Page } from 'playwright';

export interface BrowserSession {
  browser: Browser;
  page: Page;
  runId: string;
}

export const sessions = new Map<string, BrowserSession>();

// Cleanup function to close browsers on server shutdown
if (typeof process !== 'undefined') {
  process.on('SIGTERM', async () => {
    for (const [sessionId, { browser }] of sessions) {
      await browser.close();
    }
    sessions.clear();
  });
}

