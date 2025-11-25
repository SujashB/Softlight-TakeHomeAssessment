import { NextRequest, NextResponse } from 'next/server';
import { 
  startLiveBrowser, 
  stopLiveBrowser, 
  navigateTo, 
  clickElement,
  clickByIndex,
  doubleClick,
  rightClick,
  typeText,
  typeSlowly,
  typeInContentEditable,
  clearInput,
  getInteractableElements,
  notionCreatePage,
  notionSetTitle,
  notionWriteBody,
  pressKey,
  pressKeyCombo,
  hover,
  focus,
  selectOption,
  checkBox,
  uncheckBox,
  goBack,
  goForward,
  refresh,
  waitForSelector,
  waitForNavigation,
  getElementText,
  getInputValue,
  isElementVisible,
  getElementCount,
  dragAndDrop,
  evaluateScript,
  captureScreenshot,
  captureFullPageScreenshot,
  getPageSnapshot,
  getLiveBrowserState,
  scrollPage,
  scrollToElement,
  // Virtual On-Screen Keyboard
  showVirtualKeyboard,
  hideVirtualKeyboard,
  clickVirtualKey,
  typeWithVirtualKeyboard,
  getVirtualKeyboardText,
  // Popup Management
  getPopupCount,
  getActivePageInfo,
  switchToMainPage,
  switchToPopup,
  switchToLatestPopup,
  closeCurrentPopup,
  waitForPopup,
} from '@/lib/live-browser';

// GET: Get current browser state and screenshot
export async function GET(request: NextRequest) {
  const state = getLiveBrowserState();
  
  if (!state.isRunning) {
    return NextResponse.json({ 
      isRunning: false, 
      screenshot: null,
      currentUrl: '',
    });
  }

  // Capture fresh screenshot
  const { screenshot, error } = await captureScreenshot();
  
  return NextResponse.json({
    isRunning: state.isRunning,
    currentUrl: state.currentUrl,
    screenshot,
    lastUpdated: state.lastUpdated,
    error,
  });
}

// POST: Control the browser
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, params } = body;

    switch (action) {
      // ============ BROWSER CONTROL ============
      case 'start': {
        // headless: false (default) = visible browser window you can watch
        // headless: true = invisible browser (faster, but can't see it)
        const headless = params?.headless ?? false;
        const result = await startLiveBrowser({ headless });
        return NextResponse.json({ ...result, headless });
      }
      
      case 'stop': {
        await stopLiveBrowser();
        return NextResponse.json({ success: true });
      }

      // ============ NAVIGATION ============
      case 'navigate': {
        if (!params?.url) {
          return NextResponse.json({ success: false, error: 'URL required' }, { status: 400 });
        }
        const result = await navigateTo(params.url);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'goBack': {
        const result = await goBack();
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'goForward': {
        const result = await goForward();
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'refresh': {
        const result = await refresh();
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }

      // ============ CLICKING ============
      case 'click': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        // Check for virtual selector
        if (params.selector.startsWith('__AUTO__[')) {
          const indexMatch = params.selector.match(/\[(\d+)\]/);
          if (indexMatch) {
            const index = parseInt(indexMatch[1], 10);
            const result = await clickByIndex(index);
            const { screenshot } = await captureScreenshot();
            return NextResponse.json({ ...result, screenshot });
          }
        }
        const result = await clickElement(params.selector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'clickByIndex': {
        if (params?.index === undefined) {
          return NextResponse.json({ success: false, error: 'Index required' }, { status: 400 });
        }
        const result = await clickByIndex(params.index);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'getInteractableElements': {
        const result = await getInteractableElements();
        return NextResponse.json(result);
      }
      
      // Notion-specific actions
      case 'notionCreatePage': {
        console.log('[API] notionCreatePage');
        const result = await notionCreatePage();
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'notionSetTitle': {
        if (!params?.title) {
          return NextResponse.json({ success: false, error: 'Title required' }, { status: 400 });
        }
        console.log(`[API] notionSetTitle: "${params.title}"`);
        const result = await notionSetTitle(params.title);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'notionWriteBody': {
        if (!params?.content) {
          return NextResponse.json({ success: false, error: 'Content required' }, { status: 400 });
        }
        console.log(`[API] notionWriteBody: "${params.content.slice(0, 50)}..."`);
        const result = await notionWriteBody(params.content);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'doubleClick': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await doubleClick(params.selector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'rightClick': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await rightClick(params.selector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }

      // ============ TYPING ============
      case 'type': {
        if (!params?.selector || params?.text === undefined) {
          return NextResponse.json({ success: false, error: 'Selector and text required' }, { status: 400 });
        }
        const result = await typeText(params.selector, params.text);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'typeSlowly': {
        if (!params?.selector || params?.text === undefined) {
          return NextResponse.json({ success: false, error: 'Selector and text required' }, { status: 400 });
        }
        const result = await typeSlowly(params.selector, params.text, params.delay || 50);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'typeContentEditable': {
        if (!params?.selector || params?.text === undefined) {
          return NextResponse.json({ success: false, error: 'Selector and text required' }, { status: 400 });
        }
        console.log(`[API] typeContentEditable: "${params.text}" into "${params.selector}"`);
        const result = await typeInContentEditable(params.selector, params.text);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'clearInput': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await clearInput(params.selector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }

      // ============ KEYBOARD ============
      case 'pressKey': {
        if (!params?.key) {
          return NextResponse.json({ success: false, error: 'Key required' }, { status: 400 });
        }
        const result = await pressKey(params.key);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'pressKeyCombo': {
        if (!params?.keys || !Array.isArray(params.keys)) {
          return NextResponse.json({ success: false, error: 'Keys array required' }, { status: 400 });
        }
        const result = await pressKeyCombo(params.keys);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }

      // ============ MOUSE ============
      case 'hover': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await hover(params.selector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'focus': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await focus(params.selector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'dragAndDrop': {
        if (!params?.sourceSelector || !params?.targetSelector) {
          return NextResponse.json({ success: false, error: 'Source and target selectors required' }, { status: 400 });
        }
        const result = await dragAndDrop(params.sourceSelector, params.targetSelector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }

      // ============ FORM CONTROLS ============
      case 'selectOption': {
        if (!params?.selector || !params?.value) {
          return NextResponse.json({ success: false, error: 'Selector and value required' }, { status: 400 });
        }
        const result = await selectOption(params.selector, params.value);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'check': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await checkBox(params.selector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'uncheck': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await uncheckBox(params.selector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }

      // ============ SCROLLING ============
      case 'scroll': {
        const direction = params?.direction || 'down';
        const amount = params?.amount || 300;
        const result = await scrollPage(direction, amount);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'scrollToElement': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await scrollToElement(params.selector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }

      // ============ WAITING ============
      case 'waitForSelector': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await waitForSelector(params.selector, params.timeout || 10000);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'waitForNavigation': {
        const result = await waitForNavigation(params?.timeout || 30000);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'wait': {
        const ms = params?.milliseconds || 1000;
        await new Promise(resolve => setTimeout(resolve, ms));
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ success: true, screenshot });
      }

      // ============ GETTING INFORMATION ============
      case 'getText': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await getElementText(params.selector);
        return NextResponse.json({ success: true, ...result });
      }
      
      case 'getInputValue': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await getInputValue(params.selector);
        return NextResponse.json({ success: true, ...result });
      }
      
      case 'isVisible': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await isElementVisible(params.selector);
        return NextResponse.json({ success: true, ...result });
      }
      
      case 'getElementCount': {
        if (!params?.selector) {
          return NextResponse.json({ success: false, error: 'Selector required' }, { status: 400 });
        }
        const result = await getElementCount(params.selector);
        return NextResponse.json({ success: true, ...result });
      }

      // ============ SCREENSHOTS ============
      case 'screenshot': {
        const result = await captureScreenshot();
        return NextResponse.json(result);
      }
      
      case 'fullPageScreenshot': {
        const result = await captureFullPageScreenshot();
        return NextResponse.json(result);
      }
      
      case 'snapshot': {
        const result = await getPageSnapshot();
        return NextResponse.json(result);
      }

      // ============ ADVANCED ============
      case 'evaluate': {
        if (!params?.script) {
          return NextResponse.json({ success: false, error: 'Script required' }, { status: 400 });
        }
        const result = await evaluateScript(params.script);
        return NextResponse.json({ success: true, ...result });
      }

      // ============ VIRTUAL ON-SCREEN KEYBOARD ============
      case 'showKeyboard': {
        const result = await showVirtualKeyboard(params?.targetSelector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'hideKeyboard': {
        const result = await hideVirtualKeyboard();
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'clickKey': {
        if (!params?.key) {
          return NextResponse.json({ success: false, error: 'Key required' }, { status: 400 });
        }
        const result = await clickVirtualKey(params.key);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'typeWithKeyboard': {
        if (!params?.text) {
          return NextResponse.json({ success: false, error: 'Text required' }, { status: 400 });
        }
        const result = await typeWithVirtualKeyboard(params.text, params.targetSelector);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'getKeyboardText': {
        const result = await getVirtualKeyboardText();
        return NextResponse.json({ success: true, ...result });
      }

      // ============ POPUP MANAGEMENT ============
      case 'getPopupInfo': {
        const popupCount = getPopupCount();
        const activeInfo = getActivePageInfo();
        return NextResponse.json({ 
          success: true, 
          popupCount,
          ...activeInfo 
        });
      }
      
      case 'switchToMainPage': {
        const result = await switchToMainPage();
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'switchToPopup': {
        const index = params?.index ?? 0;
        const result = await switchToPopup(index);
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'switchToLatestPopup': {
        const result = await switchToLatestPopup();
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'closePopup': {
        const result = await closeCurrentPopup();
        const { screenshot } = await captureScreenshot();
        return NextResponse.json({ ...result, screenshot });
      }
      
      case 'waitForPopup': {
        const timeout = params?.timeout || 10000;
        const result = await waitForPopup(timeout);
        if (result.success) {
          // Auto-switch to the popup and get screenshot
          await switchToLatestPopup();
          const { screenshot } = await captureScreenshot();
          return NextResponse.json({ ...result, screenshot });
        }
        return NextResponse.json(result);
      }
      
      default:
        return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (error) {
    console.error('Live browser error:', error);
    return NextResponse.json(
      { success: false, error: String(error) },
      { status: 500 }
    );
  }
}
