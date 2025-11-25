import { NextRequest, NextResponse } from 'next/server';
import { chromium } from 'playwright';
import { sessions } from '@/lib/browser-sessions';

export async function POST(request: NextRequest) {
  try {
    const { runId } = await request.json();
    
    if (!runId) {
      return NextResponse.json({ error: 'runId is required' }, { status: 400 });
    }

    // Launch browser
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    
    // Generate session ID
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Store session
    sessions.set(sessionId, { browser, page, runId });
    
    return NextResponse.json({ sessionId });
  } catch (error) {
    console.error('Error creating browser session:', error);
    return NextResponse.json(
      { error: 'Failed to create browser session' },
      { status: 500 }
    );
  }
}

