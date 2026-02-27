'use client';

import { useEffect, useCallback, useState, useRef } from 'react';


type JobType   = 'text' | 'video';
type JobStatus = string;

interface Job {
  id: string;
  type: JobType;
  title: string;
  status: JobStatus;
  progress: number;
  createdAt: number;
  logs: string[];
  content?: string;
  keywords?: string[];
  sentiment?: { label: string; score: number; explanation: string };
  summary?: string;
  fileName?: string;
  fileSizeMB?: string;
  fileSize?: number;
  duration?: string;
  format?: string;
  resolution?: string;
  outputUrl?: string;
  error?: string;
}

// ── Config ───────────────────────────────────────────────────────────────────
const TEXT_STAGES = [
  { key: 'queued',              label: 'Queued',    color: '#6b7280' },
  { key: 'extracting_keywords', label: 'Keywords',  color: '#3b82f6' },
  { key: 'analyzing_sentiment', label: 'Sentiment', color: '#f59e0b' },
  { key: 'generating_summary',  label: 'Summary',   color: '#8b5cf6' },
  { key: 'completed',           label: 'Done',      color: '#10b981' },
];
const VIDEO_STAGES = [
  { key: 'uploaded',              label: 'Uploaded',   color: '#6b7280' },
  { key: 'validating',            label: 'Validating', color: '#3b82f6' },
  { key: 'transcoding',           label: 'Transcode',  color: '#f59e0b' },
  { key: 'generating_thumbnail',  label: 'Thumbnail',  color: '#8b5cf6' },
  { key: 'ready',                 label: 'Ready',      color: '#10b981' },
];
const SENTIMENT_COLORS: Record<string,string> = {
  Positive:'#10b981', Negative:'#ef4444', Neutral:'#6b7280', Mixed:'#f59e0b',
};
const TEXT_PLACEHOLDERS = [
  'The new product launch exceeded expectations with record-breaking sales and overwhelmingly positive customer feedback.',
  'Climate change poses significant risks to global food security, biodiversity, and coastal communities worldwide.',
  'After months of negotiations, both parties reached a compromise that left many stakeholders cautiously optimistic.',
];
const ACCEPTED_VIDEO = 'video/mp4,video/webm,video/ogg,video/quicktime,video/x-msvideo,.mp4,.webm,.mov,.avi,.mkv';

function getStages(t: JobType) { return t === 'video' ? VIDEO_STAGES : TEXT_STAGES; }
function getColor(t: JobType, s: JobStatus) { return getStages(t).find(x=>x.key===s)?.color ?? '#6b7280'; }
function isActive(s: JobStatus) { return !['completed','ready','failed'].includes(s); }
function isFinished(s: JobStatus) { return ['completed','ready'].includes(s); }

function statusMsg(t: JobType, s: JobStatus) {
  const textMap: Record<string,string> = {
    queued:'Waiting for background worker…',
    extracting_keywords:'Claude AI is extracting key topics…',
    analyzing_sentiment:'Claude AI is analysing tone & emotion…',
    generating_summary:'Claude AI is writing a summary…',
    completed:'Done! Click to expand and see results.',
    failed:'Failed. Click to expand and see the error.',
  };
  const videoMap: Record<string,string> = {
    uploaded:'Video received, waiting for worker…',
    validating:'Checking codec, resolution & file integrity…',
    transcoding:'Re-encoding to H.265 for optimised output…',
    generating_thumbnail:'Extracting thumbnail & finalising output…',
    ready:'Done! Click to expand and view output details.',
    failed:'Failed. Click to expand and see the error.',
  };
  return (t==='video' ? videoMap : textMap)[s] ?? s;
}

function fmtBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b/1024).toFixed(1)} KB`;
  return `${(b/1048576).toFixed(2)} MB`;
}

function useElapsed(ts: number) {
  const [d, setD] = useState('just now');
  useEffect(() => {
    function upd() {
      const s = Math.floor((Date.now()-ts)/1000);
      setD(s<60?`${s}s ago`:s<3600?`${Math.floor(s/60)}m ago`:`${Math.floor(s/3600)}h ago`);
    }
    upd();
    const t = setInterval(upd,1000);
    return ()=>clearInterval(t);
  }, [ts]);
  return d;
}

function ProgressRing({ progress, color }: { progress: number; color: string }) {
  const r=20, circ=2*Math.PI*r;
  return (
    <svg width="52" height="52" style={{ transform:'rotate(-90deg)', flexShrink:0 }}>
      <circle cx="26" cy="26" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="4"/>
      <circle cx="26" cy="26" r={r} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round"
        strokeDasharray={circ} strokeDashoffset={circ-(progress/100)*circ}
        style={{ transition:'stroke-dashoffset 0.8s ease', filter:`drop-shadow(0 0 4px ${color}88)` }}/>
      <text x="26" y="26" textAnchor="middle" dominantBaseline="central"
        style={{ transform:'rotate(90deg)', transformOrigin:'26px 26px', fill:color, fontSize:10, fontFamily:'Space Mono,monospace', fontWeight:700 }}>
        {progress}%
      </text>
    </svg>
  );
}

function StageBar({ type, status }: { type: JobType; status: JobStatus }) {
  const stages = getStages(type);
  const idx = stages.findIndex(s=>s.key===status);
  if (status==='failed') return <div style={{ fontSize:10, color:'#ef4444', fontFamily:'Space Mono,monospace' }}>✗ FAILED</div>;
  return (
    <div style={{ display:'flex', alignItems:'center' }}>
      {stages.map((stage,i)=>{
        const done=idx>i, active=idx===i;
        return (
          <div key={stage.key} style={{ display:'flex', alignItems:'center', flex:i<stages.length-1?1:'none' }}>
            <div title={stage.label} style={{
              width:20, height:20, borderRadius:'50%', flexShrink:0,
              border:`2px solid ${done||active?stage.color:'rgba(255,255,255,0.1)'}`,
              background:done?stage.color:active?`${stage.color}22`:'transparent',
              display:'flex', alignItems:'center', justifyContent:'center',
              fontSize:8, fontFamily:'Space Mono,monospace', fontWeight:700,
              color:done?'#000':active?stage.color:'rgba(255,255,255,0.2)',
              boxShadow:active?`0 0 8px ${stage.color}70`:'none',
              transition:'all 0.4s',
            }}>{done?'✓':i+1}</div>
            {i<stages.length-1&&<div style={{ flex:1, height:2, background:done?`linear-gradient(90deg,${stages[i].color},${stages[i+1].color})`:'rgba(255,255,255,0.07)', transition:'background 0.5s' }}/>}
          </div>
        );
      })}
    </div>
  );
}

function JobCard({ job, expanded, onToggle, onDelete }: {
  job: Job; expanded: boolean; onToggle: ()=>void; onDelete: ()=>void;
}) {
  const color  = getColor(job.type, job.status);
  const active = isActive(job.status);
  const done   = isFinished(job.status);
  const elapsed = useElapsed(job.createdAt);

  return (
    <div className="job-card" style={{
      background:'var(--surface)', borderRadius:14,
      border:`1px solid ${active?color+'40':done?'rgba(255,255,255,0.08)':'var(--border)'}`,
      boxShadow:active?`0 0 20px ${color}0e`:'none',
      overflow:'hidden', transition:'border-color 0.4s, box-shadow 0.4s',
    }}>
      {/* Colour strip at top */}
      <div style={{ height:3, background:job.type==='video'
        ?`linear-gradient(90deg,#f59e0b,#8b5cf6)`
        :`linear-gradient(90deg,#3b82f6,#10b981)` }}/>

      {/* Header */}
      <div onClick={onToggle} style={{ padding:'12px 14px', cursor:'pointer', display:'flex', alignItems:'center', gap:12 }}>
        <ProgressRing progress={job.progress} color={color}/>
        <div style={{ flex:1, minWidth:0 }}>
          {/* Title row */}
          <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:3 }}>
            <span style={{
              fontSize:9, fontFamily:'Space Mono,monospace', fontWeight:700,
              padding:'2px 6px', borderRadius:3, flexShrink:0,
              background:job.type==='video'?'rgba(245,158,11,0.15)':'rgba(59,130,246,0.15)',
              color:job.type==='video'?'#f59e0b':'#3b82f6',
              border:`1px solid ${job.type==='video'?'rgba(245,158,11,0.3)':'rgba(59,130,246,0.3)'}`,
            }}>{job.type==='video'?'VIDEO':'TEXT'}</span>
            {active&&<span style={{ width:6, height:6, borderRadius:'50%', flexShrink:0, background:color, boxShadow:`0 0 5px ${color}`, animation:'pulseGlow 1.4s ease-in-out infinite', display:'inline-block' }}/>}
            <span style={{ fontSize:14, fontWeight:700, color:'var(--text)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{job.title}</span>
          </div>
          {/* Status message */}
          <div style={{ fontSize:11, color:active?color:'var(--muted)', marginBottom:6 }}>
            {statusMsg(job.type, job.status)}
          </div>
          <StageBar type={job.type} status={job.status}/>
        </div>

        {/* Right meta */}
        <div style={{ textAlign:'right', flexShrink:0, display:'flex', flexDirection:'column', gap:3, alignItems:'flex-end' }}>
          <span style={{
            fontSize:9, fontFamily:'Space Mono,monospace', fontWeight:700,
            color, background:`${color}18`, border:`1px solid ${color}35`,
            padding:'2px 7px', borderRadius:4, whiteSpace:'nowrap',
          }}>{(getStages(job.type).find(s=>s.key===job.status)?.label??job.status).toUpperCase()}</span>
          <span style={{ fontSize:10, color:'var(--muted)', fontFamily:'Space Mono,monospace' }}>{elapsed}</span>
          {/* Delete button — only on finished/failed */}
          {(done||job.status==='failed') && (
            <button className="btn-delete" onClick={e=>{e.stopPropagation();onDelete();}}>
              ✕ delete
            </button>
          )}
          {!done&&job.status!=='failed'&&<span style={{ fontSize:10, color:'var(--muted)' }}>{expanded?'▲':'▼'}</span>}
        </div>
      </div>

      {/* Expanded panel */}
      {expanded&&(
        <div onClick={e=>e.stopPropagation()} style={{ borderTop:'1px solid var(--border)', padding:14, background:'var(--surface2)', display:'flex', flexDirection:'column', gap:12 }}>

          {/* Error */}
          {job.status==='failed'&&job.error&&(
            <div style={{ background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.3)', borderRadius:8, padding:12 }}>
              <div className="label-sm" style={{ color:'#ef4444', marginBottom:4 }}>ERROR</div>
              <div style={{ fontSize:12, color:'#ef4444', fontFamily:'Space Mono,monospace' }}>{job.error}</div>
            </div>
          )}

          {/* ── VIDEO results ── */}
          {job.type==='video'&&(
            <>
              {/* Thumbnail mockup */}
              <div>
                <div className="label-sm" style={{ marginBottom:6 }}>{job.status==='ready'?'VIDEO OUTPUT':'FILE INFO'}</div>
                <div style={{ width:'100%', aspectRatio:'16/9', borderRadius:8, background:`linear-gradient(135deg,${color}18,${color}06)`, border:`1px solid ${color}30`, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:8 }}>
                  <div style={{ width:44, height:44, borderRadius:'50%', background:`${color}22`, border:`2px solid ${color}55`, display:'flex', alignItems:'center', justifyContent:'center', fontSize:18, color }}>▶</div>
                  <div style={{ fontSize:11, color, fontFamily:'Space Mono,monospace', padding:'0 12px', textAlign:'center', maxWidth:'100%', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{job.fileName}</div>
                </div>
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                {[['File',job.fileName??'—'],['Size',job.fileSizeMB?`${job.fileSizeMB} MB`:'—'],['Duration',job.duration??'—'],['Resolution',job.resolution??'detecting…'],['Format',(job.format??'—').toUpperCase()],['Output',job.status==='ready'?'✓ Ready':'pending']].map(([k,v])=>(
                  <div key={k} style={{ background:'rgba(255,255,255,0.03)', border:'1px solid var(--border)', borderRadius:6, padding:'7px 10px' }}>
                    <div style={{ fontSize:9, color:'var(--muted)', fontFamily:'Space Mono,monospace', marginBottom:2 }}>{k}</div>
                    <div style={{ fontSize:11, color:'var(--text)', fontWeight:700, fontFamily:'Space Mono,monospace', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{v}</div>
                  </div>
                ))}
              </div>
              {job.status==='ready'&&job.outputUrl&&(
                <div style={{ padding:'8px 12px', background:'rgba(16,185,129,0.08)', border:'1px solid rgba(16,185,129,0.25)', borderRadius:6 }}>
                  <div className="label-sm" style={{ marginBottom:3 }}>OUTPUT URL</div>
                  <div style={{ fontSize:11, color:'#10b981', fontFamily:'Space Mono,monospace', wordBreak:'break-all' }}>{job.outputUrl}</div>
                </div>
              )}
            </>
          )}

          {/* ── TEXT results ── */}
          {job.type==='text'&&(
            <>
              {job.content&&(
                <div>
                  <div className="label-sm" style={{ marginBottom:5 }}>ORIGINAL TEXT</div>
                  <div style={{ fontSize:12, color:'var(--muted)', lineHeight:1.6, background:'rgba(255,255,255,0.03)', border:'1px solid var(--border)', borderRadius:6, padding:'8px 12px', maxHeight:72, overflowY:'auto' }}>{job.content}</div>
                </div>
              )}
              {job.keywords&&job.keywords.length>0&&(
                <div>
                  <div className="label-sm" style={{ marginBottom:5 }}>KEYWORDS</div>
                  <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
                    {job.keywords.map((kw,i)=>(
                      <span key={i} style={{ fontSize:11, padding:'3px 10px', background:'rgba(59,130,246,0.12)', border:'1px solid rgba(59,130,246,0.3)', borderRadius:20, color:'#3b82f6', fontFamily:'Space Mono,monospace' }}>{kw}</span>
                    ))}
                  </div>
                </div>
              )}
              {job.sentiment&&(
                <div>
                  <div className="label-sm" style={{ marginBottom:5 }}>SENTIMENT</div>
                  <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
                    <span style={{ fontSize:13, fontWeight:700, padding:'4px 12px', flexShrink:0, background:`${SENTIMENT_COLORS[job.sentiment.label]||'#6b7280'}18`, border:`1px solid ${SENTIMENT_COLORS[job.sentiment.label]||'#6b7280'}40`, borderRadius:6, color:SENTIMENT_COLORS[job.sentiment.label]||'#6b7280', fontFamily:'Space Mono,monospace' }}>{job.sentiment.label}</span>
                    <div style={{ flex:1, minWidth:100 }}>
                      <div style={{ height:5, background:'rgba(255,255,255,0.08)', borderRadius:3, overflow:'hidden', marginBottom:4 }}>
                        <div style={{ height:'100%', width:`${job.sentiment.score*100}%`, background:SENTIMENT_COLORS[job.sentiment.label]||'#6b7280', borderRadius:3, transition:'width 0.8s ease' }}/>
                      </div>
                      <div style={{ fontSize:11, color:'var(--muted)', fontFamily:'Space Mono,monospace' }}>{Math.round(job.sentiment.score*100)}% confidence — {job.sentiment.explanation}</div>
                    </div>
                  </div>
                </div>
              )}
              {job.summary&&(
                <div>
                  <div className="label-sm" style={{ marginBottom:5 }}>AI SUMMARY</div>
                  <p style={{ fontSize:13, color:'var(--text)', lineHeight:1.75, margin:0, background:'rgba(16,185,129,0.07)', border:'1px solid rgba(16,185,129,0.22)', borderRadius:8, padding:'10px 14px' }}>{job.summary}</p>
                </div>
              )}
            </>
          )}

          {/* Processing log */}
          <div>
            <div className="label-sm" style={{ marginBottom:5 }}>PROCESSING LOG</div>
            <div style={{ background:'#040405', borderRadius:8, padding:'10px 12px', fontFamily:'Space Mono,monospace', fontSize:11, lineHeight:1.9, maxHeight:140, overflowY:'auto', border:'1px solid var(--border)' }}>
              {job.logs.map((line,i)=>(
                <div key={i} style={{ color:i===job.logs.length-1?'#c8c8d8':'#2a2a3a' }}>{line}</div>
              ))}
              {active&&<div style={{ color:'#f59e0b', opacity:0.7 }}>{'> '}<span style={{ animation:'blink 1s step-end infinite' }}>█</span></div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function VideoForm({ onCreated }: { onCreated:(j:Job)=>void }) {
  const [title,setTitle]     = useState('');
  const [file,setFile]       = useState<File|null>(null);
  const [duration,setDuration] = useState('');
  const [dragOver,setDragOver] = useState(false);
  const [submitting,setSubmitting] = useState(false);
  const [error,setError]     = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function pickFile(f: File) {
    if (f.size > 500*1024*1024) { setError('Max 500 MB for demo'); return; }
    setError(''); setFile(f);
    const url = URL.createObjectURL(f);
    const v = document.createElement('video');
    v.preload='metadata';
    v.onloadedmetadata=()=>{
      const s=v.duration;
      setDuration(isFinite(s)?`${Math.floor(s/60)}:${Math.floor(s%60).toString().padStart(2,'0')}`:'unknown');
      URL.revokeObjectURL(url);
    };
    v.onerror=()=>{ setDuration('unknown'); URL.revokeObjectURL(url); };
    v.src=url;
    if(!title) setTitle(f.name.replace(/\.[^.]+$/,'').replace(/[-_]/g,' '));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file||!title.trim()) return;
    setSubmitting(true); setError('');
    try {
      const ext = file.name.split('.').pop()?.toLowerCase()?? 'mp4';
      const res = await fetch('/api/jobs',{
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ type:'video', title:title.trim(), fileName:file.name, fileSize:file.size, duration:duration||'unknown', format:ext }),
      });
      const job = await res.json();
      if (!res.ok) throw new Error(job.error);
      onCreated(job); setTitle(''); setFile(null); setDuration('');
    } catch(err:unknown){ setError(err instanceof Error?err.message:'Failed'); }
    finally{ setSubmitting(false); }
  }

  const dzClass = `drop-zone${dragOver?' drag-over':file?' has-file':''}`;

  return (
    <form onSubmit={handleSubmit} style={{ display:'flex', flexDirection:'column', gap:14 }}>
      <div>
        <label className="label-sm" style={{ display:'block', marginBottom:7 }}>VIDEO TITLE *</label>
        <input className="field-input" value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Product Demo Reel" required/>
      </div>
      <div>
        <label className="label-sm" style={{ display:'block', marginBottom:7 }}>VIDEO FILE *</label>
        <div className={dzClass}
          onClick={()=>inputRef.current?.click()}
          onDragOver={e=>{e.preventDefault();setDragOver(true);}}
          onDragLeave={()=>setDragOver(false)}
          onDrop={e=>{e.preventDefault();setDragOver(false);const f=e.dataTransfer.files[0];if(f)pickFile(f);}}>
          {file?(
            <>
              <div style={{ fontSize:28, marginBottom:8 }}>🎬</div>
              <div style={{ fontSize:13, fontWeight:700, color:'#10b981', marginBottom:3 }}>{file.name}</div>
              <div style={{ fontSize:11, color:'var(--muted)', fontFamily:'Space Mono,monospace' }}>{fmtBytes(file.size)}{duration?` · ${duration}`:''}</div>
              <div style={{ fontSize:11, color:'var(--muted)', marginTop:6 }}>Click to change</div>
            </>
          ):(
            <>
              <div style={{ fontSize:32, marginBottom:10, opacity:0.35 }}>📹</div>
              <div style={{ fontSize:13, color:'var(--text)', fontWeight:600, marginBottom:4 }}>Drop video here or click to browse</div>
              <div style={{ fontSize:11, color:'var(--muted)' }}>MP4, MOV, AVI, WebM, MKV · Max 500 MB</div>
            </>
          )}
        </div>
        <input ref={inputRef} type="file" accept={ACCEPTED_VIDEO} style={{ display:'none' }}
          onChange={e=>{const f=e.target.files?.[0];if(f)pickFile(f);}}/>
      </div>
      {error&&<div style={{ fontSize:12, color:'#ef4444', fontFamily:'Space Mono,monospace', background:'rgba(239,68,68,0.1)', padding:'9px 12px', borderRadius:7 }}>✗ {error}</div>}
      <button type="submit" className="btn-submit" disabled={submitting||!file||!title.trim()}>
        {submitting?'UPLOADING…':'▶ UPLOAD & PROCESS VIDEO'}
      </button>
      <div style={{ paddingTop:14, borderTop:'1px solid var(--border)' }}>
        <div className="label-sm" style={{ marginBottom:10 }}>VIDEO PIPELINE</div>
        {[['📤','Uploaded','File metadata stored, status set'],['🔍','Validating','Codec, resolution & integrity check'],['⚙️','Transcoding','Re-encode to H.265, reduce file size'],['🖼️','Thumbnail','Extract frame at 3s mark'],['✅','Ready','Output URL available']].map(([ic,t,s])=>(
          <div key={String(t)} style={{ display:'flex', gap:10, marginBottom:8 }}>
            <span style={{ fontSize:14, flexShrink:0 }}>{ic}</span>
            <div><div style={{ fontSize:12, fontWeight:600, color:'var(--text)' }}>{t}</div><div style={{ fontSize:11, color:'var(--muted)' }}>{s}</div></div>
          </div>
        ))}
      </div>
    </form>
  );
}

function TextForm({ onCreated }: { onCreated:(j:Job)=>void }) {
  const [title,setTitle]   = useState('');
  const [content,setContent] = useState('');
  const [submitting,setSubmitting] = useState(false);
  const [error,setError]   = useState('');
  
  const [ph,setPh] = useState('');
  useEffect(()=>{ setPh(TEXT_PLACEHOLDERS[Math.floor(Math.random()*TEXT_PLACEHOLDERS.length)]); },[]);

  async function handleSubmit(e:React.FormEvent) {
    e.preventDefault();
    if (!title.trim()||content.trim().length<20) return;
    setSubmitting(true); setError('');
    try {
      const res = await fetch('/api/jobs',{
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ type:'text', title:title.trim(), content:content.trim() }),
      });
      const job = await res.json();
      if (!res.ok) throw new Error(job.error);
      onCreated(job); setTitle(''); setContent('');
    } catch(err:unknown){ setError(err instanceof Error?err.message:'Failed'); }
    finally{ setSubmitting(false); }
  }

  return (
    <form onSubmit={handleSubmit} style={{ display:'flex', flexDirection:'column', gap:14 }}>
      <div>
        <label className="label-sm" style={{ display:'block', marginBottom:7 }}>ENTRY TITLE *</label>
        <input className="field-input" value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Product Review Analysis" required/>
      </div>
      <div>
        <div style={{ display:'flex', justifyContent:'space-between', marginBottom:7 }}>
          <span className="label-sm" style={{ margin:0 }}>TEXT TO ANALYSE *</span>
          <span style={{ fontSize:10, fontFamily:'Space Mono,monospace', color:content.length>0&&content.length<20?'#ef4444':'var(--muted)' }}>{content.length} chars {content.length>=20?'✓':'(min 20)'}</span>
        </div>
        <textarea className="field-input" value={content} onChange={e=>setContent(e.target.value)}
          placeholder={ph||'Paste any text here — article, review, paragraph…'} required/>
        <div style={{ fontSize:11, color:'var(--muted)', marginTop:5 }}>Try a news article, product review, or any paragraph.</div>
      </div>
      {error&&<div style={{ fontSize:12, color:'#ef4444', fontFamily:'Space Mono,monospace', background:'rgba(239,68,68,0.1)', padding:'9px 12px', borderRadius:7 }}>✗ {error}</div>}
      <button type="submit" className="btn-submit" disabled={submitting||!title.trim()||content.trim().length<20}>
        {submitting?'SUBMITTING…':'▶ SUBMIT FOR AI ANALYSIS'}
      </button>
      <div style={{ paddingTop:14, borderTop:'1px solid var(--border)' }}>
        <div className="label-sm" style={{ marginBottom:10 }}>TEXT PIPELINE</div>
        {[['📥','Queued','Stored in Redis, awaiting worker'],['🔍','Keywords','Claude AI extracts key topics'],['🎭','Sentiment','Claude AI scores tone & emotion'],['✍️','Summary','Claude AI writes 2–4 sentence summary']].map(([ic,t,s])=>(
          <div key={String(t)} style={{ display:'flex', gap:10, marginBottom:8 }}>
            <span style={{ fontSize:14, flexShrink:0 }}>{ic}</span>
            <div><div style={{ fontSize:12, fontWeight:600, color:'var(--text)' }}>{t}</div><div style={{ fontSize:11, color:'var(--muted)' }}>{s}</div></div>
          </div>
        ))}
      </div>
    </form>
  );
}

function PipelineExplainer({ activeType }: { activeType: JobType }) {
  const textFlow = [
    { icon: '✍️', label: 'Submit Text',  desc: 'Paste any text',         color: '#6b7280', stage: 'entry' },
    { icon: '📥', label: 'Queued',       desc: 'Stored in Redis',         color: '#6b7280', stage: 'queued' },
    { icon: '🔍', label: 'Keywords',     desc: 'Claude extracts topics',  color: '#3b82f6', stage: 'extracting_keywords' },
    { icon: '🎭', label: 'Sentiment',    desc: 'Claude scores tone',      color: '#f59e0b', stage: 'analyzing_sentiment' },
    { icon: '✍️', label: 'Summary',      desc: 'Claude writes summary',   color: '#8b5cf6', stage: 'generating_summary' },
    { icon: '✅', label: 'Completed',    desc: 'Results ready to view',   color: '#10b981', stage: 'completed' },
  ];
  const videoFlow = [
    { icon: '📹', label: 'Upload Video', desc: 'Drop or browse file',     color: '#6b7280', stage: 'entry' },
    { icon: '📤', label: 'Uploaded',     desc: 'Stored in Redis',         color: '#6b7280', stage: 'uploaded' },
    { icon: '🔍', label: 'Validating',   desc: 'Check codec & resolution',color: '#3b82f6', stage: 'validating' },
    { icon: '⚙️', label: 'Transcoding',  desc: 'Re-encode to H.265',      color: '#f59e0b', stage: 'transcoding' },
    { icon: '🖼️', label: 'Thumbnail',   desc: 'Extract frame at 3s',     color: '#8b5cf6', stage: 'generating_thumbnail' },
    { icon: '✅', label: 'Ready',        desc: 'Output URL generated',    color: '#10b981', stage: 'ready' },
  ];

  const steps = activeType === 'video' ? videoFlow : textFlow;
  const accentColor = activeType === 'video' ? '#f59e0b' : '#3b82f6';

  return (
    <div style={{
      marginBottom: 20,
      background: 'var(--surface)',
      border: `1px solid ${accentColor}25`,
      borderRadius: 14,
      padding: '16px 20px',
      overflow: 'hidden',
    }}>
      {/* Title row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <span style={{
          fontSize: 10, fontFamily: 'Space Mono, monospace', fontWeight: 700,
          color: accentColor, letterSpacing: '.1em',
        }}>
          {activeType === 'video' ? '🎬 VIDEO PIPELINE' : '📝 TEXT PIPELINE'} — HOW IT WORKS
        </span>
        <div style={{ flex: 1, height: 1, background: `linear-gradient(90deg,${accentColor}40,transparent)` }}/>
      </div>

      {/* Step flow */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 0, overflowX: 'auto', paddingBottom: 4 }}>
        {steps.map((step, i) => (
          <div key={step.stage} style={{ display: 'flex', alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
            {/* Step box */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, flex: 1, minWidth: 80 }}>
              {/* Icon circle */}
              <div style={{
                width: 44, height: 44, borderRadius: '50%',
                background: `${step.color}18`,
                border: `2px solid ${step.color}50`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 18, flexShrink: 0,
                boxShadow: i > 0 ? `0 0 10px ${step.color}22` : 'none',
              }}>
                {step.icon}
              </div>
              {/* Label */}
              <div style={{ textAlign: 'center' }}>
                <div style={{
                  fontSize: 11, fontWeight: 700, color: step.color,
                  fontFamily: 'Space Mono, monospace', whiteSpace: 'nowrap',
                }}>{step.label}</div>
                <div style={{
                  fontSize: 10, color: 'var(--muted)',
                  marginTop: 2, lineHeight: 1.4,
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  maxWidth: 90,
                }}>{step.desc}</div>
              </div>
              {/* Step number */}
              {i > 0 && (
                <div style={{
                  fontSize: 9, fontFamily: 'Space Mono, monospace',
                  color: 'var(--border2)',
                  background: 'var(--surface2)',
                  padding: '1px 5px', borderRadius: 3,
                }}>STAGE {i}</div>
              )}
            </div>

            {/* Arrow connector */}
            {i < steps.length - 1 && (
              <div style={{
                display: 'flex', alignItems: 'center', paddingTop: 11, flexShrink: 0,
              }}>
                <div style={{
                  width: '100%', minWidth: 20, height: 2,
                  background: `linear-gradient(90deg,${step.color}60,${steps[i+1].color}60)`,
                }}/>
                <div style={{ color: steps[i+1].color, fontSize: 12, opacity: 0.6, marginLeft: -1 }}>▶</div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Background processing note */}
      <div style={{
        marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 10, color: 'var(--muted)', fontFamily: 'Space Mono, monospace' }}>
          ⚡ BACKGROUND WORKER
        </span>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>
          Each stage runs in a separate API call. A distributed Redis lock ensures only one worker processes each entry at a time — even if multiple requests arrive simultaneously.
        </span>
      </div>
    </div>
  );
}

export default function Home() {
  const [jobs,setJobs]           = useState<Job[]>([]);
  const [expandedId,setExpandedId] = useState<string|null>(null);
  const [loading,setLoading]     = useState(true);
  const [workerTick,setWorkerTick] = useState(0);
  const [entryType,setEntryType] = useState<JobType>('text');
  const [mobileTab,setMobileTab] = useState<'form'|'list'>('form');

  const fetchJobs = useCallback(async()=>{
    try{ const r=await fetch('/api/jobs'); const d=await r.json(); if(Array.isArray(d)) setJobs(d); }
    catch{} finally{ setLoading(false); }
  },[]);

  const triggerWorker = useCallback(async()=>{
    try{ await fetch('/api/worker',{method:'POST'}); } catch{}
    setWorkerTick(t=>t+1);
  },[]);

  useEffect(()=>{ fetchJobs(); const t=setInterval(fetchJobs,2500); return()=>clearInterval(t); },[fetchJobs]);
  useEffect(()=>{
    if(!jobs.some(j=>isActive(j.status))) return;
    const t=setTimeout(triggerWorker,4000); return()=>clearTimeout(t);
  },[jobs,workerTick,triggerWorker]);

  function handleCreated(job: Job) {
    setJobs(prev=>[job,...prev]);
    setExpandedId(job.id);
    setMobileTab('list');
    setTimeout(triggerWorker,300);
  }

  async function handleDelete(id: string) {
    try {
      await fetch(`/api/jobs/${id}`,{method:'DELETE'});
      setJobs(prev=>prev.filter(j=>j.id!==id));
      if(expandedId===id) setExpandedId(null);
    } catch{}
  }

  const activeCount    = jobs.filter(j=>isActive(j.status)).length;
  const completedCount = jobs.filter(j=>isFinished(j.status)).length;
  const failedCount    = jobs.filter(j=>j.status==='failed').length;

  return (
    <div className="page-wrap">
      <div className="scan-line"/>

      {/* ── HEADER ── */}
      <header style={{ padding:'22px 0 18px', borderBottom:'1px solid var(--border)', marginBottom:20 }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12 }}>
          <div>
            <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:5 }}>
              <span style={{ width:7, height:7, borderRadius:'50%', background:'#10b981', boxShadow:'0 0 8px #10b981', animation:'pulseGlow 2s ease-in-out infinite', display:'inline-block' }}/>
              <span style={{ fontSize:10, color:'#10b981', fontFamily:'Space Mono,monospace', letterSpacing:'.12em' }}>SYSTEM ONLINE</span>
            </div>
            <h1 style={{ fontSize:'clamp(24px,5vw,38px)', fontWeight:800, letterSpacing:'-0.03em', lineHeight:1 }}>
              PIPE<span style={{ color:'var(--amber)' }}>LINE</span>
            </h1>
            <p style={{ fontSize:'clamp(11px,2vw,13px)', color:'var(--muted)', marginTop:5, maxWidth:440 }}>
              Async multi-stage processing — video transcoding &amp; AI text analysis
            </p>
          </div>
          <div style={{ display:'flex', gap:'clamp(12px,3vw,22px)', fontFamily:'Space Mono,monospace', flexShrink:0 }}>
            {[['ENTRIES',jobs.length,'var(--text)'],['ACTIVE',activeCount,'var(--amber)'],['DONE',completedCount,'#10b981'],['FAILED',failedCount,'#ef4444']].map(([l,v,c])=>(
              <div key={String(l)} style={{ textAlign:'right' }}>
                <div style={{ fontSize:'clamp(18px,3vw,26px)', fontWeight:700, color:String(c), lineHeight:1 }}>{v}</div>
                <div style={{ fontSize:9, color:'var(--muted)', letterSpacing:'.1em', marginTop:2 }}>{l}</div>
              </div>
            ))}
          </div>
        </div>
      </header>

      {/* ── MOBILE TAB SWITCHER ── */}
      <div className="mobile-tabs">
        <button className={`mob-tab-btn${mobileTab==='form'?' active':''}`} onClick={()=>setMobileTab('form')}>
          + NEW ENTRY
        </button>
        <button className={`mob-tab-btn${mobileTab==='list'?' active':''}`} onClick={()=>setMobileTab('list')}>
          ENTRIES ({jobs.length})
          {activeCount>0&&<span style={{ marginLeft:6, width:6, height:6, borderRadius:'50%', background:'var(--amber)', display:'inline-block', animation:'pulseGlow 1.4s infinite' }}/>}
        </button>
      </div>

      {/* ── HOW THE PIPELINE WORKS ── */}
      <PipelineExplainer activeType={entryType} />

      {/* ── MAIN GRID ── */}
      <div className="main-grid">

        {/* SIDEBAR */}
        <div className={`sidebar${mobileTab==='list'?' tab-hide':''}`}>
          {/* Text / Video switcher — text first */}
          <div style={{ display:'flex', gap:6, marginBottom:16, background:'var(--surface2)', padding:4, borderRadius:10 }}>
            <button className={`type-tab${entryType==='text'?' active-text':''}`} onClick={()=>setEntryType('text')}>
              📝 Text Analysis
            </button>
            <button className={`type-tab${entryType==='video'?' active-video':''}`} onClick={()=>setEntryType('video')}>
              🎬 Video Upload
            </button>
          </div>
          {entryType==='video'
            ?<VideoForm onCreated={handleCreated}/>
            :<TextForm  onCreated={handleCreated}/>}
        </div>

        {/* JOBS LIST */}
        <div className={`jobs-col${mobileTab==='form'?' tab-hide':''}`}>
          {loading?(
            <div style={{ textAlign:'center', padding:'70px 0', color:'var(--muted)', fontFamily:'Space Mono,monospace', fontSize:12, animation:'pulseGlow 1.2s infinite' }}>LOADING…</div>
          ):jobs.length===0?(
            <div style={{ textAlign:'center', padding:'60px 24px', border:'2px dashed var(--border)', borderRadius:14, color:'var(--muted)' }}>
              <div style={{ fontSize:46, marginBottom:14, opacity:0.15 }}>⬡</div>
              <div style={{ fontFamily:'Space Mono,monospace', fontSize:13, letterSpacing:'.1em', marginBottom:10, color:'var(--text)' }}>NO ENTRIES YET</div>
              <div style={{ fontSize:13, lineHeight:1.7, maxWidth:280, margin:'0 auto' }}>
                Upload a <strong style={{ color:'#f59e0b' }}>video</strong> or submit <strong style={{ color:'#3b82f6' }}>text</strong> using the form — entries will appear here and progress through the pipeline automatically.
              </div>
            </div>
          ):(
            <>
              {activeCount>0&&(
                <div style={{ display:'flex', alignItems:'center', gap:8, padding:'8px 12px', background:'rgba(245,158,11,0.08)', border:'1px solid rgba(245,158,11,0.2)', borderRadius:8 }}>
                  <span style={{ width:7, height:7, borderRadius:'50%', background:'var(--amber)', flexShrink:0, animation:'pulseGlow 1.4s infinite', display:'inline-block' }}/>
                  <span style={{ fontSize:12, color:'var(--amber)' }}>
                    <strong>{activeCount}</strong> {activeCount===1?'entry is':'entries are'} processing — click any card to expand
                  </span>
                </div>
              )}
              {jobs.map(job=>(
                <JobCard key={job.id} job={job}
                  expanded={expandedId===job.id}
                  onToggle={()=>setExpandedId(expandedId===job.id?null:job.id)}
                  onDelete={()=>handleDelete(job.id)}
                />
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
