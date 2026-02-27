import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { getActiveJobs, updateJob, acquireLock, releaseLock, Job } from '@/lib/jobs';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

function ts() { return new Date().toISOString().replace('T', ' ').substring(0, 19); }
function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

// ─── TEXT STAGE PROCESSORS ────────────────────────────────────────────────────

async function textExtractKeywords(job: Job): Promise<Partial<Job>> {
  const msg = await client.messages.create({
    model: 'claude-haiku-4-5-20251001', max_tokens: 256,
    messages: [{ role: 'user', content: `Extract 5–8 key topics from this text. Return ONLY a JSON array of short strings.\n\nText:\n${job.content}` }],
  });
  const raw = (msg.content[0] as { text: string }).text.trim().replace(/```json|```/g, '').trim();
  const keywords: string[] = JSON.parse(raw);
  return {
    status: 'analyzing_sentiment', progress: 40, keywords,
    logs: [...job.logs, `[${ts()}] Keywords extracted: ${keywords.slice(0, 3).join(', ')}…`],
  };
}

async function textAnalyzeSentiment(job: Job): Promise<Partial<Job>> {
  const msg = await client.messages.create({
    model: 'claude-haiku-4-5-20251001', max_tokens: 256,
    messages: [{ role: 'user', content: `Analyse sentiment. Return ONLY JSON with keys: "label" (Positive/Negative/Neutral/Mixed), "score" (0–1), "explanation" (one sentence).\n\nText:\n${job.content}` }],
  });
  const raw = (msg.content[0] as { text: string }).text.trim().replace(/```json|```/g, '').trim();
  const sentiment = JSON.parse(raw);
  return {
    status: 'generating_summary', progress: 70, sentiment,
    logs: [...job.logs, `[${ts()}] Sentiment: ${sentiment.label} (${Math.round(sentiment.score * 100)}% confidence)`],
  };
}

async function textGenerateSummary(job: Job): Promise<Partial<Job>> {
  const msg = await client.messages.create({
    model: 'claude-haiku-4-5-20251001', max_tokens: 512,
    messages: [{ role: 'user', content: `Write a concise 2–4 sentence summary of this text.\n\nText:\n${job.content}` }],
  });
  const summary = (msg.content[0] as { text: string }).text.trim();
  return {
    status: 'completed', progress: 100, summary,
    logs: [...job.logs, `[${ts()}] Summary generated — pipeline complete ✓`],
  };
}

// ─── VIDEO STAGE PROCESSORS ───────────────────────────────────────────────────
// Simulated stages with realistic delays — mirrors how a real transcoding service works

async function videoValidate(job: Job): Promise<Partial<Job>> {
  await sleep(2000);
  const resolutions = ['1920×1080', '1280×720', '3840×2160', '1080×1920'];
  const resolution = resolutions[Math.floor(Math.random() * resolutions.length)];
  return {
    status: 'transcoding', progress: 20, resolution,
    logs: [...job.logs, `[${ts()}] File validated — detected ${resolution}, ${job.format?.toUpperCase()} container, codec: H.264`],
  };
}

async function videoTranscode(job: Job): Promise<Partial<Job>> {
  await sleep(3500);
  return {
    status: 'generating_thumbnail', progress: 65,
    logs: [
      ...job.logs,
      `[${ts()}] Transcode started — H.264 → H.265 (HEVC)`,
      `[${ts()}] Transcoding complete — 42% smaller file size`,
    ],
  };
}

async function videoGenerateThumbnail(job: Job): Promise<Partial<Job>> {
  await sleep(1500);
  // Use a placeholder thumbnail based on job id colour
  const colors = ['3b82f6','f59e0b','10b981','8b5cf6','ef4444','06b6d4'];
  const color = colors[parseInt(job.id.slice(-1), 36) % colors.length];
  const outputUrl = `https://example.com/output/${job.id}.mp4`;
  const thumbnail = `https://via.placeholder.com/320x180/${color}/ffffff?text=${encodeURIComponent(job.title.slice(0,12))}`;
  return {
    status: 'ready', progress: 100, outputUrl, thumbnail,
    logs: [
      ...job.logs,
      `[${ts()}] Thumbnail generated at 00:00:03`,
      `[${ts()}] Video ready — output: ${outputUrl}`,
    ],
  };
}

// ─── STAGE ROUTER ─────────────────────────────────────────────────────────────

async function processJob(job: Job) {
  try {
    let updates: Partial<Job> | undefined;

    if (job.type === 'text') {
      if (job.status === 'queued') {
        await updateJob(job.id, {
          status: 'extracting_keywords', progress: 15,
          logs: [...job.logs, `[${ts()}] Worker acquired job — starting keyword extraction`],
        });
        return;
      }
      if (job.status === 'extracting_keywords')   updates = await textExtractKeywords(job);
      else if (job.status === 'analyzing_sentiment') updates = await textAnalyzeSentiment(job);
      else if (job.status === 'generating_summary')  updates = await textGenerateSummary(job);

    } else if (job.type === 'video') {
      if (job.status === 'uploaded') {
        await updateJob(job.id, {
          status: 'validating', progress: 10,
          logs: [...job.logs, `[${ts()}] Worker acquired job — validating video file`],
        });
        return;
      }
      if (job.status === 'validating')              updates = await videoValidate(job);
      else if (job.status === 'transcoding')         updates = await videoTranscode(job);
      else if (job.status === 'generating_thumbnail') updates = await videoGenerateThumbnail(job);
    }

    if (updates) await updateJob(job.id, updates);

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await updateJob(job.id, {
      status: 'failed', error: msg,
      logs: [...job.logs, `[${ts()}] ERROR in stage "${job.status}": ${msg.slice(0, 140)}`],
    });
  }
}

// ─── WORKER RUNNER ────────────────────────────────────────────────────────────

async function runWorker() {
  const jobs = await getActiveJobs();
  if (!jobs.length) return { processed: 0, skipped: 0 };
  let processed = 0, skipped = 0;
  await Promise.all(jobs.map(async (job) => {
    const locked = await acquireLock(job.id);
    if (!locked) { skipped++; return; }
    try { await processJob(job); processed++; }
    finally { await releaseLock(job.id); }
  }));
  return { processed, skipped };
}

export async function POST() {
  try {
    const result = await runWorker();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error('Worker error:', err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
export async function GET() { return POST(); }
