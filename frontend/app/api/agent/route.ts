import { NextRequest, NextResponse } from 'next/server';
import { VisionAgent, VisionAgentState, VisionAgentStep, createBrowserController } from '@/lib/vision-agent';
import { nanoid } from 'nanoid';
import { startLiveBrowser } from '@/lib/live-browser';

// In-memory store for runs and their states
interface RunStore {
  state: VisionAgentState;
  agent?: VisionAgent;
}

const runs: Map<string, RunStore> = new Map();

// Ensure browser is started
let browserStarted = false;

async function ensureBrowserStarted() {
  if (!browserStarted) {
    console.log('[AGENT API] Starting live browser...');
    await startLiveBrowser();
    browserStarted = true;
    console.log('[AGENT API] Live browser started');
  }
}

// POST: Start a new agent run
export async function POST(request: NextRequest) {
  try {
    const { task } = await request.json();
    
    if (!task) {
      return NextResponse.json({ error: 'Task is required' }, { status: 400 });
    }

    console.log('[AGENT API] New task received:', task);

    // Get API key from environment (Groq)
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      console.error('[AGENT API] No API key configured');
      return NextResponse.json({ 
        error: 'GROQ_API_KEY not configured. Please add it to your .env file.' 
      }, { status: 500 });
    }
    console.log('[AGENT API] Using Groq API');

    // Get credentials from environment
    const credentials = {
      email: process.env.LOGIN_EMAIL || '',
      password: process.env.LOGIN_PASSWORD || '',
    };
    console.log('[AGENT API] Credentials loaded:', { email: credentials.email ? 'set' : 'not set' });

    // Ensure browser is running
    await ensureBrowserStarted();

    const runId = nanoid();
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    const browserApiUrl = `${baseUrl}/api/live-browser`;

    console.log('[AGENT API] Creating run:', runId);

    // Create browser controller
    const browserController = createBrowserController(browserApiUrl);

    // Initialize run store
    const runStore: RunStore = {
      state: {
        runId,
        task,
        status: 'running',
        steps: [],
        currentStep: 0,
        screenshots: [],
      },
    };
    runs.set(runId, runStore);

    // Create callbacks to update the store
    const callbacks = {
      onStep: (step: VisionAgentStep) => {
        const store = runs.get(runId);
        if (store) {
          store.state.steps.push(step);
          store.state.currentStep++;
          console.log(`[AGENT API] Step ${store.state.currentStep}:`, step.action, step.reasoning?.substring(0, 50) + '...');
        }
      },
      onScreenshot: (screenshot: string, label: string) => {
        const store = runs.get(runId);
        if (store) {
          store.state.screenshots.push({ label, data: screenshot });
          console.log(`[AGENT API] Screenshot captured: "${label}" (total: ${store.state.screenshots.length})`);
        }
      },
      onStateUpdate: (state: VisionAgentState) => {
        const store = runs.get(runId);
        if (store) {
          store.state = state;
        }
      },
    };

    // Create and run agent
    const agent = new VisionAgent(apiKey, browserController, credentials, callbacks);
    agent.setApiBaseUrl(baseUrl); // Enable HITL feedback checking
    runStore.agent = agent;

    console.log('[AGENT API] Starting agent task...');
    console.log('[AGENT API] HITL feedback endpoint:', `${baseUrl}/api/agent/feedback`);

    // Run the agent task asynchronously
    agent.runTask(runId, task).then((finalState) => {
      const store = runs.get(runId);
      if (store) {
        store.state = finalState;
        console.log(`[AGENT API] Task completed: ${finalState.status}`, {
          steps: finalState.steps.length,
          screenshots: finalState.screenshots.length
        });
      }
    }).catch((error) => {
      console.error(`[AGENT API] Agent run ${runId} failed:`, error);
      const store = runs.get(runId);
      if (store) {
        store.state.status = 'error';
        store.state.steps.push({ action: 'error', error: String(error) });
      }
    });

    return NextResponse.json({ 
      success: true, 
      runId, 
      status: 'running',
      message: 'Vision agent started - analyzing screenshots and planning actions...' 
    });

  } catch (error) {
    console.error('[AGENT API] Error starting agent run:', error);
    return NextResponse.json({ 
      success: false, 
      error: String(error) 
    }, { status: 500 });
  }
}

// GET: Get run status
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const runId = searchParams.get('runId');

  if (!runId) {
    // Return all runs
    const allRuns = Array.from(runs.entries()).map(([id, store]) => ({
      runId: id,
      task: store.state.task,
      status: store.state.status,
      stepsCount: store.state.steps.length,
      screenshotsCount: store.state.screenshots.length,
    }));
    return NextResponse.json({ runs: allRuns });
  }

  const store = runs.get(runId);
  if (!store) {
    return NextResponse.json({ error: 'Run not found' }, { status: 404 });
  }

  return NextResponse.json(store.state);
}

// DELETE: Stop a run and cleanup
export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const runId = searchParams.get('runId');

  if (!runId) {
    return NextResponse.json({ error: 'runId required' }, { status: 400 });
  }

  runs.delete(runId);
  console.log(`[AGENT API] Run deleted: ${runId}`);
  return NextResponse.json({ success: true });
}
