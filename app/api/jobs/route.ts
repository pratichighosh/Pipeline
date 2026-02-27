import { NextResponse } from 'next/server';
import { createTextJob, createVideoJob, getAllJobs } from '@/lib/jobs';

export async function GET() {
  try {
    const jobs = await getAllJobs();
    return NextResponse.json(jobs);
  } catch (err) {
    console.error('GET /api/jobs error:', err);
    return NextResponse.json({ error: 'Failed to fetch jobs' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { type } = body;

    if (type === 'video') {
      const { title, fileName, fileSize, duration, format } = body;
      if (!title?.trim()) return NextResponse.json({ error: 'Title required' }, { status: 400 });
      if (!fileName)       return NextResponse.json({ error: 'File name required' }, { status: 400 });
      const job = await createVideoJob(
        title.trim(), fileName, fileSize ?? 0, duration ?? 'unknown', format ?? 'unknown',
      );
      kickWorker();
      return NextResponse.json(job, { status: 201 });
    }

    // default: text
    const { title, content } = body;
    if (!title?.trim())                   return NextResponse.json({ error: 'Title required' }, { status: 400 });
    if (!content?.trim() || content.trim().length < 20)
      return NextResponse.json({ error: 'Provide at least 20 characters of text' }, { status: 400 });
    const job = await createTextJob(title.trim(), content.trim());
    kickWorker();
    return NextResponse.json(job, { status: 201 });
  } catch (err) {
    console.error('POST /api/jobs error:', err);
    return NextResponse.json({ error: 'Failed to create entry' }, { status: 500 });
  }
}

function kickWorker() {
  const base = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000';
  fetch(`${base}/api/worker`, { method: 'POST' }).catch(() => {});
}
