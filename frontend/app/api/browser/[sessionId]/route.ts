import { NextRequest, NextResponse } from 'next/server';
import * as fs from 'fs';
import * as path from 'path';
import { sessions } from '@/lib/browser-sessions';

// Helper to get data directory path
function getDataDir() {
  const rootDir = process.cwd();
  // Go up from frontend/ to root, then into data/
  return path.join(rootDir, '..', 'data');
}

// Helper to ensure directory exists
function ensureDir(dirPath: string) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

// Get step number for a run
function getNextStepNumber(runId: string): number {
  const runDir = path.join(getDataDir(), runId);
  if (!fs.existsSync(runDir)) {
    return 0;
  }
  const entries = fs.readdirSync(runDir, { withFileTypes: true });
  const stepDirs = entries
    .filter(entry => entry.isDirectory() && entry.name.startsWith('step_'))
    .map(entry => {
      const match = entry.name.match(/step_(\d+)/);
      return match ? parseInt(match[1]) : -1;
    })
    .filter(num => num >= 0);
  return stepDirs.length > 0 ? Math.max(...stepDirs) + 1 : 0;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  try {
    const resolvedParams = await params;
    const sessionId = resolvedParams.sessionId;
    const { runId, action, params: actionParams } = await request.json();
    
    const session = sessions.get(sessionId);
    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }
    
    const { page } = session;
    let result: any = null;
    
    switch (action) {
      case 'open_url':
        await page.goto(actionParams.url, { waitUntil: 'networkidle' });
        result = { success: true, url: actionParams.url };
        break;
        
      case 'click':
        // Try as selector first, then as text
        try {
          await page.click(actionParams.selectorOrText);
        } catch {
          await page.getByText(actionParams.selectorOrText).click();
        }
        result = { success: true };
        break;
        
      case 'type':
        await page.fill(actionParams.selector, actionParams.text);
        result = { success: true };
        break;
        
      case 'wait_for':
        // Try as selector first, then as text, then as role
        try {
          await page.waitForSelector(actionParams.selectorOrText, { timeout: 10000 });
        } catch {
          try {
            await page.getByText(actionParams.selectorOrText).waitFor({ timeout: 10000 });
          } catch {
            await page.getByRole(actionParams.selectorOrText as any).waitFor({ timeout: 10000 });
          }
        }
        result = { success: true };
        break;
        
      case 'capture_state':
        const stepNumber = getNextStepNumber(runId);
        const stepDir = path.join(getDataDir(), runId, `step_${stepNumber}`);
        ensureDir(stepDir);
        
        // Capture screenshot
        const screenshotPath = path.join(stepDir, 'screenshot.png');
        await page.screenshot({ path: screenshotPath, fullPage: true });
        
        // Capture DOM
        const domContent = await page.content();
        const domPath = path.join(stepDir, 'dom.html');
        fs.writeFileSync(domPath, domContent);
        
        // Create metadata
        const meta = {
          label: actionParams.label || `Step ${stepNumber}`,
          kind: actionParams.kind || 'page',
          action: actionParams.action || '',
          timestamp: new Date().toISOString(),
          step: stepNumber,
        };
        const metaPath = path.join(stepDir, 'meta.json');
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
        
        result = {
          success: true,
          step: stepNumber,
          path: stepDir,
        };
        break;
        
      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
    
    return NextResponse.json(result);
  } catch (error: any) {
    console.error('Error executing browser action:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to execute browser action' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  try {
    const resolvedParams = await params;
    const sessionId = resolvedParams.sessionId;
    
    const session = sessions.get(sessionId);
    if (!session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }
    
    // Close browser
    await session.browser.close();
    
    // Remove from sessions map
    sessions.delete(sessionId);
    
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error closing browser session:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to close browser session' },
      { status: 500 }
    );
  }
}

