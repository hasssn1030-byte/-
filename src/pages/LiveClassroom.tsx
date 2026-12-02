import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  CheckCircle2,
  Eraser,
  FilePlus2,
  Hand,
  Mic,
  MicOff,
  MonitorUp,
  Pen,
  Plus,
  Send,
  Square,
  Circle,
  Trash2,
  Type,
  Undo2,
  Sigma,
  Users,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch, getAuthToken } from '../lib/api';

interface Stroke {
  id: string;
  page: number;
  tool: 'pen' | 'eraser' | 'rect' | 'circle' | 'text' | 'math';
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
  text?: string;
}

interface ChatEntry {
  id: string;
  userId: number;
  senderName: string;
  role: string;
  text: string;
  createdAt: string;
}

interface Participant {
  userId: number;
  fullName: string;
  role: string;
  micOn: boolean;
  camOn: boolean;
  handRaised: boolean;
}

export function LiveClassroom({ roomId }: { roomId: string }) {
  const { user, lang, navigate } = useApp();
  const [lesson, setLesson] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');

  // WebSocket & collaborative state
  const wsRef = useRef<WebSocket | null>(null);
  const [wsState, setWsState] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [activePage, setActivePage] = useState(0);
  const [pageCount, setPageCount] = useState(3);
  const [chat, setChat] = useState<ChatEntry[]>([]);
  const [files, setFiles] = useState<Array<{ id: string; name: string; senderName: string; url: string }>>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [endedAt, setEndedAt] = useState<string | null>(null);
  const [summary, setSummary] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);

  // Media & tools
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [micOn, setMicOn] = useState(user?.role === 'teacher');
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);

  // Whiteboard drawing
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<Stroke['tool']>('pen');
  const [color, setColor] = useState('#173D6A');
  const [lineWidth, setLineWidth] = useState(3);
  const [drawing, setDrawing] = useState(false);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const [textInput, setTextInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [fileNameInput, setFileNameInput] = useState('');
  const [summaryInput, setSummaryInput] = useState('');
  const [sideTab, setSideTab] = useState<'chat' | 'participants' | 'files'>('chat');

  useEffect(() => {
    apiFetch<{ lesson: Record<string, unknown> }>(`/api/classroom/${encodeURIComponent(roomId)}`)
      .then((res) => setLesson(res.lesson))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load classroom.'));
  }, [roomId]);

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = getAuthToken() || '';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/classroom?roomId=${encodeURIComponent(roomId)}&token=${encodeURIComponent(token)}`);
    wsRef.current = ws;

    ws.onopen = () => setWsState('connected');
    ws.onclose = () => setWsState('disconnected');

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        if (msg.type === 'init') {
          setStrokes((msg.strokes as Stroke[]) || []);
          setActivePage(Number(msg.activePage || 0));
          setChat((msg.chat as ChatEntry[]) || []);
          setFiles((msg.files as typeof files) || []);
          setParticipants((msg.participants as Participant[]) || []);
          setStartedAt((msg.startedAt as string) || null);
          setEndedAt((msg.endedAt as string) || null);
          setSummary(String(msg.summary || ''));
        } else if (msg.type === 'stroke:add' && msg.stroke) {
          const st = msg.stroke as Stroke;
          setStrokes((prev) => (prev.some((x) => x.id === st.id) ? prev : [...prev, st]));
        } else if (msg.type === 'strokes:replace') {
          setStrokes((msg.strokes as Stroke[]) || []);
        } else if (msg.type === 'page:change') {
          setActivePage(Number(msg.page || 0));
        } else if (msg.type === 'chat:new' && msg.entry) {
          const entry = msg.entry as ChatEntry;
          setChat((prev) => (prev.some((c) => c.id === entry.id) ? prev : [...prev, entry]));
        } else if (msg.type === 'file:new' && msg.file) {
          const f = msg.file as { id: string; name: string; senderName: string; url: string };
          setFiles((prev) => [...prev, f]);
        } else if (msg.type === 'participants') {
          setParticipants((msg.participants as Participant[]) || []);
        } else if (msg.type === 'lesson:started') {
          setStartedAt(String(msg.startedAt));
        } else if (msg.type === 'lesson:ended') {
          setEndedAt(String(msg.endedAt));
          setSummary(String(msg.summary || ''));
        }
      } catch {
        // ignore
      }
    };

    return () => {
      ws.close();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [roomId]);

  useEffect(() => {
    if (!startedAt || endedAt) return;
    const timer = setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [startedAt, endedAt]);

  // Redraw canvas whenever strokes or page changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle dot grid for engineering/math precision
    ctx.fillStyle = '#E2E8F0';
    for (let x = 24; x < canvas.width; x += 24) {
      for (let y = 24; y < canvas.height; y += 24) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    const pageStrokes = strokes.filter((s) => (s.page ?? 0) === activePage);
    for (const s of pageStrokes) {
      ctx.save();
      ctx.strokeStyle = s.tool === 'eraser' ? '#FFFFFF' : s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.tool === 'eraser' ? s.width * 4 : s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if ((s.tool === 'pen' || s.tool === 'eraser') && s.points.length > 0) {
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.stroke();
      } else if (s.tool === 'rect' && s.points.length >= 2) {
        const p0 = s.points[0];
        const p1 = s.points[s.points.length - 1];
        ctx.strokeRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
      } else if (s.tool === 'circle' && s.points.length >= 2) {
        const p0 = s.points[0];
        const p1 = s.points[s.points.length - 1];
        const r = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        ctx.beginPath();
        ctx.arc(p0.x, p0.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if ((s.tool === 'text' || s.tool === 'math') && s.points.length > 0 && s.text) {
        ctx.font = s.tool === 'math' ? 'italic 600 18px Georgia, serif' : '600 16px Inter, sans-serif';
        ctx.fillText(s.text, s.points[0].x, s.points[0].y);
      }
      ctx.restore();
    }
  }, [strokes, activePage]);

  const sendWs = (payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const toggleCamera = async () => {
    if (camOn) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCamOn(false);
      sendWs({ type: 'media:toggle', camOn: false });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: micOn });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCamOn(true);
      sendWs({ type: 'media:toggle', camOn: true });
    } catch {
      // Graceful fallback when headless/no webcam permission
      setCamOn(true);
      sendWs({ type: 'media:toggle', camOn: true });
    }
  };

  const toggleScreenShare = async () => {
    if (screenOn) {
      setScreenOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      if (videoRef.current) videoRef.current.srcObject = stream;
      setScreenOn(true);
    } catch {
      setScreenOn(false);
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (tool === 'text' || tool === 'math') {
      const val = textInput.trim() || (tool === 'math' ? '∫ f(x) dx = F(b) - F(a)' : 'Note');
      const stroke: Stroke = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        page: activePage,
        tool,
        color,
        width: lineWidth,
        points: [pt],
        text: val,
      };
      setStrokes((prev) => [...prev, stroke]);
      sendWs({ type: 'stroke:add', stroke });
      return;
    }

    setDrawing(true);
    const stroke: Stroke = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      page: activePage,
      tool,
      color,
      width: lineWidth,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    setStrokes((prev) => [...prev, stroke]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing || !activeStrokeRef.current) return;
    const pt = getCanvasPoint(e);
    const current = activeStrokeRef.current;
    const updated: Stroke = {
      ...current,
      points: [...current.points, pt],
    };
    activeStrokeRef.current = updated;
    setStrokes((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handlePointerUp = () => {
    if (!drawing || !activeStrokeRef.current) return;
    setDrawing(false);
    sendWs({ type: 'stroke:add', stroke: activeStrokeRef.current });
    activeStrokeRef.current = null;
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (error) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-md text-center">
          <p className="text-sm font-semibold text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => navigate(user ? `/${user.role}` : '/')}
            className="mt-4 px-4 py-2 rounded-xl bg-[#173D6A] text-white text-sm font-semibold"
          >
            {lang === 'ar' ? 'العودة' : 'Go Back'}
          </button>
        </div>
      </div>
    );
  }

  const isTeacher = user?.role === 'teacher' || user?.role === 'admin';

  return (
    <div className="min-h-screen bg-[#173D6A] text-white flex flex-col">
      {/* Classroom Top Bar */}
      <header className="h-14 px-4 bg-[#102c4d] border-b border-white/10 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate(user ? `/${user.role}` : '/')}
            className="p-2 rounded-lg hover:bg-white/10 text-slate-200"
            aria-label="Exit classroom"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-bold truncate">
              {String(lesson?.title || 'NEXORA Live Virtual Classroom')}
            </h1>
            <p className="text-[11px] text-slate-300 truncate">
              {String(lesson?.subject_en || '')} · {String(lesson?.teacher_name || '')} ·{' '}
              {wsState === 'connected' ? 'Live Sync Connected' : wsState}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {startedAt && !endedAt && (
            <span className="font-mono-num text-xs font-semibold bg-[#269B69] px-2.5 py-1 rounded-lg">
              {formatTimer(elapsedSec)}
            </span>
          )}
          {isTeacher && !startedAt && (
            <button
              type="button"
              onClick={() => sendWs({ type: 'lesson:start' })}
              className="px-3 py-1.5 rounded-lg bg-[#269B69] text-white text-xs font-semibold hover:bg-[#1f8358]"
            >
              {lang === 'ar' ? 'بدء الحصة' : 'Start Lesson'}
            </button>
          )}
          {isTeacher && startedAt && !endedAt && (
            <button
              type="button"
              onClick={() => sendWs({ type: 'lesson:end', summary: summaryInput || 'Lesson completed.' })}
              className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
            >
              {lang === 'ar' ? 'إنهاء الحصة' : 'End Lesson'}
            </button>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 p-3 overflow-hidden">
        {/* Interactive Whiteboard Stage (8 cols) */}
        <div className="lg:col-span-8 bg-white text-[#173D6A] rounded-2xl border border-slate-200 flex flex-col overflow-hidden">
          {/* Whiteboard Toolbar */}
          <div className="px-3 py-2 border-b border-slate-200 bg-[#F5F7FA] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  ['pen', <Pen className="w-4 h-4" />, 'Pen'],
                  ['eraser', <Eraser className="w-4 h-4" />, 'Eraser'],
                  ['rect', <Square className="w-4 h-4" />, 'Rectangle'],
                  ['circle', <Circle className="w-4 h-4" />, 'Circle'],
                  ['text', <Type className="w-4 h-4" />, 'Text'],
                  ['math', <Sigma className="w-4 h-4" />, 'Equation'],
                ] as const
              ).map(([id, icon, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-label={label}
                  onClick={() => setTool(id)}
                  className={`p-2 rounded-lg text-xs font-semibold flex items-center gap-1 ${
                    tool === id ? 'bg-[#173D6A] text-white' : 'bg-white text-slate-700 border border-slate-200'
                  }`}
                >
                  {icon}
                </button>
              ))}

              <div className="h-5 w-px bg-slate-300 mx-1" />

              {['#173D6A', '#3185D8', '#269B69', '#DC2626', '#0F172A'].map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Color ${c}`}
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-slate-900 scale-110' : 'border-white'}`}
                  style={{ backgroundColor: c }}
                />
              ))}

              <select
                aria-label="Stroke width"
                value={lineWidth}
                onChange={(e) => setLineWidth(Number(e.target.value))}
                className="ml-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
              >
                <option value={2}>2px</option>
                <option value={4}>4px</option>
                <option value={7}>7px</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              {(tool === 'text' || tool === 'math') && (
                <input
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={tool === 'math' ? 'e.g. x² + y² = r²' : 'Type label & click board'}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs w-40"
                />
              )}
              <button
                type="button"
                aria-label="Undo stroke"
                onClick={() => sendWs({ type: 'stroke:undo', page: activePage })}
                className="p-2 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Clear board"
                onClick={() => sendWs({ type: 'board:clear', page: activePage })}
                className="p-2 rounded-lg bg-white border border-slate-200 text-red-600 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Canvas Surface */}
          <div className="relative flex-1 min-h-[340px] bg-white overflow-hidden">
            <canvas
              ref={canvasRef}
              width={960}
              height={540}
              data-testid="classroom-whiteboard"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="w-full h-full touch-none cursor-crosshair block"
            />
          </div>

          {/* Multi-Page Switcher & Controls Bar */}
          <div className="px-3 py-2 border-t border-slate-200 bg-[#F5F7FA] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {Array.from({ length: pageCount }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setActivePage(idx);
                    sendWs({ type: 'page:change', page: idx });
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                    activePage === idx ? 'bg-[#3185D8] text-white' : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  {lang === 'ar' ? `صفحة ${idx + 1}` : `Page ${idx + 1}`}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPageCount((p) => p + 1)}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700"
                aria-label="Add whiteboard page"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !micOn;
                  setMicOn(next);
                  sendWs({ type: 'media:toggle', micOn: next });
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  micOn ? 'bg-[#269B69] text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span>{micOn ? 'Mic On' : 'Muted'}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleCamera()}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  camOn ? 'bg-[#3185D8] text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                {camOn ? <Camera className="w-3.5 h-3.5" /> : <CameraOff className="w-3.5 h-3.5" />}
                <span>{camOn ? 'Cam On' : 'Cam Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleScreenShare()}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  screenOn ? 'bg-[#173D6A] text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                <MonitorUp className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !handRaised;
                  setHandRaised(next);
                  sendWs({ type: 'media:toggle', handRaised: next });
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  handRaised ? 'bg-amber-500 text-white' : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                <Hand className="w-3.5 h-3.5" />
                <span>{handRaised ? 'Hand Raised' : 'Raise Hand'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Video + Collaboration Sidebar (4 cols) */}
        <div className="lg:col-span-4 flex flex-col gap-3">
          {/* Live Video Stage */}
          <div className="bg-[#102c4d] rounded-2xl border border-white/10 p-3 grid grid-cols-2 gap-2">
            <div className="relative aspect-video rounded-xl bg-[#0b1f38] overflow-hidden flex items-center justify-center border border-white/10">
              {camOn || screenOn ? (
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              ) : (
                <div className="text-center px-2">
                  <p className="text-xs font-semibold">{user?.fullName}</p>
                  <p className="text-[11px] text-slate-400">{user?.role}</p>
                </div>
              )}
              <span className="absolute bottom-1.5 start-2 text-[10px] bg-black/60 px-1.5 py-0.5 rounded">
                You {micOn ? '· Mic On' : '· Muted'}
              </span>
            </div>

            <div className="relative aspect-video rounded-xl bg-[#0b1f38] flex items-center justify-center border border-white/10">
              <div className="text-center px-2">
                <p className="text-xs font-semibold">
                  {participants.find((p) => p.userId !== user?.id)?.fullName || String(lesson?.teacher_name || 'Classroom Room')}
                </p>
                <p className="text-[11px] text-slate-400">
                  {participants.length} active
                </p>
              </div>
            </div>
          </div>

          {/* Teacher Summary Input when live */}
          {isTeacher && !endedAt && (
            <div className="bg-white/10 rounded-xl p-2.5 flex items-center gap-2">
              <input
                type="text"
                value={summaryInput}
                onChange={(e) => setSummaryInput(e.target.value)}
                placeholder={lang === 'ar' ? 'ملخص الحصة قبل الإنهاء...' : 'Lesson summary before ending...'}
                className="flex-1 bg-white text-[#173D6A] rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
          )}

          {endedAt && (
            <div className="bg-[#269B69]/20 border border-[#269B69]/40 rounded-xl p-3 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#269B69] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Lesson Completed & Earnings Released</p>
                <p className="text-slate-200 mt-0.5">{summary}</p>
              </div>
            </div>
          )}

          {/* Chat / Participants / Files Panel */}
          <div className="flex-1 bg-white text-[#173D6A] rounded-2xl border border-slate-200 flex flex-col overflow-hidden min-h-[280px]">
            <div className="grid grid-cols-3 border-b border-slate-200 bg-[#F5F7FA] p-1 gap-1">
              <button
                type="button"
                onClick={() => setSideTab('chat')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${sideTab === 'chat' ? 'bg-white shadow-sm' : 'text-slate-600'}`}
              >
                Chat ({chat.length})
              </button>
              <button
                type="button"
                onClick={() => setSideTab('participants')}
                className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 ${
                  sideTab === 'participants' ? 'bg-white shadow-sm' : 'text-slate-600'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>({participants.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSideTab('files')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${sideTab === 'files' ? 'bg-white shadow-sm' : 'text-slate-600'}`}
              >
                Files ({files.length})
              </button>
            </div>

            {sideTab === 'chat' && (
              <>
                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                  {chat.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">No classroom messages yet.</p>
                  ) : (
                    chat.map((c) => (
                      <div key={c.id} className="bg-[#F5F7FA] rounded-xl p-2.5 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <span className="font-semibold text-[#173D6A]">{c.senderName}</span>
                          <span>{c.role}</span>
                        </div>
                        <p className="text-slate-800">{c.text}</p>
                      </div>
                    ))
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatInput.trim()) return;
                    sendWs({ type: 'chat:send', text: chatInput.trim() });
                    setChatInput('');
                  }}
                  className="p-2.5 border-t border-slate-200 flex gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Send classroom message..."
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                  <button
                    type="submit"
                    aria-label="Send message"
                    className="px-3 py-2 rounded-xl bg-[#3185D8] text-white"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            )}

            {sideTab === 'participants' && (
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {participants.map((p) => (
                  <div key={p.userId} className="flex items-center justify-between p-2.5 rounded-xl bg-[#F5F7FA] text-xs">
                    <div>
                      <p className="font-semibold text-[#173D6A]">{p.fullName}</p>
                      <p className="text-[11px] text-slate-500">{p.role}</p>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      {p.handRaised && <span className="text-amber-600 font-semibold">Hand Raised</span>}
                      <span>{p.micOn ? 'Mic On' : 'Muted'}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {sideTab === 'files' && (
              <div className="flex-1 flex flex-col justify-between p-3">
                <div className="space-y-2 overflow-y-auto">
                  {files.map((f) => (
                    <div key={f.id} className="p-2.5 rounded-xl bg-[#F5F7FA] text-xs flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[#173D6A]">{f.name}</p>
                        <p className="text-[11px] text-slate-500">Shared by {f.senderName}</p>
                      </div>
                    </div>
                  ))}
                  {files.length === 0 && <p className="text-xs text-slate-400 text-center py-6">No shared files yet.</p>}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!fileNameInput.trim()) return;
                    sendWs({ type: 'file:share', name: fileNameInput.trim(), url: '#' });
                    setFileNameInput('');
                  }}
                  className="pt-2 border-t border-slate-200 flex gap-2"
                >
                  <input
                    type="text"
                    value={fileNameInput}
                    onChange={(e) => setFileNameInput(e.target.value)}
                    placeholder="Share worksheet filename..."
                    className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                  <button type="submit" className="px-3 py-2 rounded-xl bg-[#173D6A] text-white text-xs font-semibold inline-flex items-center gap-1">
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>Share</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
