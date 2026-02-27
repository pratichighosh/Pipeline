import { redis } from './redis';
import { nanoid } from 'nanoid';

export { redis };

export type JobType = 'text' | 'video';

export type TextStatus =
  | 'queued'
  | 'extracting_keywords'
  | 'analyzing_sentiment'
  | 'generating_summary'
  | 'completed'
  | 'failed';

export type VideoStatus =
  | 'uploaded'
  | 'validating'
  | 'transcoding'
  | 'generating_thumbnail'
  | 'ready'
  | 'failed';

export type JobStatus = TextStatus | VideoStatus;

export interface Job {
  id: string;
  type: JobType;
  title: string;
  // text job fields
  content?: string;
  keywords?: string[];
  sentiment?: { label: string; score: number; explanation: string };
  summary?: string;
  // video job fields
  fileName?: string;
  fileSize?: number;
  fileSizeMB?: string;
  duration?: string;
  format?: string;
  resolution?: string;
  outputUrl?: string;
  thumbnail?: string;
  // common
  status: JobStatus;
  progress: number;
  createdAt: number;
  updatedAt: number;
  logs: string[];
  error?: string;
}

const JOB_PREFIX  = 'job:';
const JOBS_LIST   = 'jobs:all';
const LOCK_PREFIX = 'lock:job:';

function ts() {
  return new Date().toISOString().replace('T', ' ').substring(0, 19);
}


export async function createTextJob(title: string, content: string): Promise<Job> {
  const id = nanoid(10);
  const job: Job = {
    id, type: 'text', title, content,
    status: 'queued', progress: 0,
    createdAt: Date.now(), updatedAt: Date.now(),
    logs: [`[${ts()}] Text entry #${id} queued for AI analysis`],
  };
  const pipe = redis.pipeline();
  pipe.set(`${JOB_PREFIX}${id}`, JSON.stringify(job));
  pipe.lpush(JOBS_LIST, id);
  await pipe.exec();
  return job;
}

export async function createVideoJob(
  title: string,
  fileName: string,
  fileSize: number,
  duration: string,
  format: string,
): Promise<Job> {
  const id = nanoid(10);
  const fileSizeMB = (fileSize / (1024 * 1024)).toFixed(2);
  const job: Job = {
    id, type: 'video', title, fileName, fileSize, fileSizeMB, duration, format,
    resolution: 'detecting…',
    status: 'uploaded', progress: 0,
    createdAt: Date.now(), updatedAt: Date.now(),
    logs: [`[${ts()}] Video "${fileName}" (${fileSizeMB} MB) received and queued`],
  };
  const pipe = redis.pipeline();
  pipe.set(`${JOB_PREFIX}${id}`, JSON.stringify(job));
  pipe.lpush(JOBS_LIST, id);
  await pipe.exec();
  return job;
}

export async function getJob(id: string): Promise<Job | null> {
  const raw = await redis.get(`${JOB_PREFIX}${id}`);
  if (!raw) return null;
  return typeof raw === 'string' ? JSON.parse(raw) : (raw as Job);
}

export async function updateJob(id: string, updates: Partial<Job>): Promise<Job | null> {
  const job = await getJob(id);
  if (!job) return null;
  const updated: Job = { ...job, ...updates, updatedAt: Date.now() };
  await redis.set(`${JOB_PREFIX}${id}`, JSON.stringify(updated));
  return updated;
}

export async function getAllJobs(): Promise<Job[]> {
  const ids = await redis.lrange(JOBS_LIST, 0, 99);
  if (!ids.length) return [];
  const jobs = await Promise.all(ids.map(id => getJob(id as string)));
  return (jobs.filter(Boolean) as Job[]).sort((a, b) => b.createdAt - a.createdAt);
}

export async function getActiveJobs(): Promise<Job[]> {
  const all = await getAllJobs();
  return all.filter(j =>
    ['queued','extracting_keywords','analyzing_sentiment','generating_summary',
     'uploaded','validating','transcoding','generating_thumbnail'].includes(j.status)
  );
}


export async function acquireLock(jobId: string, ttl = 120): Promise<boolean> {
  const result = await redis.set(`${LOCK_PREFIX}${jobId}`, '1', { nx: true, ex: ttl });
  return result === 'OK';
}

export async function releaseLock(jobId: string): Promise<void> {
  await redis.del(`${LOCK_PREFIX}${jobId}`);
}
