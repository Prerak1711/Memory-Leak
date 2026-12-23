import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Share2,
  ShieldCheck,
  X,
  AlertTriangle,
  Crosshair,
  Volume2,
  FileText,
  Activity,
  Camera,
} from 'lucide-react';
import type { EvidenceAnnotation, FragmentView } from '@/shared/types';
import { getFragmentMediaKindLabel, resolveEvidenceImageUrl } from '@/lib/evidenceMedia';
import { audioManager } from '@/lib/audio';

interface EvidenceViewerProps {
  fragment: FragmentView;
  canShare: boolean;
  canVerify: boolean;
  verificationsLeft: number;
  isMine: boolean;
  distortionActive: boolean;
  reducedMotion: boolean;
  onShare: (instanceId: string) => void;
  onVerify: (instanceId: string) => void;
  onClose: () => void;
}

function addSecondsToTimestamp(ts: string, secOffset: number): string {
  const m = /^(\d{2}):(\d{2}):(\d{2})$/.exec(ts);
  if (!m) return ts;
  const total =
    ((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Math.floor(secOffset)) % 86400 +
      86400) %
    86400;
  const hh = String(Math.floor(total / 3600)).padStart(2, '0');
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function formatShortSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export const EvidenceViewer: React.FC<EvidenceViewerProps> = ({
  fragment,
  canShare,
  canVerify,
  verificationsLeft,
  isMine,
  distortionActive,
  reducedMotion,
  onShare,
  onVerify,
  onClose,
}) => {
  const media = fragment.media;
  const mediaType = media?.mediaType ?? (fragment.type === 'audio' ? 'audio' : fragment.type === 'visual' ? 'image' : 'document');
  const isRedacted = fragment.hiddenByDistortion || Boolean(fragment.obstructedReason);
  const durationSec = media?.durationSec ?? (mediaType === 'cctv' ? 14 : mediaType === 'audio' ? 10 : 0);
  const fps = media?.fps ?? 10;
  const totalFrames = Math.max(1, durationSec * fps);

  // Playback / inspection state
  const [playing, setPlaying] = useState(false);
  const [timeSec, setTimeSec] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [activeNote, setActiveNote] = useState<EvidenceAnnotation | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const draggingRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const stopAudioRef = useRef<(() => void) | null>(null);

  const imageUrl = useMemo(
    () => (isRedacted ? null : resolveEvidenceImageUrl(media?.mediaKey, media?.mediaUrl)),
    [isRedacted, media?.mediaKey, media?.mediaUrl]
  );

  // Reset viewer state when switching fragments
  useEffect(() => {
    stopAudioRef.current?.();
    stopAudioRef.current = null;
    setPlaying(false);
    setTimeSec(0);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setImgFailed(false);
    setActiveNote(fragment.media?.annotations?.[0] ?? null);
    return () => {
      stopAudioRef.current?.();
      stopAudioRef.current = null;
    };
  }, [fragment.instanceId, fragment.media?.annotations]);

  // Playback ticker for CCTV & Audio
  useEffect(() => {
    if (!playing || durationSec <= 0) return;
    const stepMs = 80;
    const id = window.setInterval(() => {
      setTimeSec((prev) => {
        const next = prev + stepMs / 1000;
        if (next >= durationSec) {
          setPlaying(false);
          stopAudioRef.current?.();
          stopAudioRef.current = null;
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(id);
  }, [playing, durationSec]);

  // Keyboard shortcuts (Esc close, Left/Right frame step)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (mediaType === 'cctv' && durationSec > 0) {
        if (e.key === 'ArrowRight') {
          setPlaying(false);
          setTimeSec((t) => Math.min(durationSec, t + 1 / fps));
        } else if (e.key === 'ArrowLeft') {
          setPlaying(false);
          setTimeSec((t) => Math.max(0, t - 1 / fps));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, mediaType, durationSec, fps]);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      stopAudioRef.current?.();
      stopAudioRef.current = null;
      return;
    }
    const startAt = timeSec >= durationSec - 0.1 ? 0 : timeSec;
    setTimeSec(startAt);
    setPlaying(true);
    if (mediaType === 'audio') {
      stopAudioRef.current?.();
      stopAudioRef.current = audioManager.startEvidenceAudio(media?.mediaKey, durationSec, startAt);
    }
  };

  const seekTo = (nextSec: number) => {
    const clamped = Math.max(0, Math.min(durationSec, nextSec));
    setTimeSec(clamped);
    if (playing && mediaType === 'audio') {
      stopAudioRef.current?.();
      stopAudioRef.current = audioManager.startEvidenceAudio(media?.mediaKey, durationSec, clamped);
    }
  };

  const stepFrame = (delta: number) => {
    setPlaying(false);
    stopAudioRef.current?.();
    stopAudioRef.current = null;
    setTimeSec((t) => Math.max(0, Math.min(durationSec, t + delta / fps)));
  };

  const currentSecFloor = Math.floor(timeSec);
  const currentFrame = Math.min(totalFrames, Math.floor(timeSec * fps) + 1);
  const isCorruptedMoment =
    Boolean(media?.corruptedFrames?.includes(currentSecFloor)) ||
    (distortionActive && currentSecFloor % 4 === 2);

  // Waveform bars (deterministic per media key so every audio clip has a distinct signature)
  const waveformBars = useMemo(() => {
    const seed = (fragment.key + (media?.mediaKey ?? '')).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    return Array.from({ length: 64 }, (_, i) => {
      const base = Math.abs(Math.sin((i + seed) * 0.31) * Math.cos((i * 0.12) + seed * 0.2));
      const sec = (i / 64) * Math.max(1, durationSec);
      const isAnom = media?.corruptedFrames?.some((cs) => Math.abs(cs - sec) < 0.8);
      return { height: Math.max(12, Math.round((isAnom ? 0.95 : 0.2 + base * 0.78) * 100)), isAnom };
    });
  }, [fragment.key, media?.mediaKey, media?.corruptedFrames, durationSec]);

  const handleWheel = (e: React.WheelEvent) => {
    if (mediaType !== 'image' && mediaType !== 'cctv') return;
    e.preventDefault();
    setZoom((z) => Math.max(0.75, Math.min(3, Number((z + (e.deltaY < 0 ? 0.2 : -0.2)).toFixed(2)))));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1) return;
    draggingRef.current = { sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    setPan({
      x: draggingRef.current.ox + (e.clientX - draggingRef.current.sx),
      y: draggingRef.current.oy + (e.clientY - draggingRef.current.sy),
    });
  };

  const handlePointerUp = () => {
    draggingRef.current = null;
  };

  const verdictStyle =
    fragment.verificationVerdict === 'AUTHENTIC'
      ? 'text-emerald-400 border-emerald-500/40 bg-emerald-950/50'
      : fragment.verificationVerdict === 'ALTERED'
        ? 'text-red-400 border-red-500/40 bg-red-950/50'
        : 'text-amber-300 border-amber-500/40 bg-amber-950/50';

  const mediaIcon =
    mediaType === 'cctv' || mediaType === 'image'
      ? Camera
      : mediaType === 'audio'
        ? Volume2
        : mediaType === 'sensor'
          ? Activity
          : FileText;
  const MediaIcon = mediaIcon;

  return (
    <div
      className="pointer-events-auto relative flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-cyan-500/50 shadow-2xl"
      style={{ backgroundColor: 'rgba(6, 10, 18, 0.97)' }}
      role="dialog"
      aria-label={`Evidence Inspector: ${fragment.title}`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-mono-tab text-[11px] text-cyan-400">
            <MediaIcon className="h-3.5 w-3.5" />
            <span>{fragment.key}</span>
            <span className="text-slate-600">/</span>
            <span>{getFragmentMediaKindLabel(fragment)}</span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-300">
              {mediaType === 'cctv' ? addSecondsToTimestamp(fragment.timestamp, timeSec) : fragment.timestamp}
            </span>
          </div>
          <h3 className="font-display mt-0.5 truncate text-lg font-semibold text-slate-100 md:text-xl">
            {fragment.title}
          </h3>
        </div>
        <button
          onClick={onClose}
          className="shrink-0 rounded p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
          aria-label="Close evidence viewer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Main Forensic Viewport Body */}
      <div className="grid flex-1 grid-cols-1 gap-0 overflow-y-auto archive-scroll lg:grid-cols-[1fr_290px]">
        {/* Left: Visual / Audio / Document / Sensor Viewer */}
        <div className="flex flex-col border-b border-slate-800 bg-[#04070d] lg:border-b-0 lg:border-r">
          {isRedacted ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center p-8 text-center">
              <AlertTriangle className="h-9 w-9 text-red-400" />
              <p className="font-display mt-3 text-lg font-semibold text-red-200">
                {fragment.obstructedReason === 'BLACKOUT' ? 'SIGNAL OFFLINE' : 'MEMORY REDACTED'}
              </p>
              <p className="mt-1.5 max-w-sm text-xs text-slate-400">{fragment.content}</p>
            </div>
          ) : mediaType === 'image' || mediaType === 'cctv' ? (
            <>
              <div
                className={`relative aspect-video w-full overflow-hidden bg-slate-950 select-none ${
                  zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
                }`}
                onWheel={handleWheel}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
              >
                <div
                  className="relative h-full w-full transition-transform duration-150 ease-out"
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) ${
                      mediaType === 'cctv' && !reducedMotion && playing
                        ? `translateX(${Math.sin(timeSec * 0.7) * 4}px)`
                        : ''
                    }`,
                  }}
                >
                  {imageUrl && !imgFailed ? (
                    <img
                      src={imageUrl}
                      alt={fragment.title}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      onError={() => setImgFailed(true)}
                      className={`h-full w-full object-contain transition-opacity ${
                        isCorruptedMoment ? 'opacity-45 contrast-150 saturate-50' : 'opacity-100'
                      }`}
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950 text-xs text-slate-400">
                      <Camera className="mb-2 h-8 w-8 text-slate-600" />
                      <span>Forensic visual frame unavailable</span>
                    </div>
                  )}

                  {/* Clickable Forensic Annotations Overlay */}
                  {showAnnotations &&
                    media?.annotations?.map((ann) => {
                      const active = activeNote?.id === ann.id;
                      return (
                        <button
                          key={ann.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveNote(ann);
                          }}
                          style={{
                            left: `${ann.x}%`,
                            top: `${ann.y}%`,
                            width: ann.w ? `${ann.w}%` : undefined,
                            height: ann.h ? `${ann.h}%` : undefined,
                            transform: 'translate(-50%, -50%)',
                          }}
                          className={`absolute rounded border transition-colors ${
                            ann.w && ann.h ? '' : 'h-7 w-7 rounded-full'
                          } ${
                            active
                              ? ann.suspicious
                                ? 'border-amber-300 bg-amber-400/20'
                                : 'border-cyan-300 bg-cyan-400/20'
                              : ann.suspicious
                                ? 'border-amber-400/70 bg-amber-500/10 hover:bg-amber-400/20'
                                : 'border-cyan-400/60 bg-cyan-500/10 hover:bg-cyan-400/20'
                          }`}
                          aria-label={`Annotation: ${ann.label}`}
                        >
                          <span
                            className={`absolute -top-5 left-0 whitespace-nowrap rounded px-1.5 py-0.5 font-mono-tab text-[10px] font-semibold ${
                              ann.suspicious
                                ? 'bg-amber-950/90 text-amber-200 border border-amber-500/50'
                                : 'bg-slate-950/90 text-cyan-200 border border-cyan-500/50'
                            }`}
                          >
                            {ann.label}
                          </span>
                        </button>
                      );
                    })}
                </div>

                {/* Live CCTV HUD Overlay */}
                {mediaType === 'cctv' && (
                  <>
                    <div className="pointer-events-none absolute inset-x-3 top-2.5 flex items-center justify-between font-mono-tab text-[11px] text-slate-100 drop-shadow">
                      <span className="rounded bg-black/65 px-2 py-0.5 text-cyan-300">
                        {media?.cameraId ?? 'CAM-01'} · FR {String(currentFrame).padStart(3, '0')}/{totalFrames}
                      </span>
                      <span className="rounded bg-black/65 px-2 py-0.5 text-slate-200">
                        {addSecondsToTimestamp(fragment.timestamp, timeSec)}
                      </span>
                    </div>
                    {isCorruptedMoment && (
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-red-950/45 text-center">
                        <span className="rounded border border-red-400/70 bg-black/80 px-3 py-1 font-mono-tab text-xs font-semibold text-red-300">
                          FRAME CORRUPTION · SIGNAL DROPOUT
                        </span>
                      </div>
                    )}
                    {!reducedMotion && (
                      <div
                        className="pointer-events-none absolute inset-0 opacity-20"
                        style={{
                          backgroundImage:
                            'repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(0,0,0,0.6) 4px)',
                        }}
                      />
                    )}
                  </>
                )}
              </div>

              {/* Zoom / Pan / Playback Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/90 px-3.5 py-2 text-xs">
                <div className="flex items-center gap-1.5">
                  {mediaType === 'cctv' && (
                    <>
                      <button
                        type="button"
                        onClick={() => stepFrame(-1)}
                        className="rounded border border-slate-700 p-1 text-slate-300 hover:border-cyan-400 hover:text-cyan-200"
                        aria-label="Previous frame"
                      >
                        <SkipBack className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={togglePlay}
                        className="inline-flex items-center gap-1 rounded bg-cyan-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-cyan-400"
                        aria-label={playing ? 'Pause CCTV' : 'Play CCTV'}
                      >
                        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        {playing ? 'Pause' : 'Play'}
                      </button>
                      <button
                        type="button"
                        onClick={() => stepFrame(1)}
                        className="rounded border border-slate-700 p-1 text-slate-300 hover:border-cyan-400 hover:text-cyan-200"
                        aria-label="Next frame"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAnnotations((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] ${
                      showAnnotations
                        ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                        : 'border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Crosshair className="h-3 w-3" />
                    Markers
                  </button>
                </div>

                {mediaType === 'cctv' && durationSec > 0 && (
                  <div className="flex min-w-[140px] flex-1 items-center gap-2 px-2">
                    <input
                      type="range"
                      min={0}
                      max={durationSec}
                      step={1 / fps}
                      value={timeSec}
                      onChange={(e) => seekTo(Number(e.target.value))}
                      aria-label="Scrub CCTV timeline"
                      className="h-1.5 flex-1 cursor-pointer accent-cyan-400"
                    />
                    <span className="font-mono-tab text-[11px] text-slate-400">
                      {formatShortSec(timeSec)}/{formatShortSec(durationSec)}
                    </span>
                  </div>
                )}

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                    className="rounded border border-slate-700 p-1 text-slate-300 hover:border-cyan-400"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="font-mono-tab w-11 text-center text-[11px] text-slate-300">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                    className="rounded border border-slate-700 p-1 text-slate-300 hover:border-cyan-400"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                    className="rounded border border-slate-700 p-1 text-slate-400 hover:text-slate-100"
                    aria-label="Reset zoom"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </>
          ) : mediaType === 'audio' ? (
            <div className="flex flex-1 flex-col justify-between p-5">
              <div>
                <div className="mb-3 flex items-center justify-between font-mono-tab text-xs text-emerald-300">
                  <span>{media?.cameraId ?? 'AUDIO CHANNEL'} · SYNTH PLAYBACK</span>
                  <span>
                    {formatShortSec(timeSec)} / {formatShortSec(durationSec)}
                  </span>
                </div>

                {/* Clickable Waveform Bar Display */}
                <div
                  className="relative flex h-36 cursor-pointer items-center gap-[3px] rounded-md border border-slate-800 bg-slate-950/90 px-3 py-4"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    seekTo(pct * durationSec);
                  }}
                  role="slider"
                  aria-label="Audio waveform scrub"
                  aria-valuemin={0}
                  aria-valuemax={durationSec}
                  aria-valuenow={Math.round(timeSec)}
                >
                  {waveformBars.map((bar, i) => {
                    const barPct = i / waveformBars.length;
                    const passed = barPct <= timeSec / Math.max(0.1, durationSec);
                    return (
                      <span
                        key={i}
                        style={{ height: `${bar.height}%` }}
                        className={`flex-1 rounded-sm transition-colors ${
                          bar.isAnom
                            ? passed
                              ? 'bg-red-400'
                              : 'bg-red-500/45'
                            : passed
                              ? 'bg-emerald-400'
                              : 'bg-slate-700'
                        }`}
                      />
                    );
                  })}
                  <div
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-cyan-300"
                    style={{ left: `${(timeSec / Math.max(0.1, durationSec)) * 100}%` }}
                  />
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {playing ? 'Pause Clip' : 'Play Forensic Audio'}
                  </button>
                  <button
                    type="button"
                    onClick={() => seekTo(0)}
                    className="rounded border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-500"
                  >
                    Restart
                  </button>
                  {Boolean(media?.corruptedFrames?.length) && (
                    <span className="ml-auto text-[11px] font-medium text-red-400">
                      Signal anomalies flagged on waveform
                    </span>
                  )}
                </div>
              </div>

              {/* Synchronized Clickable Transcript */}
              {media?.transcript && media.transcript.length > 0 && (
                <div className="mt-5 space-y-1.5 border-t border-slate-800 pt-4">
                  <p className="font-mono-tab text-[11px] uppercase tracking-wider text-slate-400">
                    Synchronized Transcript
                  </p>
                  {media.transcript.map((line, i) => {
                    const nextTime = media.transcript![i + 1]?.timeSec ?? durationSec + 1;
                    const active = timeSec >= line.timeSec && timeSec < nextTime;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => seekTo(line.timeSec)}
                        className={`flex w-full items-start gap-3 rounded border px-2.5 py-1.5 text-left text-xs transition-colors ${
                          active
                            ? 'border-emerald-400/60 bg-emerald-950/40 text-emerald-100'
                            : 'border-transparent hover:border-slate-800 hover:bg-slate-900/60 text-slate-300'
                        }`}
                      >
                        <span className="font-mono-tab shrink-0 text-slate-500">
                          {formatShortSec(line.timeSec)}
                        </span>
                        <span className="font-mono-tab shrink-0 font-semibold text-cyan-300">
                          {line.speaker}:
                        </span>
                        <span>{line.text}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : mediaType === 'sensor' && media?.telemetryPoints ? (
            <div className="flex flex-1 flex-col justify-between p-5">
              <div>
                <div className="mb-3 flex items-center justify-between font-mono-tab text-xs text-cyan-300">
                  <span>TELEMETRY READOUT ({media.telemetryUnit ?? 'units'})</span>
                  <span>SENSOR BUS VERIFIED</span>
                </div>
                <div className="rounded-md border border-slate-800 bg-slate-950/90 p-4">
                  <svg viewBox="0 0 560 210" className="h-48 w-full">
                    {(() => {
                      const pts = media.telemetryPoints!;
                      const maxVal = Math.max(
                        ...pts.map((p) => Math.max(p.value, p.threshold ?? 0)),
                        1
                      ) * 1.15;
                      const xAt = (idx: number) => 48 + (idx / Math.max(1, pts.length - 1)) * 484;
                      const yAt = (v: number) => 170 - (v / maxVal) * 140;
                      const threshold = pts[0]?.threshold;
                      const polyline = pts.map((p, i) => `${xAt(i)},${yAt(p.value)}`).join(' ');
                      return (
                        <>
                          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                            <line
                              key={t}
                              x1="44"
                              y1={170 - t * 140}
                              x2="538"
                              y2={170 - t * 140}
                              stroke="rgba(148,163,184,0.12)"
                            />
                          ))}
                          {typeof threshold === 'number' && (
                            <>
                              <line
                                x1="44"
                                y1={yAt(threshold)}
                                x2="538"
                                y2={yAt(threshold)}
                                stroke="#f59e0b"
                                strokeDasharray="6 4"
                                strokeWidth="1.5"
                              />
                              <text
                                x="534"
                                y={yAt(threshold) - 6}
                                textAnchor="end"
                                fill="#fbbf24"
                                fontSize="10"
                                fontFamily="monospace"
                              >
                                THRESHOLD {threshold} {media.telemetryUnit}
                              </text>
                            </>
                          )}
                          <polyline fill="none" stroke="#22d3ee" strokeWidth="2.5" points={polyline} />
                          {pts.map((p, i) => (
                            <g key={i}>
                              <circle cx={xAt(i)} cy={yAt(p.value)} r="4.5" fill="#22d3ee" />
                              <text
                                x={xAt(i)}
                                y={yAt(p.value) - 10}
                                textAnchor="middle"
                                fill="#e2e8f0"
                                fontSize="10"
                                fontFamily="monospace"
                              >
                                {p.value}
                              </text>
                              <text
                                x={xAt(i)}
                                y="192"
                                textAnchor="middle"
                                fill="#94a3b8"
                                fontSize="10"
                                fontFamily="monospace"
                              >
                                {p.label}
                              </text>
                            </g>
                          ))}
                        </>
                      );
                    })()}
                  </svg>
                </div>
              </div>
              {media.reportLines && (
                <pre className="mt-4 overflow-x-auto rounded border border-slate-800 bg-slate-950/70 p-3 font-mono-tab text-[11px] leading-relaxed text-slate-300">
                  {media.reportLines.join('\n')}
                </pre>
              )}
            </div>
          ) : (
            <div className="flex flex-1 flex-col p-5">
              <div className="flex-1 rounded-md border border-slate-700/80 bg-[#e9e4d7] p-5 text-slate-900 shadow-inner">
                <div className="mb-3 flex items-center justify-between border-b border-slate-400/70 pb-2 font-mono-tab text-[11px] text-slate-600">
                  <span>ARCHIVE EXHIBIT // {fragment.key}</span>
                  <span>{fragment.timestamp}</span>
                </div>
                <pre className="whitespace-pre-wrap font-mono-tab text-xs leading-6 text-slate-900">
                  {(media?.reportLines ?? [fragment.title.toUpperCase(), '', fragment.content]).join('\n')}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Right: Forensic Findings, Metadata, Annotations & Actions */}
        <div className="flex flex-col justify-between gap-4 p-4">
          <div className="space-y-4">
            <div>
              <p className="font-mono-tab text-[10px] uppercase tracking-wider text-slate-400">
                Forensic Summary
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-200">{fragment.content}</p>
            </div>

            {activeNote && (
              <div
                className={`rounded border p-2.5 text-xs ${
                  activeNote.suspicious
                    ? 'border-amber-500/50 bg-amber-950/30 text-amber-100'
                    : 'border-cyan-500/40 bg-cyan-950/25 text-cyan-100'
                }`}
              >
                <p className="font-semibold">{activeNote.label}</p>
                <p className="mt-1 text-[11px] leading-relaxed opacity-90">{activeNote.note}</p>
              </div>
            )}

            {media?.investigationMeta && (
              <div className="border-t border-slate-800 pt-3">
                <p className="mb-2 font-mono-tab text-[10px] uppercase tracking-wider text-slate-400">
                  Record Metadata
                </p>
                <dl className="space-y-1.5 text-[11px]">
                  {Object.entries(media.investigationMeta).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500">{k}</dt>
                      <dd className="font-mono-tab text-right text-slate-200">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {fragment.verificationVerdict && (
              <div className={`rounded border px-3 py-2 text-xs font-semibold ${verdictStyle}`}>
                Archive Verdict: {fragment.verificationVerdict}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 border-t border-slate-800 pt-3">
            {canShare && isMine && !fragment.shared && !isRedacted && (
              <button
                type="button"
                onClick={() => onShare(fragment.instanceId)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share to Board
              </button>
            )}
            {canVerify && !fragment.verificationVerdict && !isRedacted && (
              <button
                type="button"
                onClick={() => onVerify(fragment.instanceId)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-400/60 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/25"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Verify ({verificationsLeft} left)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
