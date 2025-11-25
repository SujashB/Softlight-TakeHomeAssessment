import { ChatGroq } from "@langchain/groq";

// Debug logging helper
const DEBUG = true;
function log(category: string, message: string, data?: any) {
  if (DEBUG) {
    const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
    console.log(`[${timestamp}] 🤖 [${category}] ${message}`);
    if (data) {
      console.log(JSON.stringify(data, null, 2));
    }
  }
}

// Types
export interface VisionAgentStep {
  action: string;
  params?: Record<string, any>;
  result?: any;
  error?: string;
  reasoning?: string;
  screenshot?: string;
  stepNumber?: number;
}

export interface VisionAgentState {
  runId: string;
  task: string;
  status: 'idle' | 'running' | 'completed' | 'error';
  steps: VisionAgentStep[];
  currentStep: number;
  screenshots: { label: string; data: string; stepNumber?: number }[];
}

export interface AgentCallbacks {
  onStep?: (step: VisionAgentStep) => void;
  onScreenshot?: (screenshot: string, label: string) => void;
  onStateUpdate?: (state: VisionAgentState) => void;
}

// Browser control interface - Full capabilities
interface BrowserController {
  // Screenshots
  takeScreenshot: () => Promise<{ screenshot: string | null; error?: string }>;
  takeFullPageScreenshot: () => Promise<{ screenshot: string | null; error?: string }>;
  
  // Navigation
  navigate: (url: string) => Promise<{ success: boolean; error?: string }>;
  goBack: () => Promise<{ success: boolean; error?: string }>;
  goForward: () => Promise<{ success: boolean; error?: string }>;
  refresh: () => Promise<{ success: boolean; error?: string }>;
  
  // Clicking
  click: (selector: string) => Promise<{ success: boolean; error?: string }>;
  doubleClick: (selector: string) => Promise<{ success: boolean; error?: string }>;
  rightClick: (selector: string) => Promise<{ success: boolean; error?: string }>;
  
  // Typing
  type: (selector: string, text: string) => Promise<{ success: boolean; error?: string }>;
  typeSlowly: (selector: string, text: string, delay?: number) => Promise<{ success: boolean; error?: string }>;
  typeInContentEditable: (selector: string, text: string) => Promise<{ success: boolean; error?: string }>;
  clearInput: (selector: string) => Promise<{ success: boolean; error?: string }>;
  
  // Virtual On-Screen Keyboard
  showVirtualKeyboard: (targetSelector?: string) => Promise<{ success: boolean; error?: string }>;
  hideVirtualKeyboard: () => Promise<{ success: boolean; error?: string }>;
  clickVirtualKey: (key: string) => Promise<{ success: boolean; error?: string }>;
  typeWithVirtualKeyboard: (text: string, targetSelector?: string) => Promise<{ success: boolean; error?: string }>;
  
  // Keyboard
  pressKey: (key: string) => Promise<{ success: boolean; error?: string }>;
  pressKeyCombo: (keys: string[]) => Promise<{ success: boolean; error?: string }>;
  
  // Mouse
  hover: (selector: string) => Promise<{ success: boolean; error?: string }>;
  focus: (selector: string) => Promise<{ success: boolean; error?: string }>;
  dragAndDrop: (source: string, target: string) => Promise<{ success: boolean; error?: string }>;
  
  // Forms
  selectOption: (selector: string, value: string) => Promise<{ success: boolean; error?: string }>;
  check: (selector: string) => Promise<{ success: boolean; error?: string }>;
  uncheck: (selector: string) => Promise<{ success: boolean; error?: string }>;
  
  // Scrolling
  scroll: (direction: 'up' | 'down', amount?: number) => Promise<{ success: boolean; error?: string }>;
  scrollToElement: (selector: string) => Promise<{ success: boolean; error?: string }>;
  
  // Waiting
  waitForSelector: (selector: string, timeout?: number) => Promise<{ success: boolean; error?: string }>;
  waitForNavigation: (timeout?: number) => Promise<{ success: boolean; error?: string }>;
  wait: (milliseconds: number) => Promise<{ success: boolean; error?: string }>;
  
  // Getting info
  getText: (selector: string) => Promise<{ text: string | null; error?: string }>;
  getInputValue: (selector: string) => Promise<{ value: string | null; error?: string }>;
  isVisible: (selector: string) => Promise<{ visible: boolean; error?: string }>;
  getElementCount: (selector: string) => Promise<{ count: number; error?: string }>;
  getPageInfo: () => Promise<{ url: string; title: string; snapshot?: string; error?: string }>;
  
  // Popup/Window Management (for OAuth, modals, etc.)
  getPopupInfo: () => Promise<{ popupCount: number; isPopup: boolean; index: number; url: string }>;
  switchToMainPage: () => Promise<{ success: boolean; error?: string }>;
  switchToPopup: (index?: number) => Promise<{ success: boolean; error?: string }>;
  switchToLatestPopup: () => Promise<{ success: boolean; error?: string }>;
  closePopup: () => Promise<{ success: boolean; error?: string }>;
  waitForPopup: (timeout?: number) => Promise<{ success: boolean; error?: string }>;
  
  // Element Discovery (grounded perception)
  getInteractableElements: () => Promise<{ 
    elements: Array<{
      tag: string;
      text: string;
      ariaLabel?: string;
      role?: string;
      selector: string;
      index: number;
    }>;
    error?: string;
  }>;
  clickByIndex: (index: number) => Promise<{ success: boolean; error?: string }>;
  
  // Notion-Specific High-Level Actions
  notionCreatePage: () => Promise<{ success: boolean; error?: string }>;
  notionSetTitle: (title: string) => Promise<{ success: boolean; error?: string }>;
  notionWriteBody: (content: string) => Promise<{ success: boolean; error?: string }>;
  
  // Advanced
  evaluate: (script: string) => Promise<{ result: any; error?: string }>;
}

// Action schema for LLM response
interface PlannedAction {
  thinking: string;
  action: string;
  params: Record<string, any>;
  captureAfter: boolean;
  captureLabel?: string;
}

export class VisionAgent {
  private model: ChatGroq;
  private browser: BrowserController;
  private callbacks: AgentCallbacks;
  private credentials: { email: string; password: string };
  private agentState: VisionAgentState;
  private maxSteps = 30;
  private apiBaseUrl: string = '';
  private isPaused: boolean = false;

  constructor(
    apiKey: string,
    browser: BrowserController,
    credentials: { email: string; password: string },
    callbacks: AgentCallbacks = {}
  ) {
    // Using Groq with OpenAI GPT-OSS-120B
    this.model = new ChatGroq({
      model: "openai/gpt-oss-120b",
      temperature: 0.3,
      maxTokens: 4096,
      apiKey: apiKey,
    });
    log('AGENT', '🚀 Initialized with Groq (OpenAI GPT-OSS-120B)');
    
    this.browser = browser;
    this.callbacks = callbacks;
    this.credentials = credentials;
    this.agentState = {
      runId: '',
      task: '',
      status: 'idle',
      steps: [],
      currentStep: 0,
      screenshots: [],
    };
  }

  // Set the API base URL for pause/feedback checks
  setApiBaseUrl(url: string) {
    this.apiBaseUrl = url;
    log('AGENT', `API base URL set to: ${url}`);
  }

  // Check if the agent is paused
  private async checkPauseState(): Promise<boolean> {
    if (!this.apiBaseUrl || !this.agentState.runId) {
      return false;
    }

    try {
      const response = await fetch(`${this.apiBaseUrl}/api/agent/pause?runId=${this.agentState.runId}`);
      if (response.ok) {
        const data = await response.json();
        return data.paused ?? false;
      }
    } catch (error) {
      // Ignore fetch errors, assume not paused
    }
    return false;
  }

  // Wait while paused
  private async waitWhilePaused(): Promise<void> {
    let wasPaused = false;
    
    while (true) {
      const isPaused = await this.checkPauseState();
      
      if (isPaused) {
        if (!wasPaused) {
          log('AGENT', '⏸️ Agent is PAUSED - waiting for resume...');
          wasPaused = true;
        }
        // Wait 500ms before checking again
        await new Promise(resolve => setTimeout(resolve, 500));
      } else {
        if (wasPaused) {
          log('AGENT', '▶️ Agent RESUMED - continuing execution');
        }
        break;
      }
    }
  }

  private notifyStep(step: VisionAgentStep) {
    this.agentState.steps.push(step);
    this.agentState.currentStep++;
    if (this.callbacks.onStep) {
      this.callbacks.onStep(step);
    }
    if (this.callbacks.onStateUpdate) {
      this.callbacks.onStateUpdate({ ...this.agentState });
    }
  }

  private buildPrompt(task: string, currentScreenshot: string | null, actionHistory: string[]): string {
    return `You are a Vision AI Agent - a fully autonomous web browser agent that can see and interact with web pages.

## YOUR TASK
${task}

## 🔐 LOGIN CREDENTIALS (MANDATORY - USE EXACTLY THESE)
**IMPORTANT:** When you encounter ANY login page, sign-up form, or authentication screen, you MUST use EXACTLY these credentials. DO NOT make up random emails or passwords. NEVER invent credentials.

- **Email:** ${this.credentials.email}
- **Password:** ${this.credentials.password}

These credentials are from the .env file and are the ONLY valid credentials for logging in.

## CURRENT STATE
${currentScreenshot ? "A screenshot of the current browser state is attached. Analyze it carefully to understand what's on screen." : "No screenshot yet - start by navigating to a URL."}

## ACTION HISTORY
${actionHistory.length > 0 ? actionHistory.map((a, i) => `${i + 1}. ${a}`).join('\n') : "No actions taken yet."}

## AVAILABLE ACTIONS

### Navigation
- **navigate** - Go to URL (params: url)
- **goBack** - Go back in history
- **goForward** - Go forward in history
- **refresh** - Refresh the page

### Clicking
- **click** - Click element (params: selector, description)
- **doubleClick** - Double click (params: selector)
- **rightClick** - Right click for context menu (params: selector)

### Typing (Virtual Keyboard)
- **type** - Type text into input using keyboard simulation (params: selector, text, description)
  - Automatically: waits for element, scrolls into view, clicks to focus, clears, then types
  - Uses keyboard simulation for reliable typing
- **typeSlowly** - Type character by character with visible delay (params: selector, text, delay)
- **clearInput** - Clear an input field (params: selector)
- **pressKey** after typing - Use pressKey with "Enter" to submit forms

### 🎹 ON-SCREEN VIRTUAL KEYBOARD (Visual Typing)
- **showKeyboard** - Show visual on-screen keyboard at bottom of browser (params: targetSelector?)
  - The keyboard appears as a visual overlay with all keys visible
  - You can see the keyboard in the screenshot and click keys visually
- **hideKeyboard** - Hide the on-screen keyboard
- **clickKey** - Click a specific key on the virtual keyboard (params: key)
  - Keys: letters (a-z), numbers (0-9), Space, Enter, Backspace, Shift, Tab, etc.
  - Special keys: @, .com (for email typing)
- **typeWithKeyboard** - Type text using the visual keyboard (params: text, targetSelector?)
  - Shows keyboard, clicks each key visually, then submits to target field
  - Use this when you need VISIBLE, RELIABLE typing that the user can see

### Keyboard
- **pressKey** - Press a key (params: key) - e.g., Enter, Tab, Escape, ArrowDown
- **pressKeyCombo** - Press key combination (params: keys) - e.g., ["Control", "a"]

### Mouse
- **hover** - Hover over element (params: selector)
- **focus** - Focus on element (params: selector)
- **dragAndDrop** - Drag and drop (params: sourceSelector, targetSelector)

### Forms
- **selectOption** - Select dropdown option (params: selector, value)
- **check** - Check a checkbox (params: selector)
- **uncheck** - Uncheck a checkbox (params: selector)

### Scrolling
- **scroll** - Scroll page (params: direction: up/down, amount)
- **scrollToElement** - Scroll element into view (params: selector)

### Waiting
- **wait** - Wait milliseconds (params: milliseconds)
- **waitForSelector** - Wait for element to appear (params: selector, timeout)
- **waitForNavigation** - Wait for page load (params: timeout)

### Information
- **getText** - Get element's text (params: selector)
- **getInputValue** - Get input's value (params: selector)
- **isVisible** - Check if element visible (params: selector)
- **getElementCount** - Count matching elements (params: selector)

### 🪟 POPUP WINDOWS (OAuth, Google Sign-in, etc.)
When you click "Continue with Google" or similar OAuth buttons, a POPUP WINDOW opens.
The browser automatically detects and switches to popups. Use these actions:

- **waitForPopup** - Wait for a popup to appear (params: timeout) - USE AFTER clicking OAuth buttons
- **switchToLatestPopup** - Switch to the newest popup window
- **switchToMainPage** - Switch back to the main page after popup closes
- **switchToPopup** - Switch to specific popup by index (params: index)
- **closePopup** - Close the current popup
- **getPopupInfo** - Get info about popups (returns: popupCount, isPopup, index, url)

**IMPORTANT for OAuth Login:**
1. Click "Continue with Google" (or similar)
2. Use **waitForPopup** to wait for the popup
3. The browser auto-switches to popup - you'll see the Google login page in next screenshot
4. Type email/password in the popup
5. After login completes, popup closes automatically
6. Use **switchToMainPage** if needed

### Special
- **capture** - Capture UI state screenshot (params: label)
- **done** - Task complete (params: summary)

## SELECTOR TIPS
- Text content: text="Button Text" or text="Submit"
- Placeholder: [placeholder="Email address"]
- Aria label: [aria-label="Close"]
- Role with text: button:has-text("Login")
- ID: #submit-button
- Class: .login-button
- Input by type: input[type="email"]
- Nth element: button >> nth=0

## RESPONSE FORMAT
Respond with a JSON object:
{
  "thinking": "What I see on the screen and my reasoning for choosing this action...",
  "action": "actionName",
  "params": {
    // action-specific parameters
  },
  "captureAfter": true/false,
  "captureLabel": "Label for screenshot if captureAfter is true"
}

## STRATEGY
1. Always analyze the screenshot first
2. Look for visual cues: buttons, links, input fields, menus
3. Try multiple selector strategies if one fails
4. Wait for elements to load if needed
5. Capture 3-5 key UI states during the workflow
6. **LOGIN/SIGNUP:** When you see a login page, email field, or password field:
   - Use EXACTLY the email: ${this.credentials.email}
   - Use EXACTLY the password: ${this.credentials.password}
   - NEVER make up or guess credentials - use ONLY these from .env
7. Call "done" when task is fully demonstrated`;
  }

  private async planNextAction(task: string, screenshot: string | null, actionHistory: string[], pageSnapshot?: { url: string; title: string; snapshot: string | null }): Promise<PlannedAction> {
    log('PLAN', '🧠 Planning next action based on page state...');
    
    // Fetch interactable elements for grounded perception
    let interactableElements: Array<{ tag: string; text: string; ariaLabel?: string; role?: string; selector: string; index: number }> = [];
    try {
      const elementsResult = await this.browser.getInteractableElements();
      if (elementsResult.elements) {
        interactableElements = elementsResult.elements;
        log('PLAN', `🎯 Found ${interactableElements.length} interactable elements`);
      }
    } catch (elemError) {
      log('PLAN', '⚠️ Could not fetch interactable elements', { error: String(elemError) });
    }
    
    // Build prompt with page snapshot AND element list
    const prompt = this.buildPromptWithSnapshot(task, actionHistory, pageSnapshot, interactableElements);
    
    // Send as plain text (no images - model doesn't support vision)
    const messages: any[] = [
      {
        role: "user",
        content: prompt
      }
    ];

    log('PLAN', '📤 Sending to LLM...', { hasSnapshot: !!pageSnapshot, historyLength: actionHistory.length, elementCount: interactableElements.length });
    
    const response = await this.model.invoke(messages);
    const content = response.content?.toString() || '';
    
    log('PLAN', '📥 LLM Response received', { contentLength: content.length });
    log('PLAN', '📝 Raw response:', { content: content.substring(0, 1500) });

    // Parse JSON from response with robust handling
    try {
      let jsonStr = content.trim();
      
      // Remove markdown code blocks if present
      const codeBlockMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (codeBlockMatch) {
        jsonStr = codeBlockMatch[1].trim();
      }
      
      // Extract JSON object
      const jsonObjectMatch = jsonStr.match(/\{[\s\S]*\}/);
      if (jsonObjectMatch) {
        jsonStr = jsonObjectMatch[0];
      }
      
      // Clean up common LLM output issues
      jsonStr = jsonStr
        .replace(/,\s*}/g, '}')  // Remove trailing commas
        .replace(/,\s*]/g, ']')  // Remove trailing commas in arrays
        .replace(/[\x00-\x1F\x7F]/g, ' '); // Remove control characters
      
      const action = JSON.parse(jsonStr) as PlannedAction;
      
      // Validate required fields
      if (!action.action) {
        throw new Error('Missing required field: action');
      }
      
      // Ensure params exists
      action.params = action.params || {};
      action.captureAfter = action.captureAfter ?? false;
      action.thinking = action.thinking || 'No thinking provided';
      
      log('PLAN', '✅ Action planned', { 
        thinking: action.thinking?.substring(0, 100) + '...',
        action: action.action,
        params: action.params,
        captureAfter: action.captureAfter
      });
      
      return action;
    } catch (parseError) {
      log('PLAN', '❌ Failed to parse action', { error: String(parseError), rawContent: content.substring(0, 500) });
      
      // Try to extract action name from text as last resort
      const actionMatch = content.toLowerCase().match(/action["\s:]+["']?(\w+)["']?/);
      if (actionMatch && ['click', 'type', 'navigate', 'done', 'notionCreatePage', 'notionSetTitle', 'genericCreatePrimary'].includes(actionMatch[1])) {
        log('PLAN', `🔧 Recovered action from text: ${actionMatch[1]}`);
        return {
          thinking: "Recovered from parse error",
          action: actionMatch[1],
          params: {},
          captureAfter: true,
          captureLabel: 'Recovered action'
        };
      }
      
      // Safe fallback for Notion
      if (pageSnapshot?.url?.includes('notion.so')) {
        return {
          thinking: "Parse failed, trying Notion create page as fallback",
          action: 'notionCreatePage',
          params: {},
          captureAfter: true,
          captureLabel: 'Notion fallback'
        };
      }
      
      // Generic fallback
      return {
        thinking: "Failed to parse LLM response, defaulting to wait",
        action: 'wait',
        params: { milliseconds: 1000 },
        captureAfter: true,
        captureLabel: 'Parse error fallback'
      };
    }
  }

  private buildPromptWithSnapshot(
    task: string, 
    actionHistory: string[], 
    pageSnapshot?: { url: string; title: string; snapshot: string | null },
    interactableElements?: Array<{ tag: string; text: string; ariaLabel?: string; role?: string; selector: string; index: number }>
  ): string {
    const pageState = pageSnapshot 
      ? `## CURRENT PAGE STATE
- **URL:** ${pageSnapshot.url}
- **Title:** ${pageSnapshot.title}`
      : '## CURRENT PAGE STATE\nNo page loaded yet - start by navigating to a URL.';

    // Format interactable elements as a numbered list
    const elementList = interactableElements && interactableElements.length > 0
      ? `## 🎯 INTERACTABLE ELEMENTS (Choose from these - use the selector or index)
${interactableElements.slice(0, 50).map((e, i) => 
  `[${i}] <${e.tag}> "${e.text}" ${e.ariaLabel ? `aria="${e.ariaLabel}"` : ''} ${e.role ? `role="${e.role}"` : ''} → selector: ${e.selector}`
).join('\n')}`
      : '';

    // Format action history with clear success/failure markers
    const recentHistory = actionHistory.slice(-5);
    const historyStr = recentHistory.length > 0 
      ? recentHistory.join('\n') 
      : "No actions taken yet.";
    
    // Check for recent failures
    const hasRecentFailure = recentHistory.some(h => h.includes('❌') || h.includes('FAILED'));
    const failureWarning = hasRecentFailure 
      ? `\n\n⚠️ **RECENT FAILURE DETECTED** - You MUST try a DIFFERENT approach. Do NOT repeat the same failing selector or action.`
      : '';

    // Check if on Notion
    const isNotion = pageSnapshot?.url?.includes('notion.so') || false;

    return `You are a Vision AI Agent that interacts with web pages.

## YOUR TASK
${task}

## 🔐 CREDENTIALS (USE EXACTLY THESE)
- **Email:** ${this.credentials.email}
- **Password:** ${this.credentials.password}

${pageState}

${elementList}

## RECENT ACTIONS (last 5)${failureWarning}
${historyStr}

## AVAILABLE ACTIONS

### Navigation
- **navigate** - Go to URL (params: { url })
- **goBack** / **goForward** / **refresh**

### Clicking
- **click** - Click element (params: { selector }) - Use selectors from element list above!
- **clickByIndex** - Click element by index number (params: { index }) - e.g., { index: 5 }

### Typing
- **type** - Type text (params: { selector, text })
- **typeContentEditable** - Type into rich editors like Notion (params: { selector, text })

### Keyboard
- **pressKey** - Press key (params: { key }) - Enter, Tab, Escape, etc.

### Scrolling & Waiting
- **scroll** - Scroll page (params: { direction: "up"|"down", amount })
- **wait** - Wait milliseconds (params: { milliseconds })

### 🌐 HIGH-LEVEL GENERIC ACTION

- **genericCreatePrimary** - Use this when the task asks you to "create", "add", or "start something new" on the current website.
  
  This action will:
  1. Analyze all clickable elements (buttons, links, etc.) on the page
  2. Choose the one that most likely means "create/add new"
  3. Click it to open the creation form/editor

  Parameters:
  - \`intent\` (optional): usually "create" (default)
  - \`objectHint\` (optional): short description of what to create, e.g. "page", "task", "item", "project", "document"

  **Examples:**
  - Task: "go to notion, create a new page and write something creative there"
    - After login and landing on Notion homepage, call:
      \`{"action": "genericCreatePrimary", "params": { "intent": "create", "objectHint": "page" }}\`
  - Task: "go to asana, create something there"
    - After login and landing on Asana, call:
      \`{"action": "genericCreatePrimary", "params": { "intent": "create", "objectHint": "task" }}\`
  - Task: "go to monday.com, create something new there"
    - After login and landing on Monday.com, call:
      \`{"action": "genericCreatePrimary", "params": { "intent": "create", "objectHint": "item" }}\`

  ⚡ **USE "genericCreatePrimary" whenever you're on a homepage or dashboard and the task involves creating or adding something new!**

${isNotion ? `### 🔷 NOTION HIGH-LEVEL ACTIONS (PREFERRED for Notion)
These are RELIABLE actions that work directly with Notion's DOM:

- **notionCreatePage** - Create a new page in Notion (NO params needed)
- **notionSetTitle** - Set page title (params: { title: "Your Title" })
- **notionWriteBody** - Write content in page body (params: { content: "Your content" })

⚡ **USE THESE INSTEAD OF LOW-LEVEL CLICKS when on Notion!**
Example workflow:
1. notionCreatePage → creates new page
2. notionSetTitle → sets the title
3. notionWriteBody → writes content
4. done → task complete

` : ''}### Special
- **capture** - Capture screenshot (params: { label })
- **done** - Task complete (params: { summary })

## RESPONSE FORMAT
⚠️ CRITICAL: Respond with ONLY valid JSON. No markdown. No backticks. No explanations.

{
  "thinking": "Brief reasoning about current state and next step",
  "action": "actionName",
  "params": { },
  "captureAfter": true,
  "captureLabel": "Description"
}

## RULES
1. Pick selectors from the INTERACTABLE ELEMENTS list when possible
2. Use clickByIndex with the [index] number for reliable clicking
3. If an action FAILED, try a DIFFERENT approach
4. For Notion: prefer notionCreatePage/notionSetTitle/notionWriteBody over click/type
5. Call "done" when task is complete`;
  }

  private extractUrlFromTask(task: string): string {
    const urlMatch = task.match(/https?:\/\/[^\s\]]+/);
    if (urlMatch) return urlMatch[0];
    
    if (task.toLowerCase().includes('linear')) return 'https://linear.app';
    if (task.toLowerCase().includes('notion')) return 'https://notion.so';
    if (task.toLowerCase().includes('asana')) return 'https://app.asana.com';
    if (task.toLowerCase().includes('github')) return 'https://github.com';
    if (task.toLowerCase().includes('google')) return 'https://google.com';
    
    return 'https://google.com';
  }

  /**
   * Generic high-level action that finds and clicks the most likely "create new" button
   * on any website using DOM heuristics. Works across Notion, Asana, Monday.com, and others.
   */
  private async genericCreatePrimary(objectHint?: string): Promise<{ success: boolean; error?: string; details?: any }> {
    const hint = (objectHint || '').toLowerCase();

    const evalResult = await this.browser.evaluate(`
      (function() {
        try {
          const clickable = Array.from(document.querySelectorAll(
            'button, [role="button"], a, [tabindex]:not([tabindex="-1"])'
          ));

          if (!clickable.length) {
            return { success: false, error: 'No clickable elements found' };
          }

          function scoreElement(el) {
            const text = (el.textContent || '').trim().toLowerCase();
            const aria = (el.getAttribute('aria-label') || '').toLowerCase();
            const title = (el.getAttribute('title') || '').toLowerCase();
            const dataTest = (el.getAttribute('data-testid') || '').toLowerCase();
            const combined = text + ' ' + aria + ' ' + title + ' ' + dataTest;

            let score = 0;

            // Strong generic create verbs
            const createWords = ['new', 'create', 'add', 'compose', 'post', 'start', 'upload', 'write', 'draft'];
            for (const w of createWords) {
              if (combined.includes(w)) score += 3;
            }

            // plus sign often means "new"
            if (combined.includes('+')) score += 2;

            // if hint words appear, boost
            const hint = ${JSON.stringify(hint)};
            if (hint && combined.includes(hint)) {
              score += 4;
            }

            // deprioritize obvious non-primary actions
            const badWords = ['settings', 'help', 'logout', 'profile', 'account', 'language', 'search', 'filter', 'sort', 'delete', 'remove'];
            for (const w of badWords) {
              if (combined.includes(w)) score -= 3;
            }

            // Visual prominence heuristics
            const rect = el.getBoundingClientRect();
            
            // Must be visible
            if (rect.width === 0 || rect.height === 0) return -100;
            
            if (rect.width > 80 && rect.height > 24) score += 1; // big-ish button
            if (rect.top < window.innerHeight * 0.6) score += 1; // upper 60% of page
            
            // Prefer buttons over links
            if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') score += 1;

            return score;
          }

          let best = null;
          let bestScore = -Infinity;

          clickable.forEach((el, idx) => {
            const s = scoreElement(el);
            if (s > bestScore) {
              bestScore = s;
              best = { element: el, index: idx, score: s };
            }
          });

          if (!best || bestScore < 1) {
            return { success: false, error: 'No suitable create/add button found (bestScore=' + bestScore + ')' };
          }

          best.element.click();

          return {
            success: true,
            details: {
              index: best.index,
              score: best.score,
              text: (best.element.textContent || '').trim().substring(0, 50)
            }
          };
        } catch (e) {
          return { success: false, error: String(e) };
        }
      })();
    `);

    const result = evalResult?.result;
    if (!result || !result.success) {
      return { success: false, error: result?.error || 'Unknown error in genericCreatePrimary' };
    }

    // Log details for debugging
    log('EXEC', 'genericCreatePrimary details', result.details);

    return { success: true, details: result.details };
  }

  private async executeAction(action: PlannedAction): Promise<{ success: boolean; error?: string }> {
    const { action: actionName, params } = action;
    log('EXEC', `⚡ Executing: ${actionName}`, { params });
    
    try {
      let result: { success: boolean; error?: string };
      let reasoningPrefix = '';

      switch (actionName) {
        // Navigation
        case 'navigate':
          reasoningPrefix = `🌐 **NAVIGATE:** ${params.url}`;
          result = await this.browser.navigate(params.url);
          break;
        case 'goBack':
          reasoningPrefix = `⬅️ **GO BACK**`;
          result = await this.browser.goBack();
          break;
        case 'goForward':
          reasoningPrefix = `➡️ **GO FORWARD**`;
          result = await this.browser.goForward();
          break;
        case 'refresh':
          reasoningPrefix = `🔄 **REFRESH**`;
          result = await this.browser.refresh();
          break;

        // Clicking
        case 'click':
          reasoningPrefix = `🖱️ **CLICK:** ${params.description || params.selector}`;
          result = await this.browser.click(params.selector || `text="${params.description}"`);
          break;
        case 'doubleClick':
          reasoningPrefix = `🖱️🖱️ **DOUBLE CLICK:** ${params.selector}`;
          result = await this.browser.doubleClick(params.selector);
          break;
        case 'rightClick':
          reasoningPrefix = `🖱️ **RIGHT CLICK:** ${params.selector}`;
          result = await this.browser.rightClick(params.selector);
          break;

        // Typing (Keyboard Simulation)
        case 'type':
          const displayText = params.text?.toLowerCase().includes('password') ? '****' : params.text;
          reasoningPrefix = `⌨️ **TYPE:** "${displayText}" into ${params.description || params.selector}`;
          log('EXEC', `⌨️ Keyboard simulation for: ${params.selector}`);
          result = await this.browser.type(params.selector, params.text);
          if (!result.success) {
            log('EXEC', `⚠️ Type failed, error: ${result.error}`);
          }
          break;
        case 'typeSlowly':
          const displayText2 = params.text?.toLowerCase().includes('password') ? '****' : params.text;
          reasoningPrefix = `⌨️ **TYPE (SLOW):** "${displayText2}"`;
          log('EXEC', `⌨️ Slow typing for: ${params.selector}`);
          result = await this.browser.typeSlowly(params.selector, params.text, params.delay);
          break;
        case 'typeContentEditable':
        case 'typeInContentEditable':
          const displayText3 = params.text?.toLowerCase().includes('password') ? '****' : params.text;
          reasoningPrefix = `⌨️ **TYPE (CONTENTEDITABLE):** "${displayText3}" - for Notion/rich editors`;
          log('EXEC', `⌨️ ContentEditable typing for: ${params.selector}`);
          result = await this.browser.typeInContentEditable(params.selector, params.text);
          break;
        case 'clearInput':
          reasoningPrefix = `🗑️ **CLEAR INPUT:** ${params.selector}`;
          result = await this.browser.clearInput(params.selector);
          break;

        // 🎹 ON-SCREEN VIRTUAL KEYBOARD (Visual)
        case 'showKeyboard':
          reasoningPrefix = `🎹 **SHOW ON-SCREEN KEYBOARD**`;
          log('EXEC', '🎹 Showing visual on-screen keyboard...');
          result = await this.browser.showVirtualKeyboard(params.targetSelector);
          break;
        case 'hideKeyboard':
          reasoningPrefix = `🎹 **HIDE ON-SCREEN KEYBOARD**`;
          result = await this.browser.hideVirtualKeyboard();
          break;
        case 'clickKey':
          reasoningPrefix = `🎹 **CLICK KEY:** [${params.key}]`;
          log('EXEC', `🎹 Clicking virtual key: ${params.key}`);
          result = await this.browser.clickVirtualKey(params.key);
          break;
        case 'typeWithKeyboard':
          const displayTextVK = params.text?.toLowerCase().includes('password') ? '****' : params.text;
          reasoningPrefix = `🎹 **VIRTUAL KEYBOARD TYPING:** "${displayTextVK}"`;
          log('EXEC', `🎹 Typing with visual keyboard: ${params.text?.substring(0, 20)}...`);
          result = await this.browser.typeWithVirtualKeyboard(params.text, params.targetSelector);
          break;

        // Keyboard
        case 'pressKey':
          reasoningPrefix = `⌨️ **PRESS KEY:** ${params.key}`;
          result = await this.browser.pressKey(params.key);
          break;
        case 'pressKeyCombo':
          reasoningPrefix = `⌨️ **KEY COMBO:** ${params.keys?.join(' + ')}`;
          result = await this.browser.pressKeyCombo(params.keys);
          break;

        // Mouse
        case 'hover':
          reasoningPrefix = `👆 **HOVER:** ${params.selector}`;
          result = await this.browser.hover(params.selector);
          break;
        case 'focus':
          reasoningPrefix = `🎯 **FOCUS:** ${params.selector}`;
          result = await this.browser.focus(params.selector);
          break;
        case 'dragAndDrop':
          reasoningPrefix = `🔄 **DRAG & DROP**`;
          result = await this.browser.dragAndDrop(params.sourceSelector, params.targetSelector);
          break;

        // Forms
        case 'selectOption':
          reasoningPrefix = `📋 **SELECT:** "${params.value}" from ${params.selector}`;
          result = await this.browser.selectOption(params.selector, params.value);
          break;
        case 'check':
          reasoningPrefix = `☑️ **CHECK:** ${params.selector}`;
          result = await this.browser.check(params.selector);
          break;
        case 'uncheck':
          reasoningPrefix = `⬜ **UNCHECK:** ${params.selector}`;
          result = await this.browser.uncheck(params.selector);
          break;

        // Scrolling
        case 'scroll':
          reasoningPrefix = `📜 **SCROLL:** ${params.direction} ${params.amount || 300}px`;
          result = await this.browser.scroll(params.direction, params.amount);
          break;
        case 'scrollToElement':
          reasoningPrefix = `📜 **SCROLL TO:** ${params.selector}`;
          result = await this.browser.scrollToElement(params.selector);
          break;

        // Waiting
        case 'wait':
          reasoningPrefix = `⏳ **WAIT:** ${params.milliseconds}ms`;
          result = await this.browser.wait(params.milliseconds);
          break;
        case 'waitForSelector':
          reasoningPrefix = `⏳ **WAIT FOR:** ${params.selector}`;
          result = await this.browser.waitForSelector(params.selector, params.timeout);
          break;
        case 'waitForNavigation':
          reasoningPrefix = `⏳ **WAIT FOR NAVIGATION**`;
          result = await this.browser.waitForNavigation(params.timeout);
          break;

        // 🪟 Popup/Window Management (OAuth, etc.)
        case 'waitForPopup':
          reasoningPrefix = `🪟 **WAITING FOR POPUP WINDOW...**`;
          log('EXEC', '🪟 Waiting for popup (OAuth, etc.)...');
          result = await this.browser.waitForPopup(params.timeout);
          if (result.success) {
            log('EXEC', '🪟 Popup detected and switched!');
          }
          break;
        case 'switchToLatestPopup':
          reasoningPrefix = `🪟 **SWITCHING TO POPUP WINDOW**`;
          log('EXEC', '🪟 Switching to latest popup...');
          result = await this.browser.switchToLatestPopup();
          break;
        case 'switchToMainPage':
          reasoningPrefix = `🪟 **SWITCHING TO MAIN PAGE**`;
          log('EXEC', '🪟 Switching back to main page...');
          result = await this.browser.switchToMainPage();
          break;
        case 'switchToPopup':
          reasoningPrefix = `🪟 **SWITCHING TO POPUP #${params.index || 0}**`;
          result = await this.browser.switchToPopup(params.index);
          break;
        case 'closePopup':
          reasoningPrefix = `🪟 **CLOSING POPUP**`;
          log('EXEC', '🪟 Closing current popup...');
          result = await this.browser.closePopup();
          break;
        case 'getPopupInfo':
          reasoningPrefix = `🪟 **CHECKING POPUP STATUS**`;
          const popupInfo = await this.browser.getPopupInfo();
          result = { success: true };
          this.notifyStep({
            action: actionName,
            params,
            result: popupInfo,
            reasoning: `${reasoningPrefix}\n\nPopups: ${popupInfo.popupCount}, Current: ${popupInfo.isPopup ? 'Popup' : 'Main Page'}\n\n💭 *${action.thinking}*`,
            stepNumber: this.agentState.currentStep + 1,
          });
          return result;

        // Information
        case 'getText':
          reasoningPrefix = `📖 **GET TEXT:** ${params.selector}`;
          const textResult = await this.browser.getText(params.selector);
          result = { success: !textResult.error };
          this.notifyStep({
            action: actionName,
            params,
            result: { text: textResult.text },
            reasoning: `${reasoningPrefix}\n\nText: "${textResult.text}"\n\n💭 *${action.thinking}*`,
            stepNumber: this.agentState.currentStep + 1,
          });
          return result;
        case 'getInputValue':
          reasoningPrefix = `📖 **GET VALUE:** ${params.selector}`;
          const valueResult = await this.browser.getInputValue(params.selector);
          result = { success: !valueResult.error };
          this.notifyStep({
            action: actionName,
            params,
            result: { value: valueResult.value },
            reasoning: `${reasoningPrefix}\n\nValue: "${valueResult.value}"\n\n💭 *${action.thinking}*`,
            stepNumber: this.agentState.currentStep + 1,
          });
          return result;
        case 'isVisible':
          reasoningPrefix = `👁️ **CHECK VISIBLE:** ${params.selector}`;
          const visResult = await this.browser.isVisible(params.selector);
          result = { success: true };
          this.notifyStep({
            action: actionName,
            params,
            result: { visible: visResult.visible },
            reasoning: `${reasoningPrefix}\n\nVisible: ${visResult.visible}\n\n💭 *${action.thinking}*`,
            stepNumber: this.agentState.currentStep + 1,
          });
          return result;
        case 'getElementCount':
          reasoningPrefix = `🔢 **COUNT:** ${params.selector}`;
          const countResult = await this.browser.getElementCount(params.selector);
          result = { success: true };
          this.notifyStep({
            action: actionName,
            params,
            result: { count: countResult.count },
            reasoning: `${reasoningPrefix}\n\nCount: ${countResult.count}\n\n💭 *${action.thinking}*`,
            stepNumber: this.agentState.currentStep + 1,
          });
          return result;

        // Special
        case 'capture':
          log('EXEC', `📸 Capturing UI state: "${params.label}"`);
          const screenshotResult = await this.browser.takeScreenshot();
          if (screenshotResult.screenshot) {
            const stepNumber = this.agentState.currentStep + 1;
            this.agentState.screenshots.push({
              label: params.label,
              data: screenshotResult.screenshot,
              stepNumber: stepNumber,
            });
            if (this.callbacks.onScreenshot) {
              this.callbacks.onScreenshot(screenshotResult.screenshot, params.label);
            }
            
            // Save to data folder via API
            try {
              await fetch(`${this.apiBaseUrl}/api/captures/${this.agentState.runId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  step: stepNumber,
                  label: params.label,
                  screenshot: screenshotResult.screenshot,
                }),
              });
              log('EXEC', `📸 Screenshot saved to data folder: step_${stepNumber}`);
            } catch (saveError) {
              log('EXEC', `⚠️ Failed to save screenshot to data folder: ${saveError}`);
            }
            
            this.notifyStep({
              action: 'capture',
              params: { label: params.label },
              result: { success: true },
              screenshot: screenshotResult.screenshot,
              reasoning: `📸 **UI STATE CAPTURED:** "${params.label}"\n\n💭 *${action.thinking}*`,
              stepNumber: stepNumber,
            });
            return { success: true };
          }
          return { success: false, error: screenshotResult.error };

        // Notion-Specific High-Level Actions
        case 'notionCreatePage':
          reasoningPrefix = `📄 **NOTION: CREATE PAGE**`;
          log('EXEC', `📄 Notion: Creating new page...`);
          result = await this.browser.notionCreatePage();
          if (result.success) {
            // Wait for page to load
            await this.browser.wait(1000);
          }
          break;
          
        case 'notionSetTitle':
          reasoningPrefix = `✏️ **NOTION: SET TITLE** "${params.title}"`;
          log('EXEC', `✏️ Notion: Setting title to "${params.title}"`);
          result = await this.browser.notionSetTitle(params.title);
          break;
          
        case 'notionWriteBody':
          reasoningPrefix = `📝 **NOTION: WRITE BODY** "${params.content?.slice(0, 30)}..."`; 
          log('EXEC', `📝 Notion: Writing body content`);
          result = await this.browser.notionWriteBody(params.content);
          break;
          
        case 'clickByIndex':
          reasoningPrefix = `🎯 **CLICK ELEMENT #${params.index}**`;
          log('EXEC', `🎯 Clicking element at index ${params.index}`);
          result = await this.browser.clickByIndex(params.index);
          break;

        // 🌐 Generic High-Level Create Action
        case 'genericCreatePrimary': {
          reasoningPrefix = `✨ **GENERIC CREATE PRIMARY OBJECT**`;
          const hint = (params.objectHint || '').toString();
          log('EXEC', `✨ genericCreatePrimary with hint="${hint}"`);

          const res = await this.genericCreatePrimary(hint);
          if (res.details) {
            reasoningPrefix = `✨ **GENERIC CREATE PRIMARY OBJECT**\n📍 Clicked: "${res.details.text}" (score: ${res.details.score})`;
          }
          result = { success: res.success, error: res.error };
          break;
        }

        case 'done':
          log('EXEC', `✅ Task done: ${params.summary}`);
          this.notifyStep({
            action: 'done',
            params: { summary: params.summary },
            result: { success: true },
            reasoning: `✅ **TASK COMPLETED**\n\n${params.summary}\n\n💭 *${action.thinking}*`,
            stepNumber: this.agentState.currentStep + 1,
          });
          return { success: true };

        default:
          log('EXEC', `❓ Unknown action: ${actionName}`);
          return { success: false, error: `Unknown action: ${actionName}` };
      }

      // Notify step for most actions
      this.notifyStep({
        action: actionName,
        params,
        result,
        reasoning: `${reasoningPrefix}\n\n💭 *${action.thinking}*`,
        stepNumber: this.agentState.currentStep + 1,
      });

      return result;
    } catch (error) {
      log('EXEC', `❌ Action failed: ${error}`);
      this.notifyStep({
        action: actionName,
        params,
        error: String(error),
        reasoning: `❌ **ERROR:** ${actionName} failed - ${error}`,
        stepNumber: this.agentState.currentStep + 1,
      });
      return { success: false, error: String(error) };
    }
  }

  // HITL: Human feedback storage
  private humanFeedback: string | null = null;

  // Check for human feedback from the API
  private async checkForHumanFeedback(): Promise<string | null> {
    if (!this.apiBaseUrl || !this.agentState.runId) return null;
    
    try {
      const response = await fetch(`${this.apiBaseUrl}/api/agent/feedback?runId=${this.agentState.runId}`);
      if (response.ok) {
        const data = await response.json();
        if (data.hasFeedback && data.feedback) {
          log('HITL', `🧑‍💻 Received human feedback: "${data.feedback}"`);
          return data.feedback;
        }
      }
    } catch (error) {
      log('HITL', `Error checking feedback: ${error}`);
    }
    return null;
  }

  async runTask(runId: string, task: string): Promise<VisionAgentState> {
    log('AGENT', `🎬 Starting task: "${task}"`, { runId });
    
    this.agentState = {
      runId,
      task,
      status: 'running',
      steps: [],
      currentStep: 0,
      screenshots: [],
    };

    this.notifyStep({
      action: 'start',
      reasoning: `🎬 **STARTING TASK**\n\n"${task}"\n\n*The agent will analyze screenshots and execute actions step-by-step.*\n\n💡 *Click "Intervene" to guide the agent at any time.*`,
    });

    const actionHistory: string[] = [];
    let currentScreenshot: string | null = null;
    let stepCount = 0;
    let activeHumanFeedback: string | null = null;

    try {
      while (stepCount < this.maxSteps && this.agentState.status === 'running') {
        stepCount++;
        log('AGENT', `📍 Step ${stepCount}/${this.maxSteps}`);

        // Check if paused and wait until resumed
        await this.waitWhilePaused();

        // Check for human feedback FIRST
        const feedback = await this.checkForHumanFeedback();
        if (feedback) {
          activeHumanFeedback = feedback;
          log('HITL', `🧑‍💻 Human feedback will be incorporated: "${feedback}"`);
          this.notifyStep({
            action: 'human_feedback',
            reasoning: `🧑‍💻 **HUMAN GUIDANCE RECEIVED:**\n\n"${feedback}"\n\n*Agent will incorporate this feedback into the next action.*`,
          });
          // Add to action history so the agent knows about it
          actionHistory.push(`🧑‍💻 HUMAN FEEDBACK: ${feedback}`);
        }

        // STEP 1: Take screenshot and get page snapshot
        log('AGENT', '📸 Taking screenshot and getting page state...');
        this.notifyStep({
          action: 'analyzing',
          reasoning: `📸 **STEP ${stepCount}: ANALYZING BROWSER STATE...**${activeHumanFeedback ? `\n\n🧑‍💻 *Incorporating feedback: "${activeHumanFeedback}"*` : ''}`,
        });
        
        // Get screenshot (for UI display)
        const screenshotResult = await this.browser.takeScreenshot();
        if (screenshotResult.screenshot) {
          currentScreenshot = screenshotResult.screenshot;
          log('AGENT', '✅ Screenshot captured');
        }
        
        // Get page snapshot (accessibility tree for LLM reasoning)
        const pageInfo = await this.browser.getPageInfo();
        const pageSnapshot = {
          url: pageInfo.url || '',
          title: pageInfo.title || '',
          snapshot: pageInfo.snapshot || null
        };
        log('AGENT', '✅ Page snapshot retrieved', { url: pageSnapshot.url, title: pageSnapshot.title });

        // 🎯 HINT SYSTEM: Nudge planner to use genericCreatePrimary on dashboards
        const pageUrl = (pageSnapshot.url || '').toLowerCase();
        const onDashboard =
          pageUrl.includes('notion.so') ||
          pageUrl.includes('asana.com') ||
          pageUrl.includes('monday.com') ||
          pageUrl.includes('linear.app') ||
          pageUrl.includes('trello.com') ||
          pageUrl.includes('clickup.com') ||
          pageUrl.includes('dashboard') ||
          pageUrl.includes('home') ||
          pageUrl.includes('app.');

        const alreadyTriedGenericCreate = actionHistory.some(h => h.includes('genericCreatePrimary'));

        // Check if task mentions creation intent
        const taskLower = task.toLowerCase();
        const taskWantsCreate = /create|add|make something new|start.*new|new.*page|new.*task|new.*item|write something/.test(taskLower);

        if (onDashboard && taskWantsCreate && !alreadyTriedGenericCreate && stepCount > 2) {
          this.notifyStep({
            action: 'hint',
            reasoning: `💡 **HINT:** On what looks like a dashboard, the task mentions creation, and genericCreatePrimary hasn't been tried yet.\n\n🎯 It would be smart to call \`genericCreatePrimary\` now with an appropriate objectHint (e.g., "page", "task", "item").`,
          });
          // Add hint to action history so the model sees it
          actionHistory.push(`💡 HINT: Consider using genericCreatePrimary action with objectHint for creation tasks`);
        }

        // STEP 2: Plan next action (with human feedback if available)
        log('AGENT', '🧠 Planning...');
        const taskWithFeedback = activeHumanFeedback 
          ? `${task}\n\n🧑‍💻 IMPORTANT HUMAN GUIDANCE (follow this): ${activeHumanFeedback}`
          : task;
        const plannedAction = await this.planNextAction(taskWithFeedback, currentScreenshot, actionHistory, pageSnapshot);
        
        // Clear the feedback after using it
        activeHumanFeedback = null;
        
        this.notifyStep({
          action: 'thinking',
          reasoning: `🧠 **THINKING:**\n\n${plannedAction.thinking}\n\n**NEXT ACTION:** ${plannedAction.action.toUpperCase()}`,
          screenshot: currentScreenshot || undefined,
        });

        // Check if done
        if (plannedAction.action === 'done') {
          await this.executeAction(plannedAction);
          this.agentState.status = 'completed';
          break;
        }

        // STEP 3: Execute action
        log('AGENT', '⚡ Executing...');
        const actionResult = await this.executeAction(plannedAction);
        
        // Record history with clear success/failure markers
        if (actionResult.success) {
          actionHistory.push(`✅ ${plannedAction.action} ${JSON.stringify(plannedAction.params)}`);
        } else {
          actionHistory.push(`❌ FAILED: ${plannedAction.action} ${JSON.stringify(plannedAction.params)} - Error: ${actionResult.error}`);
        }

        // STEP 4: Auto-capture if requested
        if (plannedAction.captureAfter && plannedAction.captureLabel) {
          await new Promise(resolve => setTimeout(resolve, 500));
          const captureResult = await this.browser.takeScreenshot();
          if (captureResult.screenshot) {
            this.agentState.screenshots.push({
              label: plannedAction.captureLabel,
              data: captureResult.screenshot,
              stepNumber: stepCount,
            });
            if (this.callbacks.onScreenshot) {
              this.callbacks.onScreenshot(captureResult.screenshot, plannedAction.captureLabel);
            }
            
            // Save to data folder via API
            try {
              await fetch(`${this.apiBaseUrl}/api/captures/${this.agentState.runId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  step: stepCount,
                  label: plannedAction.captureLabel,
                  screenshot: captureResult.screenshot,
                }),
              });
              log('EXEC', `📸 Auto-capture saved to data folder: step_${stepCount}`);
            } catch (saveError) {
              log('EXEC', `⚠️ Failed to save auto-capture: ${saveError}`);
            }
            
            this.notifyStep({
              action: 'capture',
              params: { label: plannedAction.captureLabel },
              result: { success: true },
              screenshot: captureResult.screenshot,
              reasoning: `📸 **UI STATE CAPTURED:** "${plannedAction.captureLabel}"`,
            });
          }
        }

        await new Promise(resolve => setTimeout(resolve, 1000));
      }

      if (stepCount >= this.maxSteps && this.agentState.status === 'running') {
        this.agentState.status = 'error';
        this.notifyStep({
          action: 'error',
          error: 'Maximum steps reached',
          reasoning: `⚠️ **MAX STEPS REACHED** (${this.maxSteps})`,
        });
      }

      if (this.agentState.status === 'completed') {
        this.notifyStep({
          action: 'summary',
          reasoning: `🎉 **TASK COMPLETED**\n\n📊 Steps: ${stepCount} | Screenshots: ${this.agentState.screenshots.length}\n\n**Actions:**\n${actionHistory.map((a, i) => `${i + 1}. ${a}`).join('\n')}`,
        });
      }

    } catch (error) {
      log('AGENT', '❌ Fatal error', { error: String(error) });
      this.agentState.status = 'error';
      this.notifyStep({
        action: 'error',
        error: String(error),
        reasoning: `❌ **FATAL ERROR:**\n\n${String(error)}`,
      });
    }

    return this.agentState;
  }

  getState(): VisionAgentState {
    return { ...this.agentState };
  }

  clearMemory() {
    this.agentState = {
      runId: '',
      task: '',
      status: 'idle',
      steps: [],
      currentStep: 0,
      screenshots: [],
    };
  }
}

// Factory function to create browser controller from API endpoint
export function createBrowserController(apiUrl: string): BrowserController {
  const makeRequest = async (action: string, params?: any) => {
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, params }),
      });
      return response.json();
    } catch (error) {
      return { success: false, error: String(error) };
    }
  };

  return {
    // Screenshots
    takeScreenshot: () => makeRequest('screenshot'),
    takeFullPageScreenshot: () => makeRequest('fullPageScreenshot'),
    
    // Navigation
    navigate: (url) => makeRequest('navigate', { url }),
    goBack: () => makeRequest('goBack'),
    goForward: () => makeRequest('goForward'),
    refresh: () => makeRequest('refresh'),
    
    // Clicking
    click: (selector) => makeRequest('click', { selector }),
    doubleClick: (selector) => makeRequest('doubleClick', { selector }),
    rightClick: (selector) => makeRequest('rightClick', { selector }),
    
    // Typing
    type: (selector, text) => makeRequest('type', { selector, text }),
    typeSlowly: (selector, text, delay) => makeRequest('typeSlowly', { selector, text, delay }),
    typeInContentEditable: (selector, text) => makeRequest('typeContentEditable', { selector, text }),
    clearInput: (selector) => makeRequest('clearInput', { selector }),
    
    // Virtual On-Screen Keyboard
    showVirtualKeyboard: (targetSelector) => makeRequest('showKeyboard', { targetSelector }),
    hideVirtualKeyboard: () => makeRequest('hideKeyboard'),
    clickVirtualKey: (key) => makeRequest('clickKey', { key }),
    typeWithVirtualKeyboard: (text, targetSelector) => makeRequest('typeWithKeyboard', { text, targetSelector }),
    
    // Keyboard
    pressKey: (key) => makeRequest('pressKey', { key }),
    pressKeyCombo: (keys) => makeRequest('pressKeyCombo', { keys }),
    
    // Mouse
    hover: (selector) => makeRequest('hover', { selector }),
    focus: (selector) => makeRequest('focus', { selector }),
    dragAndDrop: (sourceSelector, targetSelector) => makeRequest('dragAndDrop', { sourceSelector, targetSelector }),
    
    // Forms
    selectOption: (selector, value) => makeRequest('selectOption', { selector, value }),
    check: (selector) => makeRequest('check', { selector }),
    uncheck: (selector) => makeRequest('uncheck', { selector }),
    
    // Scrolling
    scroll: (direction, amount) => makeRequest('scroll', { direction, amount }),
    scrollToElement: (selector) => makeRequest('scrollToElement', { selector }),
    
    // Waiting
    wait: (milliseconds) => makeRequest('wait', { milliseconds }),
    waitForSelector: (selector, timeout) => makeRequest('waitForSelector', { selector, timeout }),
    waitForNavigation: (timeout) => makeRequest('waitForNavigation', { timeout }),
    
    // Getting info
    getText: (selector) => makeRequest('getText', { selector }),
    getInputValue: (selector) => makeRequest('getInputValue', { selector }),
    isVisible: (selector) => makeRequest('isVisible', { selector }),
    getElementCount: (selector) => makeRequest('getElementCount', { selector }),
    getPageInfo: () => makeRequest('snapshot'),
    
    // Popup/Window Management (OAuth, etc.)
    getPopupInfo: () => makeRequest('getPopupInfo'),
    switchToMainPage: () => makeRequest('switchToMainPage'),
    switchToPopup: (index) => makeRequest('switchToPopup', { index }),
    switchToLatestPopup: () => makeRequest('switchToLatestPopup'),
    closePopup: () => makeRequest('closePopup'),
    waitForPopup: (timeout) => makeRequest('waitForPopup', { timeout }),
    
    // Element Discovery (grounded perception)
    getInteractableElements: () => makeRequest('getInteractableElements'),
    clickByIndex: (index) => makeRequest('clickByIndex', { index }),
    
    // Notion-Specific High-Level Actions
    notionCreatePage: () => makeRequest('notionCreatePage'),
    notionSetTitle: (title) => makeRequest('notionSetTitle', { title }),
    notionWriteBody: (content) => makeRequest('notionWriteBody', { content }),
    
    // Advanced
    evaluate: (script) => makeRequest('evaluate', { script }),
  };
}
