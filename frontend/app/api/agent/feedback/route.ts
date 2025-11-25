import { NextRequest, NextResponse } from 'next/server';

// In-memory store for human feedback (shared with main agent route)
// In a real app, this would be in a database or shared state
const feedbackStore: Map<string, string[]> = new Map();

// Get pending feedback for a run
export function getPendingFeedback(runId: string): string | null {
  const feedbacks = feedbackStore.get(runId);
  if (feedbacks && feedbacks.length > 0) {
    // Return and remove the first feedback (FIFO)
    return feedbacks.shift() || null;
  }
  return null;
}

// Check if there's pending feedback
export function hasPendingFeedback(runId: string): boolean {
  const feedbacks = feedbackStore.get(runId);
  return feedbacks !== undefined && feedbacks.length > 0;
}

// POST: Submit human feedback
export async function POST(request: NextRequest) {
  try {
    const { runId, feedback } = await request.json();
    
    if (!runId) {
      return NextResponse.json({ error: 'runId is required' }, { status: 400 });
    }
    
    if (!feedback) {
      return NextResponse.json({ error: 'feedback is required' }, { status: 400 });
    }
    
    console.log(`[HITL] Received feedback for run ${runId}:`, feedback);
    
    // Store the feedback
    if (!feedbackStore.has(runId)) {
      feedbackStore.set(runId, []);
    }
    feedbackStore.get(runId)!.push(feedback);
    
    return NextResponse.json({ 
      success: true, 
      message: 'Feedback received. The agent will incorporate it in the next action.' 
    });
    
  } catch (error) {
    console.error('[HITL] Error processing feedback:', error);
    return NextResponse.json({ 
      success: false, 
      error: String(error) 
    }, { status: 500 });
  }
}

// GET: Check for pending feedback
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const runId = searchParams.get('runId');
  
  if (!runId) {
    return NextResponse.json({ error: 'runId required' }, { status: 400 });
  }
  
  const feedback = getPendingFeedback(runId);
  
  return NextResponse.json({
    hasFeedback: feedback !== null,
    feedback: feedback,
  });
}

// Export the store for use in other modules
export { feedbackStore };

