import { Browser, Page, chromium, BrowserContext } from 'playwright';

export interface LiveBrowserState {
  browser: Browser | null;
  context: BrowserContext | null;
  page: Page | null;
  popups: Page[];
  activePageIndex: number; // 0 = main page, 1+ = popup index
  isRunning: boolean;
  currentUrl: string;
  lastScreenshot: string | null;
  lastUpdated: number;
}

// Global state for the live browser
let liveBrowser: LiveBrowserState = {
  browser: null,
  context: null,
  page: null,
  popups: [],
  activePageIndex: 0,
  isRunning: false,
  currentUrl: '',
  lastScreenshot: null,
  lastUpdated: 0,
};

// Get the currently active page (main or popup)
function getActivePage(): Page | null {
  if (liveBrowser.activePageIndex === 0) {
    return liveBrowser.page;
  }
  const popupIndex = liveBrowser.activePageIndex - 1;
  if (popupIndex >= 0 && popupIndex < liveBrowser.popups.length) {
    return liveBrowser.popups[popupIndex];
  }
  return liveBrowser.page;
}

export async function startLiveBrowser(options?: { headless?: boolean }): Promise<{ success: boolean; error?: string }> {
  if (liveBrowser.isRunning && liveBrowser.browser) {
    return { success: true };
  }

  // Default to VISIBLE browser so user can watch the agent
  const headless = options?.headless ?? false;
  
  console.log(`[BROWSER] 🚀 Starting browser in ${headless ? 'HEADLESS' : 'VISIBLE'} mode...`);

  try {
    const browser = await chromium.launch({ 
      headless: headless,
      // Make the window larger and more visible
      args: headless ? [] : [
        '--start-maximized',
        '--disable-blink-features=AutomationControlled',
      ],
    });
    
    const context = await browser.newContext({
      viewport: headless ? { width: 1280, height: 720 } : null, // null = use full window size
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    });
    
    const page = await context.newPage();
    
    liveBrowser = {
      browser,
      context,
      page,
      popups: [],
      activePageIndex: 0,
      isRunning: true,
      currentUrl: '',
      lastScreenshot: null,
      lastUpdated: Date.now(),
    };

    // Listen for popup windows (OAuth, etc.)
    context.on('page', async (popup) => {
      console.log('[BROWSER] 🪟 New popup window detected!', popup.url());
      liveBrowser.popups.push(popup);
      
      // Automatically switch to the popup
      liveBrowser.activePageIndex = liveBrowser.popups.length;
      console.log(`[BROWSER] 🔄 Switched to popup #${liveBrowser.activePageIndex}`);
      
      // Update URL
      liveBrowser.currentUrl = popup.url();
      liveBrowser.lastUpdated = Date.now();
      
      // Listen for popup close
      popup.on('close', () => {
        console.log('[BROWSER] 🪟 Popup closed');
        const index = liveBrowser.popups.indexOf(popup);
        if (index > -1) {
          liveBrowser.popups.splice(index, 1);
        }
        // Switch back to main page if we were on this popup
        if (liveBrowser.activePageIndex > liveBrowser.popups.length) {
          liveBrowser.activePageIndex = 0;
          liveBrowser.currentUrl = liveBrowser.page?.url() || '';
          console.log('[BROWSER] 🔄 Switched back to main page');
        }
        liveBrowser.lastUpdated = Date.now();
      });

      // Wait for popup to load
      try {
        await popup.waitForLoadState('domcontentloaded', { timeout: 10000 });
        liveBrowser.currentUrl = popup.url();
        liveBrowser.lastUpdated = Date.now();
      } catch (e) {
        console.log('[BROWSER] Popup load timeout (continuing anyway)');
      }
    });

    return { success: true };
  } catch (error) {
    console.error('Failed to start live browser:', error);
    return { success: false, error: String(error) };
  }
}

export async function stopLiveBrowser(): Promise<void> {
  if (liveBrowser.browser) {
    await liveBrowser.browser.close();
  }
  liveBrowser = {
    browser: null,
    context: null,
    page: null,
    popups: [],
    activePageIndex: 0,
    isRunning: false,
    currentUrl: '',
    lastScreenshot: null,
    lastUpdated: 0,
  };
}

// ==================== POPUP MANAGEMENT ====================

export function getPopupCount(): number {
  return liveBrowser.popups.length;
}

export function getActivePageInfo(): { isPopup: boolean; index: number; url: string } {
  const activePage = getActivePage();
  return {
    isPopup: liveBrowser.activePageIndex > 0,
    index: liveBrowser.activePageIndex,
    url: activePage?.url() || '',
  };
}

export async function switchToMainPage(): Promise<{ success: boolean; error?: string }> {
  if (!liveBrowser.page) {
    return { success: false, error: 'Browser not started' };
  }
  
  liveBrowser.activePageIndex = 0;
  liveBrowser.currentUrl = liveBrowser.page.url();
  liveBrowser.lastUpdated = Date.now();
  console.log('[BROWSER] 🔄 Switched to main page');
  return { success: true };
}

export async function switchToPopup(index: number = 0): Promise<{ success: boolean; error?: string }> {
  if (index < 0 || index >= liveBrowser.popups.length) {
    return { success: false, error: `Popup ${index} not found. Available: ${liveBrowser.popups.length}` };
  }
  
  liveBrowser.activePageIndex = index + 1;
  liveBrowser.currentUrl = liveBrowser.popups[index].url();
  liveBrowser.lastUpdated = Date.now();
  console.log(`[BROWSER] 🔄 Switched to popup #${index + 1}`);
  return { success: true };
}

export async function switchToLatestPopup(): Promise<{ success: boolean; error?: string }> {
  if (liveBrowser.popups.length === 0) {
    return { success: false, error: 'No popups available' };
  }
  
  return switchToPopup(liveBrowser.popups.length - 1);
}

export async function closeCurrentPopup(): Promise<{ success: boolean; error?: string }> {
  if (liveBrowser.activePageIndex === 0) {
    return { success: false, error: 'Cannot close main page' };
  }
  
  const popupIndex = liveBrowser.activePageIndex - 1;
  const popup = liveBrowser.popups[popupIndex];
  
  if (popup) {
    await popup.close();
    console.log('[BROWSER] 🪟 Closed popup');
  }
  
  return { success: true };
}

export async function waitForPopup(timeout: number = 10000): Promise<{ success: boolean; error?: string }> {
  const startCount = liveBrowser.popups.length;
  const startTime = Date.now();
  
  while (Date.now() - startTime < timeout) {
    if (liveBrowser.popups.length > startCount) {
      console.log('[BROWSER] 🪟 Popup detected!');
      return { success: true };
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  
  return { success: false, error: 'Timeout waiting for popup' };
}

export async function navigateTo(url: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    liveBrowser.currentUrl = url;
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Navigation error:', error);
    return { success: false, error: String(error) };
  }
}

// Visual highlight helper - shows user what element is being interacted with
async function highlightElement(page: Page, selector: string, color: string = '#ff0000', duration: number = 500): Promise<void> {
  try {
    await page.evaluate(({ sel, col, dur }) => {
      const element = document.querySelector(sel);
      if (element) {
        const htmlEl = element as HTMLElement;
        const originalOutline = htmlEl.style.outline;
        const originalBackground = htmlEl.style.backgroundColor;
        
        // Add highlight
        htmlEl.style.outline = `3px solid ${col}`;
        htmlEl.style.backgroundColor = `${col}22`;
        htmlEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        
        // Remove highlight after duration
        setTimeout(() => {
          htmlEl.style.outline = originalOutline;
          htmlEl.style.backgroundColor = originalBackground;
        }, dur);
      }
    }, { sel: selector, col: color, dur: duration });
  } catch (e) {
    // Ignore highlight errors - non-critical
  }
}

export async function clickElement(selector: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  console.log(`[CLICK] 👆 Clicking "${selector}"`);

  // Extract text from text= selector for flexible matching
  const textMatch = selector.match(/^text="([^"]+)"$/i) || selector.match(/^text=(.+)$/i);
  const searchText = textMatch ? textMatch[1] : null;

  try {
    // Highlight element before clicking (visual feedback)
    await highlightElement(page, selector, '#00ff00', 800);
    await new Promise(resolve => setTimeout(resolve, 300));
    
    await page.click(selector, { timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    // Check if click opened a popup and auto-switch
    if (liveBrowser.popups.length > 0 && liveBrowser.activePageIndex === 0) {
      console.log('[BROWSER] 🪟 Popup detected after click, auto-switching...');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    return { success: true };
  } catch (error) {
    console.log('[CLICK] Primary click failed, trying fallbacks...');
    
    // Fallback 1: Force click (bypasses actionability checks)
    try {
      console.log('[CLICK] Fallback 1: Force click...');
      await page.click(selector, { force: true, timeout: 5000 });
      liveBrowser.lastUpdated = Date.now();
      return { success: true };
    } catch (forceError) {
      console.log('[CLICK] Force click failed');
    }
    
    // Fallback 2: Use locator with more flexible matching
    try {
      console.log('[CLICK] Fallback 2: Using locator...');
      const locator = page.locator(selector).first();
      await locator.click({ timeout: 5000 });
      liveBrowser.lastUpdated = Date.now();
      return { success: true };
    } catch (locatorError) {
      console.log('[CLICK] Locator click failed');
    }
    
    // Fallback 3: If it's a text selector, try getByText with partial matching
    if (searchText) {
      try {
        console.log(`[CLICK] Fallback 3: getByText partial match for "${searchText}"...`);
        // Try exact first
        await page.getByText(searchText, { exact: false }).first().click({ timeout: 5000 });
        liveBrowser.lastUpdated = Date.now();
        return { success: true };
      } catch (textError) {
        console.log('[CLICK] getByText failed');
      }
      
      // Fallback 3b: Try getByRole button with name
      try {
        console.log(`[CLICK] Fallback 3b: getByRole button with name "${searchText}"...`);
        await page.getByRole('button', { name: searchText }).first().click({ timeout: 5000 });
        liveBrowser.lastUpdated = Date.now();
        return { success: true };
      } catch (roleError) {
        console.log('[CLICK] getByRole button failed');
      }
      
      // Fallback 3c: Try clicking parent element containing the text
      try {
        console.log(`[CLICK] Fallback 3c: Find element containing text and click...`);
        const clicked = await page.evaluate((text) => {
          // Find all elements containing this text
          const walker = document.createTreeWalker(
            document.body,
            NodeFilter.SHOW_TEXT,
            null
          );
          let node;
          while (node = walker.nextNode()) {
            if (node.textContent && node.textContent.includes(text)) {
              // Find the clickable parent (button, a, div with onclick, etc.)
              let el = node.parentElement;
              for (let i = 0; i < 5 && el; i++) {
                const tagName = el.tagName.toLowerCase();
                const role = el.getAttribute('role');
                const hasClick = el.onclick !== null || tagName === 'button' || tagName === 'a' || role === 'button';
                if (hasClick || el.style.cursor === 'pointer') {
                  (el as HTMLElement).click();
                  return true;
                }
                el = el.parentElement;
              }
              // Just click the text's parent anyway
              if (node.parentElement) {
                (node.parentElement as HTMLElement).click();
                return true;
              }
            }
          }
          return false;
        }, searchText);
        if (clicked) {
          liveBrowser.lastUpdated = Date.now();
          return { success: true };
        }
      } catch (evalError) {
        console.log('[CLICK] Text search click failed');
      }
    }
    
    // Fallback 4: Scroll into view first, then click
    try {
      console.log('[CLICK] Fallback 4: Scroll then click...');
      const locator = page.locator(selector).first();
      await locator.scrollIntoViewIfNeeded({ timeout: 3000 });
      await new Promise(resolve => setTimeout(resolve, 300));
      await locator.click({ timeout: 5000 });
      liveBrowser.lastUpdated = Date.now();
      return { success: true };
    } catch (scrollClickError) {
      console.log('[CLICK] Scroll+click failed');
    }
    
    // Fallback 5: Hover first then click (for Notion menus that appear on hover)
    try {
      console.log('[CLICK] Fallback 5: Hover then click...');
      const locator = page.locator(selector).first();
      await locator.hover({ timeout: 3000 });
      await new Promise(resolve => setTimeout(resolve, 500));
      await locator.click({ timeout: 5000 });
      liveBrowser.lastUpdated = Date.now();
      return { success: true };
    } catch (hoverError) {
      console.log('[CLICK] Hover+click failed');
    }
    
    // Fallback 6: JavaScript click (last resort)
    try {
      console.log('[CLICK] Fallback 6: JavaScript click...');
      const clicked = await page.evaluate((sel) => {
        const element = document.querySelector(sel);
        if (element) {
          (element as HTMLElement).click();
          return true;
        }
        return false;
      }, selector);
      if (clicked) {
        liveBrowser.lastUpdated = Date.now();
        return { success: true };
      }
    } catch (jsError) {
      console.log('[CLICK] JavaScript click failed');
    }
    
    // Fallback 7: Try clicking with dispatchEvent (for React/Vue apps)
    try {
      console.log('[CLICK] Fallback 7: dispatchEvent click...');
      const clicked = await page.evaluate((sel) => {
        const element = document.querySelector(sel);
        if (element) {
          element.dispatchEvent(new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            view: window
          }));
          return true;
        }
        return false;
      }, selector);
      if (clicked) {
        liveBrowser.lastUpdated = Date.now();
        return { success: true };
      }
    } catch (dispatchError) {
      console.log('[CLICK] dispatchEvent click failed');
    }
    
    console.error('[CLICK] All click methods failed:', error);
    return { success: false, error: String(error) };
  }
}

export async function doubleClick(selector: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.dblclick(selector, { timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Double click error:', error);
    return { success: false, error: String(error) };
  }
}

export async function rightClick(selector: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.click(selector, { button: 'right', timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Right click error:', error);
    return { success: false, error: String(error) };
  }
}

export async function typeText(selector: string, text: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  console.log(`[TYPING] ⌨️ Typing "${text}" into "${selector}"`);

  try {
    // Step 1: Wait for element to exist and be visible
    console.log('[TYPING] Step 1: Waiting for element...');
    try {
      await page.waitForSelector(selector, { 
        state: 'visible',
        timeout: 10000 
      });
    } catch (waitError) {
      // Try with 'attached' state if visible fails
      console.log('[TYPING] Element not visible, trying attached...');
      await page.waitForSelector(selector, { 
        state: 'attached',
        timeout: 5000 
      });
    }

    // Step 2: Highlight the element (visual feedback for user)
    console.log('[TYPING] Step 2: Highlighting element...');
    await highlightElement(page, selector, '#0088ff', 2000);

    // Step 3: Scroll element into view
    console.log('[TYPING] Step 3: Scrolling into view...');
    try {
      await page.locator(selector).scrollIntoViewIfNeeded({ timeout: 3000 });
    } catch (scrollError) {
      console.log('[TYPING] Scroll failed, continuing...');
    }

    // Step 4: Click to focus (with force option as fallback)
    console.log('[TYPING] Step 4: Clicking to focus...');
    try {
      await page.click(selector, { timeout: 5000 });
    } catch (clickError) {
      console.log('[TYPING] Normal click failed, trying force click...');
      await page.click(selector, { force: true, timeout: 5000 });
    }

    // Step 5: Small delay for focus to take effect
    await new Promise(resolve => setTimeout(resolve, 200));

    // Step 6: Select all and delete existing content using keyboard
    console.log('[TYPING] Step 5: Clearing field...');
    await page.keyboard.press('Control+a');
    await new Promise(resolve => setTimeout(resolve, 100));
    await page.keyboard.press('Backspace');
    await new Promise(resolve => setTimeout(resolve, 100));

    // Step 7: Type the text character by character
    console.log('[TYPING] Step 6: Typing text...');
    await page.keyboard.type(text, { delay: 30 });

    console.log('[TYPING] ✅ Success!');
    liveBrowser.lastUpdated = Date.now();
    return { success: true };

  } catch (primaryError) {
    console.error('[VIRTUAL KEYBOARD] Primary method failed:', primaryError);
    
    // Fallback Method 1: Try fill directly
    try {
      console.log('[VIRTUAL KEYBOARD] 🔄 Fallback 1: Using page.fill...');
      await page.fill(selector, text, { timeout: 8000, force: true });
      liveBrowser.lastUpdated = Date.now();
      return { success: true };
    } catch (fillError) {
      console.log('[VIRTUAL KEYBOARD] Fallback 1 failed');
    }

    // Fallback Method 2: Try locator.fill
    try {
      console.log('[VIRTUAL KEYBOARD] 🔄 Fallback 2: Using locator.fill...');
      await page.locator(selector).fill(text, { timeout: 8000 });
      liveBrowser.lastUpdated = Date.now();
      return { success: true };
    } catch (locatorError) {
      console.log('[VIRTUAL KEYBOARD] Fallback 2 failed');
    }

    // Fallback Method 3: Focus and type directly
    try {
      console.log('[VIRTUAL KEYBOARD] 🔄 Fallback 3: Focus then keyboard type...');
      await page.focus(selector);
      await page.keyboard.type(text, { delay: 50 });
      liveBrowser.lastUpdated = Date.now();
      return { success: true };
    } catch (focusError) {
      console.log('[VIRTUAL KEYBOARD] Fallback 3 failed');
    }

    // All methods failed
    console.error('[VIRTUAL KEYBOARD] ❌ All methods failed');
    return { success: false, error: `Failed to type: ${String(primaryError)}` };
  }
}

// Special function for Notion and other contenteditable editors
export async function typeInContentEditable(selector: string, text: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  console.log(`[TYPING-CE] ⌨️ Typing in contenteditable "${text}" into "${selector}"`);

  try {
    // Step 1: Click to focus the contenteditable
    console.log('[TYPING-CE] Step 1: Clicking to focus...');
    await page.click(selector, { timeout: 10000 });
    await new Promise(resolve => setTimeout(resolve, 300));
    
    // Step 2: Triple-click to select all (works in contenteditable)
    console.log('[TYPING-CE] Step 2: Selecting all content...');
    await page.click(selector, { clickCount: 3, timeout: 5000 });
    await new Promise(resolve => setTimeout(resolve, 100));
    
    // Step 3: Type the new text (replaces selected content)
    console.log('[TYPING-CE] Step 3: Typing text...');
    await page.keyboard.type(text, { delay: 30 });
    
    console.log('[TYPING-CE] ✅ Success!');
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
    
  } catch (primaryError) {
    console.log('[TYPING-CE] Primary method failed, trying fallback...');
    
    // Fallback: Just click and type without selecting
    try {
      await page.click(selector, { force: true, timeout: 5000 });
      await new Promise(resolve => setTimeout(resolve, 200));
      await page.keyboard.type(text, { delay: 30 });
      liveBrowser.lastUpdated = Date.now();
      return { success: true };
    } catch (fallbackError) {
      console.error('[TYPING-CE] All methods failed:', primaryError);
      return { success: false, error: String(primaryError) };
    }
  }
}

export async function typeSlowly(selector: string, text: string, delay: number = 50): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  console.log(`[VIRTUAL KEYBOARD SLOW] 🎹 Slowly typing "${text}" into "${selector}" (delay: ${delay}ms)`);

  try {
    // Wait for element
    try {
      await page.waitForSelector(selector, { state: 'visible', timeout: 10000 });
    } catch {
      await page.waitForSelector(selector, { state: 'attached', timeout: 5000 });
    }
    
    // Scroll into view
    try {
      await page.locator(selector).scrollIntoViewIfNeeded({ timeout: 3000 });
    } catch { /* ignore */ }
    
    // Click to focus
    try {
      await page.click(selector, { timeout: 5000 });
    } catch {
      await page.click(selector, { force: true, timeout: 5000 });
    }
    
    await new Promise(resolve => setTimeout(resolve, 200));
    
    // Clear existing content
    await page.keyboard.press('Control+a');
    await new Promise(resolve => setTimeout(resolve, 100));
    await page.keyboard.press('Backspace');
    await new Promise(resolve => setTimeout(resolve, 100));
    
    // Type slowly character by character
    await page.keyboard.type(text, { delay });
    
    console.log('[VIRTUAL KEYBOARD SLOW] ✅ Success!');
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('[VIRTUAL KEYBOARD SLOW] Error:', error);
    return { success: false, error: String(error) };
  }
}

export async function clearInput(selector: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.fill(selector, '', { timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Clear input error:', error);
    return { success: false, error: String(error) };
  }
}

export async function pressKey(key: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.keyboard.press(key);
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Press key error:', error);
    return { success: false, error: String(error) };
  }
}

export async function pressKeyCombo(keys: string[]): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    // Press all modifier keys first
    for (const key of keys.slice(0, -1)) {
      await page.keyboard.down(key);
    }
    // Press the final key
    await page.keyboard.press(keys[keys.length - 1]);
    // Release modifier keys
    for (const key of keys.slice(0, -1).reverse()) {
      await page.keyboard.up(key);
    }
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Press key combo error:', error);
    return { success: false, error: String(error) };
  }
}

export async function hover(selector: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.hover(selector, { timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Hover error:', error);
    return { success: false, error: String(error) };
  }
}

export async function focus(selector: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.focus(selector, { timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Focus error:', error);
    return { success: false, error: String(error) };
  }
}

export async function selectOption(selector: string, value: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.selectOption(selector, value, { timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Select option error:', error);
    return { success: false, error: String(error) };
  }
}

export async function checkBox(selector: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.check(selector, { timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Check error:', error);
    return { success: false, error: String(error) };
  }
}

export async function uncheckBox(selector: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.uncheck(selector, { timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Uncheck error:', error);
    return { success: false, error: String(error) };
  }
}

export async function goBack(): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.goBack({ timeout: 10000 });
    liveBrowser.currentUrl = page.url();
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Go back error:', error);
    return { success: false, error: String(error) };
  }
}

export async function goForward(): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.goForward({ timeout: 10000 });
    liveBrowser.currentUrl = page.url();
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Go forward error:', error);
    return { success: false, error: String(error) };
  }
}

export async function refresh(): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.reload({ timeout: 30000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Refresh error:', error);
    return { success: false, error: String(error) };
  }
}

export async function waitForSelector(selector: string, timeout: number = 10000): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.waitForSelector(selector, { timeout });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Wait for selector error:', error);
    return { success: false, error: String(error) };
  }
}

export async function waitForNavigation(timeout: number = 30000): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.waitForLoadState('domcontentloaded', { timeout });
    liveBrowser.currentUrl = page.url();
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Wait for navigation error:', error);
    return { success: false, error: String(error) };
  }
}

export async function getElementText(selector: string): Promise<{ text: string | null; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { text: null, error: 'Browser not started' };
  }

  try {
    const text = await page.textContent(selector, { timeout: 10000 });
    return { text };
  } catch (error) {
    console.error('Get text error:', error);
    return { text: null, error: String(error) };
  }
}

export async function getInputValue(selector: string): Promise<{ value: string | null; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { value: null, error: 'Browser not started' };
  }

  try {
    const value = await page.inputValue(selector, { timeout: 10000 });
    return { value };
  } catch (error) {
    console.error('Get input value error:', error);
    return { value: null, error: String(error) };
  }
}

export async function isElementVisible(selector: string): Promise<{ visible: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { visible: false, error: 'Browser not started' };
  }

  try {
    const visible = await page.isVisible(selector);
    return { visible };
  } catch (error) {
    console.error('Is visible error:', error);
    return { visible: false, error: String(error) };
  }
}

export async function getElementCount(selector: string): Promise<{ count: number; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { count: 0, error: 'Browser not started' };
  }

  try {
    const elements = await page.locator(selector).all();
    return { count: elements.length };
  } catch (error) {
    console.error('Get count error:', error);
    return { count: 0, error: String(error) };
  }
}

export async function dragAndDrop(sourceSelector: string, targetSelector: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.dragAndDrop(sourceSelector, targetSelector, { timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Drag and drop error:', error);
    return { success: false, error: String(error) };
  }
}

export async function uploadFile(selector: string, filePath: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.setInputFiles(selector, filePath, { timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Upload file error:', error);
    return { success: false, error: String(error) };
  }
}

export async function evaluateScript(script: string): Promise<{ result: any; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { result: null, error: 'Browser not started' };
  }

  try {
    const result = await page.evaluate(script);
    liveBrowser.lastUpdated = Date.now();
    return { result };
  } catch (error) {
    console.error('Evaluate script error:', error);
    return { result: null, error: String(error) };
  }
}

// ==================== INTERACTABLE ELEMENTS MAP ====================
// Store last element list for virtual selector resolution
let lastElementList: Array<{ tag: string; text: string; ariaLabel?: string; role?: string; selector: string }> = [];

export interface InteractableElement {
  tag: string;
  text: string;
  ariaLabel?: string;
  role?: string;
  selector: string;
  index: number;
}

export async function getInteractableElements(): Promise<{ elements: InteractableElement[]; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { elements: [], error: 'Browser not started' };
  }

  try {
    console.log('[ELEMENTS] 🔍 Scanning for interactable elements...');
    
    const elements = await page.evaluate(() => {
      const clickable = Array.from(document.querySelectorAll(`
        button, [role="button"], a, [tabindex], [contenteditable="true"],
        input, textarea, select, [onclick], [data-testid],
        [aria-label], [role="link"], [role="menuitem"], [role="option"],
        [role="tab"], [role="checkbox"], [role="radio"], [role="switch"],
        .notion-sidebar-link, .notion-page-block, .notion-text-block
      `));
      
      // Filter out hidden elements and duplicates
      const visible = clickable.filter(el => {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && 
               style.display !== 'none' && 
               style.visibility !== 'hidden' &&
               style.opacity !== '0';
      });
      
      return visible.slice(0, 100).map((el, idx) => {
        const htmlEl = el as HTMLElement;
        const text = (htmlEl.textContent || '').trim().slice(0, 60).replace(/\s+/g, ' ');
        const ariaLabel = el.getAttribute('aria-label') || undefined;
        const role = el.getAttribute('role') || undefined;
        const tag = el.tagName.toLowerCase();
        const placeholder = el.getAttribute('placeholder') || undefined;
        const id = el.id || undefined;
        const testId = el.getAttribute('data-testid') || undefined;
        
        // Build the best usable selector
        let selector = '';
        if (ariaLabel) {
          selector = `[aria-label="${ariaLabel}"]`;
        } else if (testId) {
          selector = `[data-testid="${testId}"]`;
        } else if (id) {
          selector = `#${id}`;
        } else if (placeholder) {
          selector = `[placeholder="${placeholder}"]`;
        } else if (text && text.length > 0 && text.length < 40) {
          // Only use text selector if text is short and meaningful
          selector = `text="${text}"`;
        } else {
          // Use nth-of-type as fallback
          selector = `__AUTO__[${idx}]`;
        }
        
        return {
          tag,
          text: text || (placeholder ? `[${placeholder}]` : ''),
          ariaLabel,
          role,
          selector,
          index: idx,
        };
      });
    });
    
    // Store for virtual selector resolution
    lastElementList = elements;
    
    console.log(`[ELEMENTS] ✅ Found ${elements.length} interactable elements`);
    liveBrowser.lastUpdated = Date.now();
    return { elements };
  } catch (error) {
    console.error('[ELEMENTS] Error:', error);
    return { elements: [], error: String(error) };
  }
}

// Click element by auto-index (virtual selector)
export async function clickByIndex(index: number): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }
  
  console.log(`[CLICK-INDEX] 👆 Clicking element at index ${index}`);
  
  try {
    const result = await page.evaluate((idx) => {
      const clickable = Array.from(document.querySelectorAll(`
        button, [role="button"], a, [tabindex], [contenteditable="true"],
        input, textarea, select, [onclick], [data-testid],
        [aria-label], [role="link"], [role="menuitem"], [role="option"],
        [role="tab"], [role="checkbox"], [role="radio"], [role="switch"],
        .notion-sidebar-link, .notion-page-block, .notion-text-block
      `));
      
      const visible = clickable.filter(el => {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && 
               style.display !== 'none' && 
               style.visibility !== 'hidden';
      });
      
      const target = visible[idx];
      if (!target) {
        return { success: false, error: `Element at index ${idx} not found (${visible.length} available)` };
      }
      
      // Scroll into view
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      
      // Click it
      (target as HTMLElement).click();
      return { success: true };
    }, index);
    
    liveBrowser.lastUpdated = Date.now();
    return result;
  } catch (error) {
    console.error('[CLICK-INDEX] Error:', error);
    return { success: false, error: String(error) };
  }
}

// ==================== NOTION-SPECIFIC ACTIONS ====================

export async function notionCreatePage(): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }
  
  console.log('[NOTION] 📄 Creating new page...');
  
  try {
    const result = await page.evaluate(() => {
      // Strategy 1: Find button by text content
      const buttons = Array.from(document.querySelectorAll('button, [role="button"], div[role="button"]'));
      
      // Look for "New page", "Add a page", "New", etc.
      const patterns = [
        /^new page$/i,
        /^add a page$/i,
        /^new$/i,
        /new page/i,
        /add.*page/i,
      ];
      
      for (const pattern of patterns) {
        const target = buttons.find(b => {
          const text = (b.textContent || '').trim();
          return pattern.test(text) && text.length < 50; // Avoid matching long concatenated text
        });
        
        if (target) {
          console.log('Found button:', target.textContent?.trim());
          (target as HTMLElement).click();
          return { success: true, method: 'text-match', text: target.textContent?.trim() };
        }
      }
      
      // Strategy 2: Find by aria-label
      const ariaTargets = [
        '[aria-label*="New page"]',
        '[aria-label*="Add a page"]',
        '[aria-label*="new page"]',
        '[aria-label*="Create"]',
      ];
      
      for (const selector of ariaTargets) {
        const target = document.querySelector(selector);
        if (target) {
          (target as HTMLElement).click();
          return { success: true, method: 'aria-label', selector };
        }
      }
      
      // Strategy 3: Look in Notion sidebar specifically
      const sidebarButtons = Array.from(document.querySelectorAll('.notion-sidebar button, .notion-sidebar [role="button"]'));
      for (const btn of sidebarButtons) {
        const text = (btn.textContent || '').trim().toLowerCase();
        if (text.includes('new') || text.includes('add') || text === '+') {
          (btn as HTMLElement).click();
          return { success: true, method: 'sidebar', text };
        }
      }
      
      // Strategy 4: Find the + icon button
      const plusButtons = Array.from(document.querySelectorAll('button, [role="button"]'))
        .filter(b => {
          const text = (b.textContent || '').trim();
          return text === '+' || text === '＋';
        });
      
      if (plusButtons.length > 0) {
        (plusButtons[0] as HTMLElement).click();
        return { success: true, method: 'plus-button' };
      }
      
      return { success: false, error: 'Could not find New page button in Notion' };
    });
    
    if (result.success) {
      console.log(`[NOTION] ✅ Created page via ${result.method}`);
      // Wait for page to load
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    
    liveBrowser.lastUpdated = Date.now();
    return result;
  } catch (error) {
    console.error('[NOTION] Error creating page:', error);
    return { success: false, error: String(error) };
  }
}

export async function notionSetTitle(title: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }
  
  console.log(`[NOTION] ✏️ Setting title: "${title}"`);
  
  try {
    const result = await page.evaluate((titleText) => {
      // Strategy 1: Find the title placeholder
      const titleSelectors = [
        '[placeholder="Untitled"]',
        '[placeholder="New page"]',
        'h1[contenteditable="true"]',
        '.notion-page-block h1',
        '[data-content-editable-leaf="true"]',
        '.notion-title-block',
      ];
      
      for (const selector of titleSelectors) {
        const target = document.querySelector(selector);
        if (target) {
          const el = target as HTMLElement;
          
          // Focus the element
          el.focus();
          
          // Select all existing content
          const range = document.createRange();
          const sel = window.getSelection();
          range.selectNodeContents(el);
          sel?.removeAllRanges();
          sel?.addRange(range);
          
          // Replace with new text
          document.execCommand('insertText', false, titleText);
          
          return { success: true, method: selector };
        }
      }
      
      // Strategy 2: Find any contenteditable at the top of the page
      const contentEditables = Array.from(document.querySelectorAll('[contenteditable="true"]'));
      const topMost = contentEditables.sort((a, b) => {
        const rectA = a.getBoundingClientRect();
        const rectB = b.getBoundingClientRect();
        return rectA.top - rectB.top;
      })[0];
      
      if (topMost) {
        const el = topMost as HTMLElement;
        el.focus();
        const range = document.createRange();
        const sel = window.getSelection();
        range.selectNodeContents(el);
        sel?.removeAllRanges();
        sel?.addRange(range);
        document.execCommand('insertText', false, titleText);
        return { success: true, method: 'top-contenteditable' };
      }
      
      return { success: false, error: 'Could not find title element' };
    }, title);
    
    if (result.success) {
      console.log(`[NOTION] ✅ Title set via ${result.method}`);
    }
    
    liveBrowser.lastUpdated = Date.now();
    return result;
  } catch (error) {
    console.error('[NOTION] Error setting title:', error);
    return { success: false, error: String(error) };
  }
}

export async function notionWriteBody(content: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }
  
  console.log(`[NOTION] 📝 Writing body: "${content.slice(0, 50)}..."`);
  
  try {
    const result = await page.evaluate((bodyText) => {
      // Strategy 1: Find the body placeholder
      const bodySelectors = [
        '[placeholder*="Press"]',
        '[placeholder*="Type"]',
        '[placeholder*="empty"]',
        '.notion-page-content [contenteditable="true"]',
        '[data-content-editable-leaf="true"]:not(h1):not([placeholder="Untitled"])',
      ];
      
      for (const selector of bodySelectors) {
        const target = document.querySelector(selector);
        if (target) {
          const el = target as HTMLElement;
          el.focus();
          document.execCommand('insertText', false, bodyText);
          return { success: true, method: selector };
        }
      }
      
      // Strategy 2: Press Enter after title and type
      const contentEditables = Array.from(document.querySelectorAll('[contenteditable="true"]'));
      // Find the second contenteditable (first is usually title)
      if (contentEditables.length > 1) {
        const bodyEl = contentEditables[1] as HTMLElement;
        bodyEl.focus();
        document.execCommand('insertText', false, bodyText);
        return { success: true, method: 'second-contenteditable' };
      }
      
      return { success: false, error: 'Could not find body element' };
    }, content);
    
    if (result.success) {
      console.log(`[NOTION] ✅ Body written via ${result.method}`);
    }
    
    liveBrowser.lastUpdated = Date.now();
    return result;
  } catch (error) {
    console.error('[NOTION] Error writing body:', error);
    return { success: false, error: String(error) };
  }
}

export async function captureScreenshot(): Promise<{ screenshot: string | null; error?: string; isPopup?: boolean }> {
  const page = getActivePage();
  if (!page) {
    return { screenshot: null, error: 'Browser not started' };
  }

  try {
    const buffer = await page.screenshot({ 
      type: 'jpeg', 
      quality: 80,
      fullPage: false,
    });
    const base64 = buffer.toString('base64');
    liveBrowser.lastScreenshot = `data:image/jpeg;base64,${base64}`;
    liveBrowser.lastUpdated = Date.now();
    liveBrowser.currentUrl = page.url();
    return { 
      screenshot: liveBrowser.lastScreenshot,
      isPopup: liveBrowser.activePageIndex > 0
    };
  } catch (error) {
    console.error('Screenshot error:', error);
    return { screenshot: null, error: String(error) };
  }
}

export async function captureFullPageScreenshot(): Promise<{ screenshot: string | null; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { screenshot: null, error: 'Browser not started' };
  }

  try {
    const buffer = await page.screenshot({ 
      type: 'jpeg', 
      quality: 80,
      fullPage: true,
    });
    const base64 = buffer.toString('base64');
    return { screenshot: `data:image/jpeg;base64,${base64}` };
  } catch (error) {
    console.error('Full page screenshot error:', error);
    return { screenshot: null, error: String(error) };
  }
}

export async function getPageSnapshot(): Promise<{ snapshot: string | null; title: string; url: string; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { snapshot: null, title: '', url: '', error: 'Browser not started' };
  }

  try {
    const title = await page.title();
    const url = page.url();
    
    // Get accessibility snapshot
    const snapshot = await page.accessibility.snapshot();
    
    return { 
      snapshot: JSON.stringify(snapshot, null, 2), 
      title, 
      url 
    };
  } catch (error) {
    console.error('Snapshot error:', error);
    return { snapshot: null, title: '', url: '', error: String(error) };
  }
}

export async function scrollPage(direction: 'up' | 'down', amount: number = 300): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    const scrollAmount = direction === 'down' ? amount : -amount;
    await page.evaluate((pixels) => {
      window.scrollBy(0, pixels);
    }, scrollAmount);
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Scroll error:', error);
    return { success: false, error: String(error) };
  }
}

export async function scrollToElement(selector: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.locator(selector).scrollIntoViewIfNeeded({ timeout: 10000 });
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('Scroll to element error:', error);
    return { success: false, error: String(error) };
  }
}

export function getLiveBrowserState(): LiveBrowserState & { popupCount: number; isPopup: boolean } {
  return { 
    ...liveBrowser,
    popupCount: liveBrowser.popups.length,
    isPopup: liveBrowser.activePageIndex > 0,
  };
}

export function getPage(): Page | null {
  return getActivePage();
}

// ==================== VIRTUAL ON-SCREEN KEYBOARD ====================

const VIRTUAL_KEYBOARD_HTML = `
<div id="virtual-keyboard-container" style="
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  background: linear-gradient(180deg, #2d2d2d 0%, #1a1a1a 100%);
  padding: 10px;
  z-index: 999999;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  box-shadow: 0 -4px 20px rgba(0,0,0,0.5);
  border-top: 1px solid #444;
">
  <div id="vk-input-display" style="
    background: #1a1a1a;
    color: #00ff00;
    padding: 10px 15px;
    border-radius: 8px;
    margin-bottom: 10px;
    font-family: 'Courier New', monospace;
    font-size: 16px;
    min-height: 24px;
    border: 2px solid #333;
  ">
    <span id="vk-current-text"></span><span id="vk-cursor" style="animation: blink 1s infinite;">|</span>
  </div>
  <style>
    @keyframes blink { 0%, 50% { opacity: 1; } 51%, 100% { opacity: 0; } }
    .vk-key {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 40px;
      height: 45px;
      margin: 3px;
      background: linear-gradient(180deg, #4a4a4a 0%, #3a3a3a 100%);
      border: 1px solid #555;
      border-radius: 6px;
      color: white;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.1s;
      box-shadow: 0 2px 4px rgba(0,0,0,0.3);
    }
    .vk-key:hover { background: linear-gradient(180deg, #5a5a5a 0%, #4a4a4a 100%); }
    .vk-key:active { 
      background: linear-gradient(180deg, #00aaff 0%, #0088cc 100%);
      transform: translateY(1px);
    }
    .vk-key.special { background: linear-gradient(180deg, #3a3a5a 0%, #2a2a4a 100%); min-width: 60px; }
    .vk-key.space { min-width: 250px; }
    .vk-key.wide { min-width: 80px; }
    .vk-key.enter { background: linear-gradient(180deg, #2a5a2a 0%, #1a4a1a 100%); min-width: 90px; }
    .vk-row { display: flex; justify-content: center; margin: 2px 0; }
  </style>
  <div class="vk-row">
    <button class="vk-key" data-key="\`">\`</button>
    <button class="vk-key" data-key="1">1</button>
    <button class="vk-key" data-key="2">2</button>
    <button class="vk-key" data-key="3">3</button>
    <button class="vk-key" data-key="4">4</button>
    <button class="vk-key" data-key="5">5</button>
    <button class="vk-key" data-key="6">6</button>
    <button class="vk-key" data-key="7">7</button>
    <button class="vk-key" data-key="8">8</button>
    <button class="vk-key" data-key="9">9</button>
    <button class="vk-key" data-key="0">0</button>
    <button class="vk-key" data-key="-">-</button>
    <button class="vk-key" data-key="=">=</button>
    <button class="vk-key special wide" data-key="Backspace">⌫ Back</button>
  </div>
  <div class="vk-row">
    <button class="vk-key special" data-key="Tab">Tab</button>
    <button class="vk-key" data-key="q">Q</button>
    <button class="vk-key" data-key="w">W</button>
    <button class="vk-key" data-key="e">E</button>
    <button class="vk-key" data-key="r">R</button>
    <button class="vk-key" data-key="t">T</button>
    <button class="vk-key" data-key="y">Y</button>
    <button class="vk-key" data-key="u">U</button>
    <button class="vk-key" data-key="i">I</button>
    <button class="vk-key" data-key="o">O</button>
    <button class="vk-key" data-key="p">P</button>
    <button class="vk-key" data-key="[">[</button>
    <button class="vk-key" data-key="]">]</button>
    <button class="vk-key" data-key="\\">\\</button>
  </div>
  <div class="vk-row">
    <button class="vk-key special wide" data-key="CapsLock">Caps</button>
    <button class="vk-key" data-key="a">A</button>
    <button class="vk-key" data-key="s">S</button>
    <button class="vk-key" data-key="d">D</button>
    <button class="vk-key" data-key="f">F</button>
    <button class="vk-key" data-key="g">G</button>
    <button class="vk-key" data-key="h">H</button>
    <button class="vk-key" data-key="j">J</button>
    <button class="vk-key" data-key="k">K</button>
    <button class="vk-key" data-key="l">L</button>
    <button class="vk-key" data-key=";">;</button>
    <button class="vk-key" data-key="'">'</button>
    <button class="vk-key special enter" data-key="Enter">Enter ↵</button>
  </div>
  <div class="vk-row">
    <button class="vk-key special wide" data-key="Shift" id="vk-shift">⇧ Shift</button>
    <button class="vk-key" data-key="z">Z</button>
    <button class="vk-key" data-key="x">X</button>
    <button class="vk-key" data-key="c">C</button>
    <button class="vk-key" data-key="v">V</button>
    <button class="vk-key" data-key="b">B</button>
    <button class="vk-key" data-key="n">N</button>
    <button class="vk-key" data-key="m">M</button>
    <button class="vk-key" data-key=",">,</button>
    <button class="vk-key" data-key=".">.</button>
    <button class="vk-key" data-key="/">/</button>
    <button class="vk-key special wide" data-key="Shift">⇧ Shift</button>
  </div>
  <div class="vk-row">
    <button class="vk-key special" data-key="Control">Ctrl</button>
    <button class="vk-key special" data-key="Alt">Alt</button>
    <button class="vk-key space" data-key=" ">Space</button>
    <button class="vk-key special" data-key="Alt">Alt</button>
    <button class="vk-key special" data-key="@">@</button>
    <button class="vk-key special" data-key=".com">.com</button>
  </div>
  <div class="vk-row" style="margin-top: 5px;">
    <button class="vk-key special" id="vk-submit" style="background: linear-gradient(180deg, #0066cc 0%, #004499 100%); min-width: 120px;">✓ Submit Text</button>
    <button class="vk-key special" id="vk-clear" style="background: linear-gradient(180deg, #cc3300 0%, #992200 100%); min-width: 100px;">✕ Clear</button>
    <button class="vk-key special" id="vk-close" style="background: linear-gradient(180deg, #666 0%, #444 100%); min-width: 100px;">Close ⌨</button>
  </div>
</div>
`;

const VIRTUAL_KEYBOARD_SCRIPT = `
(function() {
  window.__vkText = '';
  window.__vkShift = false;
  window.__vkTargetSelector = null;
  
  function updateDisplay() {
    const display = document.getElementById('vk-current-text');
    if (display) display.textContent = window.__vkText;
  }
  
  document.querySelectorAll('.vk-key').forEach(key => {
    key.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      const keyValue = this.getAttribute('data-key');
      
      if (keyValue === 'Backspace') {
        window.__vkText = window.__vkText.slice(0, -1);
      } else if (keyValue === 'Shift') {
        window.__vkShift = !window.__vkShift;
        document.getElementById('vk-shift').style.background = window.__vkShift 
          ? 'linear-gradient(180deg, #00aaff 0%, #0088cc 100%)' 
          : '';
      } else if (keyValue === 'Tab') {
        window.__vkText += '\\t';
      } else if (keyValue === 'Enter') {
        // Submit on Enter
        if (window.__vkTargetSelector) {
          const target = document.querySelector(window.__vkTargetSelector);
          if (target) {
            target.value = window.__vkText;
            target.dispatchEvent(new Event('input', { bubbles: true }));
            target.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      } else if (keyValue === 'CapsLock' || keyValue === 'Control' || keyValue === 'Alt') {
        // Ignore modifier keys for now
      } else if (keyValue === '.com') {
        window.__vkText += '.com';
      } else {
        let char = keyValue;
        if (window.__vkShift && char.length === 1) {
          char = char.toUpperCase();
          window.__vkShift = false;
          document.getElementById('vk-shift').style.background = '';
        }
        window.__vkText += char;
      }
      updateDisplay();
    });
  });
  
  // Submit button
  document.getElementById('vk-submit').addEventListener('click', function(e) {
    e.preventDefault();
    e.stopPropagation();
    if (window.__vkTargetSelector) {
      const target = document.querySelector(window.__vkTargetSelector);
      if (target) {
        target.value = window.__vkText;
        target.dispatchEvent(new Event('input', { bubbles: true }));
        target.dispatchEvent(new Event('change', { bubbles: true }));
        target.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
      }
    }
  });
  
  // Clear button
  document.getElementById('vk-clear').addEventListener('click', function(e) {
    e.preventDefault();
    e.stopPropagation();
    window.__vkText = '';
    updateDisplay();
  });
  
  // Close button
  document.getElementById('vk-close').addEventListener('click', function(e) {
    e.preventDefault();
    e.stopPropagation();
    const container = document.getElementById('virtual-keyboard-container');
    if (container) container.remove();
  });
})();
`;

export async function showVirtualKeyboard(targetSelector?: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    console.log('[VIRTUAL KEYBOARD] 🎹 Showing on-screen keyboard...');
    
    // Remove existing keyboard if any
    await page.evaluate(() => {
      const existing = document.getElementById('virtual-keyboard-container');
      if (existing) existing.remove();
    });
    
    // Inject the keyboard HTML
    await page.evaluate((html) => {
      const container = document.createElement('div');
      container.innerHTML = html;
      document.body.appendChild(container.firstElementChild!);
    }, VIRTUAL_KEYBOARD_HTML);
    
    // Inject the keyboard script
    await page.evaluate((script) => {
      const scriptEl = document.createElement('script');
      scriptEl.textContent = script;
      document.body.appendChild(scriptEl);
    }, VIRTUAL_KEYBOARD_SCRIPT);
    
    // Set the target selector if provided
    if (targetSelector) {
      await page.evaluate((selector) => {
        (window as any).__vkTargetSelector = selector;
      }, targetSelector);
    }
    
    console.log('[VIRTUAL KEYBOARD] ✅ On-screen keyboard displayed!');
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('[VIRTUAL KEYBOARD] Error:', error);
    return { success: false, error: String(error) };
  }
}

export async function hideVirtualKeyboard(): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    await page.evaluate(() => {
      const container = document.getElementById('virtual-keyboard-container');
      if (container) container.remove();
    });
    
    console.log('[VIRTUAL KEYBOARD] 🎹 On-screen keyboard hidden');
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('[VIRTUAL KEYBOARD] Error hiding:', error);
    return { success: false, error: String(error) };
  }
}

export async function clickVirtualKey(key: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    console.log(`[VIRTUAL KEYBOARD] 🎹 Clicking key: "${key}"`);
    
    // Click the key button
    await page.click(`#virtual-keyboard-container .vk-key[data-key="${key}"]`, { timeout: 3000 });
    
    await new Promise(resolve => setTimeout(resolve, 50));
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('[VIRTUAL KEYBOARD] Click key error:', error);
    return { success: false, error: String(error) };
  }
}

export async function typeWithVirtualKeyboard(text: string, targetSelector?: string): Promise<{ success: boolean; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { success: false, error: 'Browser not started' };
  }

  try {
    console.log(`[VIRTUAL KEYBOARD] 🎹 Typing "${text}" with on-screen keyboard`);
    
    // Show keyboard if not already visible
    const keyboardVisible = await page.evaluate(() => {
      return !!document.getElementById('virtual-keyboard-container');
    });
    
    if (!keyboardVisible) {
      await showVirtualKeyboard(targetSelector);
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    
    // Set target selector
    if (targetSelector) {
      await page.evaluate((selector) => {
        (window as any).__vkTargetSelector = selector;
      }, targetSelector);
    }
    
    // Clear existing text first
    await page.click('#vk-clear');
    await new Promise(resolve => setTimeout(resolve, 100));
    
    // Type each character by clicking keys
    for (const char of text) {
      let keyToClick = char;
      
      // Handle special characters
      if (char === ' ') {
        keyToClick = ' ';
      } else if (char === '@') {
        keyToClick = '@';
      }
      
      // Check if we need shift for uppercase
      const needsShift = char >= 'A' && char <= 'Z';
      if (needsShift) {
        await page.click('#virtual-keyboard-container .vk-key[data-key="Shift"]');
        await new Promise(resolve => setTimeout(resolve, 50));
        keyToClick = char.toLowerCase();
      }
      
      // Click the key
      try {
        await page.click(`#virtual-keyboard-container .vk-key[data-key="${keyToClick}"]`);
      } catch (keyError) {
        // If key not found, try typing directly
        console.log(`[VIRTUAL KEYBOARD] Key "${keyToClick}" not found, typing directly`);
        await page.evaluate((c) => {
          (window as any).__vkText += c;
          const display = document.getElementById('vk-current-text');
          if (display) display.textContent = (window as any).__vkText;
        }, char);
      }
      
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    
    // Click submit to apply the text
    await page.click('#vk-submit');
    await new Promise(resolve => setTimeout(resolve, 200));
    
    console.log('[VIRTUAL KEYBOARD] ✅ Text typed successfully!');
    liveBrowser.lastUpdated = Date.now();
    return { success: true };
  } catch (error) {
    console.error('[VIRTUAL KEYBOARD] Error:', error);
    return { success: false, error: String(error) };
  }
}

export async function getVirtualKeyboardText(): Promise<{ text: string; error?: string }> {
  const page = getActivePage();
  if (!page) {
    return { text: '', error: 'Browser not started' };
  }

  try {
    const text = await page.evaluate(() => {
      return (window as any).__vkText || '';
    });
    return { text };
  } catch (error) {
    return { text: '', error: String(error) };
  }
}
