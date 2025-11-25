import { NextRequest, NextResponse } from 'next/server';

// In-memory pause state storage (per run)
const pauseState = new Map<string, boolean>();

export async function POST(request: NextRequest) {
  try {
    const { runId, paused } = await request.json();
    
    if (!runId) {
      return NextResponse.json({ error: 'runId is required' }, { status: 400 });
    }
    
    pauseState.set(runId, paused);
    console.log(`[PAUSE API] Run ${runId} pause state set to: ${paused}`);
    
    return NextResponse.json({ 
      success: true,
      runId,
      paused
    });
  } catch (error) {
    console.error('[PAUSE API] Error:', error);
    return NextResponse.json(
      { error: 'Failed to update pause state' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const runId = searchParams.get('runId');
    
    if (!runId) {
      return NextResponse.json({ error: 'runId is required' }, { status: 400 });
    }
    
    const paused = pauseState.get(runId) ?? false;
    
    return NextResponse.json({ 
      runId,
      paused
    });
  } catch (error) {
    console.error('[PAUSE API] Error:', error);
    return NextResponse.json(
      { error: 'Failed to get pause state' },
      { status: 500 }
    );
  }
}

// Clean up old pause states
export function cleanupPauseState(runId: string) {
  pauseState.delete(runId);
}

