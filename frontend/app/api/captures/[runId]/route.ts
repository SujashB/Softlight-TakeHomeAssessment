import { NextRequest, NextResponse } from 'next/server';
import * as fs from 'fs';
import * as path from 'path';

function getDataDir() {
  const rootDir = process.cwd();
  // Go up from frontend/ to root, then into data/
  return path.join(rootDir, '..', 'data');
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ runId: string }> }
) {
  try {
    const resolvedParams = await params;
    const { runId } = resolvedParams;
    
    const runDir = path.join(getDataDir(), runId);
    
    // Check if run directory exists
    if (!fs.existsSync(runDir)) {
      return NextResponse.json({ captures: [] });
    }
    
    // Read all step directories
    const entries = fs.readdirSync(runDir, { withFileTypes: true });
    const captures = entries
      .filter(entry => entry.isDirectory() && entry.name.startsWith('step_'))
      .map(entry => {
        const stepMatch = entry.name.match(/step_(\d+)/);
        const stepNumber = stepMatch ? parseInt(stepMatch[1]) : -1;
        
        // Read metadata if it exists
        const metaPath = path.join(runDir, entry.name, 'meta.json');
        let meta = null;
        
        if (fs.existsSync(metaPath)) {
          try {
            const metaContent = fs.readFileSync(metaPath, 'utf-8');
            meta = JSON.parse(metaContent);
          } catch (error) {
            console.error(`Error reading meta.json for ${entry.name}:`, error);
          }
        }
        
        return {
          step: stepNumber,
          label: meta?.label || `Step ${stepNumber}`,
          hasScreenshot: fs.existsSync(path.join(runDir, entry.name, 'screenshot.png')),
          hasDom: fs.existsSync(path.join(runDir, entry.name, 'dom.html')),
          meta: meta,
        };
      })
      .filter(capture => capture.step >= 0)
      .sort((a, b) => a.step - b.step);
    
    return NextResponse.json({ captures });
  } catch (error: any) {
    console.error('Error listing captures:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to list captures' },
      { status: 500 }
    );
  }
}

// POST: Save a new capture (screenshot + metadata)
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ runId: string }> }
) {
  try {
    const resolvedParams = await params;
    const { runId } = resolvedParams;
    const body = await request.json();
    
    const { step, label, screenshot, dom } = body;
    
    if (!step || !label) {
      return NextResponse.json(
        { error: 'Step number and label are required' },
        { status: 400 }
      );
    }
    
    const dataDir = getDataDir();
    const runDir = path.join(dataDir, runId);
    const stepDir = path.join(runDir, `step_${step}`);
    
    // Create directories if they don't exist
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    if (!fs.existsSync(runDir)) {
      fs.mkdirSync(runDir, { recursive: true });
    }
    if (!fs.existsSync(stepDir)) {
      fs.mkdirSync(stepDir, { recursive: true });
    }
    
    // Save screenshot if provided (base64 data URL)
    if (screenshot) {
      const base64Data = screenshot.replace(/^data:image\/\w+;base64,/, '');
      const screenshotPath = path.join(stepDir, 'screenshot.png');
      fs.writeFileSync(screenshotPath, Buffer.from(base64Data, 'base64'));
      console.log(`[CAPTURE] Saved screenshot: ${screenshotPath}`);
    }
    
    // Save DOM if provided
    if (dom) {
      const domPath = path.join(stepDir, 'dom.html');
      fs.writeFileSync(domPath, dom);
      console.log(`[CAPTURE] Saved DOM: ${domPath}`);
    }
    
    // Save metadata
    const meta = {
      label,
      step,
      timestamp: new Date().toISOString(),
      runId,
    };
    const metaPath = path.join(stepDir, 'meta.json');
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    console.log(`[CAPTURE] Saved meta: ${metaPath}`);
    
    return NextResponse.json({ 
      success: true, 
      path: stepDir,
      step,
      label
    });
  } catch (error: any) {
    console.error('Error saving capture:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to save capture' },
      { status: 500 }
    );
  }
}

