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
  { params }: { params: Promise<{ runId: string; path: string[] }> }
) {
  try {
    const resolvedParams = await params;
    const { runId, path: filePath } = resolvedParams;
    const filePathStr = Array.isArray(filePath) ? filePath.join('/') : filePath;
    
    const fullPath = path.join(getDataDir(), runId, filePathStr);
    
    // Security check: ensure path is within data directory
    const dataDir = getDataDir();
    const resolvedPath = path.resolve(fullPath);
    const resolvedDataDir = path.resolve(dataDir);
    
    if (!resolvedPath.startsWith(resolvedDataDir)) {
      return NextResponse.json({ error: 'Invalid path' }, { status: 400 });
    }
    
    if (!fs.existsSync(fullPath)) {
      // Return 404 without logging as error - this is expected when files don't exist yet
      return NextResponse.json({ error: 'File not found' }, { status: 404 });
    }
    
    const stats = fs.statSync(fullPath);
    if (!stats.isFile()) {
      return NextResponse.json({ error: 'Not a file' }, { status: 400 });
    }
    
    // Read file
    const fileBuffer = fs.readFileSync(fullPath);
    
    // Determine content type
    const ext = path.extname(fullPath).toLowerCase();
    let contentType = 'application/octet-stream';
    
    if (ext === '.png') {
      contentType = 'image/png';
    } else if (ext === '.jpg' || ext === '.jpeg') {
      contentType = 'image/jpeg';
    } else if (ext === '.html') {
      contentType = 'text/html';
    } else if (ext === '.json') {
      contentType = 'application/json';
    }
    
    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch (error: any) {
    console.error('Error serving capture file:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to serve file' },
      { status: 500 }
    );
  }
}

