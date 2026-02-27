import { Redis } from '@upstash/redis';

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

if (!url || !token) {
  console.error(
    '\n❌ MISSING REDIS CREDENTIALS\n' +
    'Create a file called .env.local in your project root with:\n\n' +
    '  UPSTASH_REDIS_REST_URL=https://your-db.upstash.io\n' +
    '  UPSTASH_REDIS_REST_TOKEN=your_token_here\n\n' +
    'Get these from: https://console.upstash.com\n'
  );
  throw new Error(
    'Missing UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN — check your .env.local file'
  );
}

export const redis = new Redis({ url, token });
