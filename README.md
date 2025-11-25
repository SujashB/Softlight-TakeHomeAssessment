# Vision AI Agent - Autonomous Web Browser Agent

A fully autonomous web browser agent powered by AI that can see, understand, and interact with web pages to complete tasks. This agent uses computer vision, DOM analysis, and large language models to navigate websites, fill forms, click buttons, and perform complex multi-step workflows across different web applications.

## Overview

This Vision AI Agent is designed to autonomously complete tasks on web applications by:
- Analyzing page screenshots and DOM structure
- Understanding user intent from natural language tasks
- Executing browser actions (clicks, typing, navigation, etc.)
- Adapting to different website structures and UI patterns
- Providing real-time feedback and step-by-step reasoning

The agent features a **generic high-level action system** (`genericCreatePrimary`) that can intelligently find and click "create new" buttons across different websites (Notion, Asana, Monday.com, etc.) without requiring site-specific code.

## Technology Stack

### Core Technologies
- **Next.js 16** - React framework for the web application
- **TypeScript** - Type-safe JavaScript
- **React 19** - UI library
- **Playwright** - Browser automation and control
- **Groq API** (OpenAI GPT-OSS-120B) - Large language model for planning and reasoning
- **LangChain** - LLM orchestration and integration

### Key Libraries
- `@langchain/groq` - Groq API integration
- `@langchain/core` - Core LangChain functionality
- `playwright` - Browser automation engine
- `tailwindcss` - Utility-first CSS framework
- `radix-ui` - Accessible UI components

## Key Features

### 1. Vision-Based Understanding
- Analyzes screenshots and page snapshots to understand current state
- Uses accessibility trees and DOM structure for element discovery
- Grounded perception through interactable element detection

### 2. Generic High-Level Actions
- **`genericCreatePrimary`**: Intelligently finds and clicks "create new" buttons across websites
  - Uses DOM heuristics to score clickable elements
  - Works with Notion, Asana, Monday.com, and other standard web apps
  - No site-specific code required for common patterns

### 3. Comprehensive Browser Control
- Navigation (go, back, forward, refresh)
- Clicking (single, double, right-click, by index)
- Typing (standard, slow, contentEditable, virtual keyboard)
- Form interactions (select, check, uncheck)
- Scrolling and waiting
- Popup/window management (OAuth flows, modals)

### 4. Human-in-the-Loop (HITL)
- Pause/resume functionality
- Human feedback integration
- Real-time intervention capabilities

### 5. Action History & Debugging
- Complete action history with success/failure tracking
- Screenshot capture at key steps
- Detailed logging and reasoning display

## Test Cases

The agent has been tested with three primary scenarios:

### ✅ Test Case 1: Notion - Create Page and Write Content
**Task:** "go to notion, create a new page and write something creative there"

**Result:** ✅ **PASSES**
- Successfully navigates to Notion
- Logs in with provided credentials
- Uses `genericCreatePrimary` to find and click the "New page" button
- Sets page title and writes creative content
- Completes the task autonomously

### ✅ Test Case 2: Asana - Create Task
**Task:** "go to asana, create something there"

**Result:** ✅ **PASSES**
- Successfully navigates to Asana
- Logs in with provided credentials
- Uses `genericCreatePrimary` with `objectHint: "task"` to find the create button
- Creates a new task
- Completes the task successfully

### ⚠️ Test Case 3: Monday.com - Create Item
**Task:** "go to monday.com, create something there"

**Result:** ⚠️ **PARTIALLY PASSES** - Has some problems
- Successfully navigates to Monday.com
- Logs in with provided credentials
- Attempts to use `genericCreatePrimary` with `objectHint: "item"` to find the create button
- **Issue:** Struggles to reliably find and click the create button or complete the creation flow
- **Possible Cause:** This may be related to how Monday.com renders its DOM. Monday.com uses a highly dynamic, React-based interface with:
  - Heavy use of virtual scrolling
  - Dynamic element rendering
  - Complex shadow DOM or iframe structures
  - Elements that may not be immediately available in the accessibility tree
  - Frequent DOM mutations that can cause timing issues
  - Non-standard button patterns that differ from typical "New", "Create", "Add" conventions

The agent's DOM heuristics work well for standard button patterns (like "New", "Create", "Add") but may need additional handling for more complex, dynamically rendered interfaces like Monday.com's interface.

## Architecture

### Core Components

1. **VisionAgent** (`frontend/lib/vision-agent.ts`)
   - Main agent class that orchestrates task execution
   - Plans actions using LLM reasoning
   - Executes browser actions through BrowserController
   - Manages state, history, and callbacks

2. **BrowserController** (`frontend/lib/vision-agent.ts`)
   - Interface for browser automation
   - Wraps Playwright functionality
   - Provides unified API for all browser actions

3. **API Routes** (`frontend/app/api/`)
   - `/api/agent/route.ts` - Main agent execution endpoint
   - `/api/browser/[sessionId]/route.ts` - Browser session management
   - `/api/captures/[runId]/route.ts` - Screenshot storage

### How It Works

1. **Task Input**: User provides a natural language task
2. **Planning**: Agent analyzes current page state (screenshot + DOM snapshot)
3. **Action Selection**: LLM chooses next action based on task and context
4. **Execution**: BrowserController executes the action
5. **Verification**: Agent captures result and updates state
6. **Iteration**: Process repeats until task is complete or max steps reached

## Getting Started

### Prerequisites
- Node.js 18+ 
- npm or yarn
- Playwright browsers installed

### Installation

```bash
# Install dependencies
cd frontend
npm install

# Install Playwright browsers
npx playwright install
```

### Configuration

Create a `.env.local` file in the `frontend` directory:

```env
GROQ_API_KEY=your_groq_api_key
EMAIL=your_test_email@example.com
PASSWORD=your_test_password
```

### Running the Application

```bash
# Development server
npm run dev

# Build for production
npm run build
npm start
```

The application will be available at `http://localhost:3000`

## Usage

1. Start a new task by entering a natural language description
2. The agent will:
   - Navigate to the relevant website
   - Log in if needed (using credentials from .env)
   - Execute actions step-by-step
   - Capture screenshots at key moments
   - Display reasoning for each action
3. Monitor progress in real-time
4. Intervene if needed using pause/feedback features

## Project Structure

```
.
├── frontend/
│   ├── app/              # Next.js app directory
│   │   ├── api/          # API routes
│   │   └── page.tsx      # Main UI
│   ├── lib/
│   │   ├── vision-agent.ts    # Core agent logic
│   │   ├── agent.ts           # Alternative agent implementation
│   │   └── browser-sessions.ts # Session management
│   ├── components/        # React components
│   └── tests/            # Playwright tests
├── data/                 # Captured screenshots and metadata
└── README.md
```

## Future Improvements

- Enhanced DOM mutation handling for dynamic sites like Monday.com
- Better shadow DOM and iframe support
- Multi-language support for international websites
- Improved error recovery and retry logic
- More sophisticated element scoring algorithms
- Visual verification of action success

## License

This project is part of a technical assessment.




