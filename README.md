# TextFlow — Async AI Text Analysis Pipeline

A full-stack application demonstrating async multi-stage background job processing.
Users submit text → it moves through 4 AI-powered stages in the background → results appear in real time.

---

## What It Does

```
User submits text
      ↓
  [queued]  →  Entry stored in Redis, worker notified
      ↓
  [extracting_keywords]  →  Claude AI identifies 5–8 key topics
      ↓
  [analyzing_sentiment]  →  Claude AI scores tone (Positive/Negative/Neutral/Mixed)
      ↓
  [generating_summary]   →  Claude AI writes a 2–4 sentence summary
      ↓
  [completed]  →  Full results visible in the UI
```

---

## Architecture

```
┌──────────────┐     POST /api/jobs      ┌─────────────────────┐
│   Browser    │ ──────────────────────▶ │   Next.js API        │
│  (polls 2.5s)│ ◀────────────────────── │   App Router         │
└──────────────┘     GET /api/jobs       └──────────┬──────────┘
                                                    │ read/write
                         ┌──────────────────────────▼──────────┐
                         │          Upstash Redis               │
                         │  job:{id}      → JSON job state      │
                         │  jobs:all      → list of IDs         │
                         │  lock:job:{id} → distributed lock    │
                         └──────────────────────────▲──────────┘
                                                    │ process each stage
                         ┌──────────────────────────┴──────────┐
                         │       Worker  /api/worker            │
                         │  • Vercel Cron  (every 1 min)        │
                         │  • On job creation (immediate)       │
                         │  • Browser poll  (every 4s)          │
                         └──────────────────────────────────────┘
                                          │
                                          ▼ real AI calls
                         ┌────────────────────────────────────  ┐
                         │       Claude API (Haiku)             │
                         │  • Extract keywords  (stage 2)       │
                         │  • Analyse sentiment (stage 3)       │
                         │  • Generate summary  (stage 4)       │
                         └──────────────────────────────────────┘
```

**Stack:** Next.js 14 · TypeScript · Upstash Redis · Anthropic Claude API · Vercel

---

## Concurrency & Consistency

| Concern | Solution |
|---|---|
| Two workers processing same job | Redis `SET NX EX` distributed lock — only one worker wins |
| Worker crashes mid-job | Lock TTL (120s) auto-expires, job retried on next tick |
| Partial write on job create | Redis pipeline — key set + list push in single atomic batch |
| Double-triggering worker | Each stage transition is idempotent; completed jobs ignored |

---

## Setup — Local Development

### Prerequisites
- Node.js 18+
- [Upstash](https://console.upstash.com) account (free tier)
- [Anthropic API key](https://console.anthropic.com)

Pratichi Ghosh
