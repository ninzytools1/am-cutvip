import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Film,
  Image as ImageIcon,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
} from 'lucide-react';
import type { StageAudioAnalyzer } from '../../core/audioAnalyzer';
import {
  ANATOMICAL_GROUP_META,
  POSE_PRESETS,
  createNeutralPoseMap,
  type CameraEaseId,
  type CameraShotKeyframe,
  type CustomBackdropConfig,
  type GroupPoseMap,
  type PosePresetId,
  type PostFxConfig,
  type VideoBackdropMode,
} from '../../core/stage3dStudioPro';
import type { GroupId } from '../../core/types';

// ---------------------------------------------------------------------------
// #4 Per-Group 3D Layer Pose Panel
// ---------------------------------------------------------------------------
interface PoseRigPanelProps {
  groupPoses: GroupPoseMap;
  onChange: (next: GroupPoseMap) => void;
}

export const PoseRigPanel: React.FC<PoseRigPanelProps> = ({ groupPoses, onChange }) => {
  const [selectedGroup, setSelectedGroup] = useState<GroupId>('A');
  const [activePreset, setActivePreset] = useState<PosePresetId>('neutral');
  const activeVals = groupPoses[selectedGroup];

  const updateField = (field: 'rx' | 'ry' | 'rz' | 'zOffset', val: number) => {
    setActivePreset('neutral');
    onChange({
      ...groupPoses,
      [selectedGroup]: {
        ...activeVals,
        [field]: val,
      },
    });
  };

  return (
    <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
          <Wand2 className="w-3.5 h-3.5" />
          <span>Pose Per-Grup 3D (A–G)</span>
        </span>
        <button
          type="button"
          onClick={() => {
            setActivePreset('neutral');
            onChange(createNeutralPoseMap());
          }}
          className="text-[10px] font-semibold text-[#94A3B8] hover:text-white cursor-pointer flex items-center gap-1"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      {/* Quick Pose Presets */}
      <div className="grid grid-cols-5 gap-1">
        {POSE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              setActivePreset(p.id);
              onChange({
                A: { ...p.map.A },
                B: { ...p.map.B },
                C: { ...p.map.C },
                D: { ...p.map.D },
                E: { ...p.map.E },
                F: { ...p.map.F },
                G: { ...p.map.G },
              });
            }}
            className={`min-h-[30px] px-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
              activePreset === p.id
                ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Anatomical Group Selector */}
      <div className="grid grid-cols-7 gap-1">
        {ANATOMICAL_GROUP_META.map((g) => (
          <button
            key={g.id}
            type="button"
            title={g.label}
            onClick={() => setSelectedGroup(g.id)}
            className={`min-h-[28px] rounded-md border text-[10px] font-bold cursor-pointer ${
              selectedGroup === g.id
                ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                : 'bg-[#12141A] border-[#252934] text-[#94A3B8] hover:text-white'
            }`}
          >
            {g.id}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2.5 text-[11px]">
        <label className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#CBD5E1]">Rot X ({selectedGroup})</span>
            <span className="font-mono-tabular text-[#9CA3AF]">{activeVals.rx}°</span>
          </div>
          <input
            type="range"
            min={-40}
            max={40}
            step={1}
            value={activeVals.rx}
            onChange={(e) => updateField('rx', Number(e.target.value))}
            className="w-full accent-[#F1F5F9]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#CBD5E1]">Rot Y ({selectedGroup})</span>
            <span className="font-mono-tabular text-[#9CA3AF]">{activeVals.ry}°</span>
          </div>
          <input
            type="range"
            min={-55}
            max={55}
            step={1}
            value={activeVals.ry}
            onChange={(e) => updateField('ry', Number(e.target.value))}
            className="w-full accent-[#F1F5F9]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#CBD5E1]">Rot Z ({selectedGroup})</span>
            <span className="font-mono-tabular text-[#9CA3AF]">{activeVals.rz}°</span>
          </div>
          <input
            type="range"
            min={-40}
            max={40}
            step={1}
            value={activeVals.rz}
            onChange={(e) => updateField('rz', Number(e.target.value))}
            className="w-full accent-[#F1F5F9]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#CBD5E1]">Depth Z</span>
            <span className="font-mono-tabular text-[#9CA3AF]">
              {activeVals.zOffset.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={-0.6}
            max={0.6}
            step={0.02}
            value={activeVals.zOffset}
            onChange={(e) => updateField('zOffset', Number(e.target.value))}
            className="w-full accent-[#F1F5F9]"
          />
        </label>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// #8 Custom Curved Backdrop Skybox / Photo Panel
// ---------------------------------------------------------------------------
interface CustomBackdropPanelProps {
  backdrop: CustomBackdropConfig;
  onChange: (partial: Partial<CustomBackdropConfig>) => void;
  onStatus?: (msg: string) => void;
}

export const CustomBackdropPanel: React.FC<CustomBackdropPanelProps> = ({
  backdrop,
  onChange,
  onStatus,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({
          imageDataUrl: reader.result,
          fileName: file.name,
          enabled: true,
        });
        onStatus?.(`Latar kustom "${file.name}" dipasang ke layar lengkung 3D.`);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
          <ImageIcon className="w-3.5 h-3.5" />
          <span>Latar Foto / Skybox Lengkung</span>
        </span>
        <label className="flex items-center gap-1.5 text-[10px] text-[#E2E8F0] cursor-pointer">
          <input
            type="checkbox"
            checked={backdrop.enabled}
            disabled={!backdrop.imageDataUrl}
            onChange={(e) => onChange({ enabled: e.target.checked })}
            className="accent-[#F1F5F9]"
          />
          <span>Aktif</span>
        </label>
      </div>

      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleUpload}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="min-h-[34px] flex-1 px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="truncate">
            {backdrop.fileName ? backdrop.fileName : 'Unggah Foto Latar (PNG/JPG)'}
          </span>
        </button>
        {backdrop.imageDataUrl && (
          <button
            type="button"
            aria-label="Hapus latar kustom"
            onClick={() => {
              onChange({ imageDataUrl: null, fileName: null, enabled: false });
              onStatus?.('Latar kustom dihapus.');
            }}
            className="min-h-[34px] px-2.5 rounded-xl bg-[#12141A] border border-[#252934] text-[#9CA3AF] hover:text-white cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 text-[11px]">
        <label className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#CBD5E1]">Lengkungan</span>
            <span className="font-mono-tabular text-[#9CA3AF]">{backdrop.curveDeg}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={160}
            step={5}
            value={backdrop.curveDeg}
            onChange={(e) => onChange({ curveDeg: Number(e.target.value) })}
            className="w-full accent-[#F1F5F9]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#CBD5E1]">Jarak</span>
            <span className="font-mono-tabular text-[#9CA3AF]">
              {backdrop.distance.toFixed(1)}m
            </span>
          </div>
          <input
            type="range"
            min={2.5}
            max={8}
            step={0.1}
            value={backdrop.distance}
            onChange={(e) => onChange({ distance: Number(e.target.value) })}
            className="w-full accent-[#F1F5F9]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#CBD5E1]">Skala</span>
            <span className="font-mono-tabular text-[#9CA3AF]">{backdrop.scale.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.6}
            max={2.4}
            step={0.05}
            value={backdrop.scale}
            onChange={(e) => onChange({ scale: Number(e.target.value) })}
            className="w-full accent-[#F1F5F9]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#CBD5E1]">Opasitas</span>
            <span className="font-mono-tabular text-[#9CA3AF]">
              {Math.round(backdrop.opacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={backdrop.opacity}
            onChange={(e) => onChange({ opacity: Number(e.target.value) })}
            className="w-full accent-[#F1F5F9]"
          />
        </label>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// #2 Audio Visualizer 3D (Live Music Reactivity) Panel
// ---------------------------------------------------------------------------
interface AudioReactivePanelProps {
  analyzer: StageAudioAnalyzer;
  enabled: boolean;
  sensitivity: number;
  onChange: (partial: { audioReactiveEnabled?: boolean; audioSensitivity?: number }) => void;
  onStatus?: (msg: string) => void;
}

export const AudioReactivePanel: React.FC<AudioReactivePanelProps> = ({
  analyzer,
  enabled,
  sensitivity,
  onChange,
  onStatus,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const eqCanvasRef = useRef<HTMLCanvasElement>(null);
  const [fileName, setFileName] = useState<string | null>(analyzer.fileName);
  const [playing, setPlaying] = useState(analyzer.isPlaying());
  const [volume, setVolume] = useState(0.85);
  const [bands, setBands] = useState({ bass: 0, mid: 0, treble: 0 });

  // Lightweight ~12Hz EQ meter update decoupled from WebGL 60fps loop
  useEffect(() => {
    const id = window.setInterval(() => {
      const e = analyzer.current;
      setBands({
        bass: Math.round(e.bass * 100),
        mid: Math.round(e.mid * 100),
        treble: Math.round(e.treble * 100),
      });
      setPlaying(analyzer.isPlaying());

      const cv = eqCanvasRef.current;
      if (cv) {
        const ctx = cv.getContext('2d');
        if (ctx) {
          const bins = analyzer.sampleBins();
          ctx.clearRect(0, 0, cv.width, cv.height);
          const barCount = 24;
          const step = Math.max(1, Math.floor(bins.length / barCount));
          const barW = cv.width / barCount - 2;
          for (let i = 0; i < barCount; i++) {
            const v = bins[i * step] / 255;
            const h = Math.max(2, v * cv.height);
            ctx.fillStyle = i < 6 ? '#38bdf8' : i < 15 ? '#e2e8f0' : '#f472b6';
            ctx.fillRect(i * (barW + 2), cv.height - h, barW, h);
          }
        }
      }
    }, 85);
    return () => window.clearInterval(id);
  }, [analyzer]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const name = analyzer.loadFile(file);
    setFileName(name);
    onChange({ audioReactiveEnabled: true });
    const ok = await analyzer.play();
    setPlaying(ok);
    onStatus?.(
      ok
        ? `Musik "${name}" diputar — lampu, ring & kamera bereaksi ke bass!`
        : `Musik "${name}" dimuat. Klik Putar untuk memulai visualizer.`
    );
    e.target.value = '';
  };

  const togglePlay = async () => {
    if (!fileName) return;
    if (analyzer.isPlaying()) {
      analyzer.pause();
      setPlaying(false);
    } else {
      onChange({ audioReactiveEnabled: true });
      const ok = await analyzer.play();
      setPlaying(ok);
    }
  };

  return (
    <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
          <Music className="w-3.5 h-3.5" />
          <span>Audio Visualizer 3D (MP3/WAV)</span>
        </span>
        <label className="flex items-center gap-1.5 text-[10px] text-[#E2E8F0] cursor-pointer">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => onChange({ audioReactiveEnabled: e.target.checked })}
            className="accent-[#F1F5F9]"
          />
          <span>Reaktif</span>
        </label>
      </div>

      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="audio/*"
          onChange={handleUpload}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="min-h-[34px] flex-1 px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="truncate">{fileName ?? 'Unggah Lagu MP3 / WAV'}</span>
        </button>
        <button
          type="button"
          disabled={!fileName}
          onClick={togglePlay}
          aria-label={playing ? 'Jeda lagu' : 'Putar lagu'}
          className="min-h-[34px] px-3 rounded-xl bg-[#F1F5F9] text-[#090A0D] text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{playing ? 'Jeda' : 'Putar'}</span>
        </button>
      </div>

      <canvas
        ref={eqCanvasRef}
        width={300}
        height={32}
        className="w-full h-8 rounded-lg bg-[#07080C] border border-[#1E222D]"
        aria-label="Meter Spektrum Audio"
      />

      <div className="grid grid-cols-2 gap-2.5 text-[11px]">
        <label className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#CBD5E1]">Sensitivitas</span>
            <span className="font-mono-tabular text-[#9CA3AF]">{sensitivity.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={0.3}
            max={2.4}
            step={0.1}
            value={sensitivity}
            onChange={(e) => onChange({ audioSensitivity: Number(e.target.value) })}
            className="w-full accent-[#F1F5F9]"
          />
        </label>
        <label className="flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#CBD5E1] flex items-center gap-1">
              <Volume2 className="w-3 h-3" />
              Volume
            </span>
            <span className="font-mono-tabular text-[#9CA3AF]">{Math.round(volume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              analyzer.setVolume(v);
            }}
            className="w-full accent-[#F1F5F9]"
          />
        </label>
      </div>

      <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#94A3B8]">
        <span>Bass: {bands.bass}%</span>
        <span>Mid: {bands.mid}%</span>
        <span>Treble: {bands.treble}%</span>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// #7 Anime Post-FX (Bloom Glow, Vignette, RGB Glitch & Scanlines) Panel
// ---------------------------------------------------------------------------
interface PostFxAnimePanelProps {
  fx: PostFxConfig;
  onChange: (partial: Partial<PostFxConfig>) => void;
}

export const PostFxAnimePanel: React.FC<PostFxAnimePanelProps> = ({ fx, onChange }) => (
  <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
    <span className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
      <Sparkles className="w-3.5 h-3.5" />
      <span>Post-FX Anime (Bloom, Glitch &amp; Vignette)</span>
    </span>

    <div className="grid grid-cols-2 gap-2">
      <label className="flex items-center justify-between min-h-[34px] px-2.5 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#E2E8F0] cursor-pointer">
        <span>Bloom Glow</span>
        <input
          type="checkbox"
          checked={fx.bloomEnabled}
          onChange={(e) => onChange({ bloomEnabled: e.target.checked })}
          className="accent-[#F1F5F9]"
        />
      </label>
      <label className="flex items-center justify-between min-h-[34px] px-2.5 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#E2E8F0] cursor-pointer">
        <span>RGB Glitch</span>
        <input
          type="checkbox"
          checked={fx.glitchEnabled}
          onChange={(e) => onChange({ glitchEnabled: e.target.checked })}
          className="accent-[#F1F5F9]"
        />
      </label>
    </div>

    <div className="grid grid-cols-2 gap-2.5 text-[11px]">
      <label className="flex flex-col gap-1">
        <div className="flex justify-between">
          <span className="text-[#CBD5E1]">Kuat Bloom</span>
          <span className="font-mono-tabular text-[#9CA3AF]">
            {Math.round(fx.bloomStrength * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0.1}
          max={1.5}
          step={0.05}
          value={fx.bloomStrength}
          onChange={(e) => onChange({ bloomStrength: Number(e.target.value) })}
          className="w-full accent-[#F1F5F9]"
        />
      </label>
      <label className="flex flex-col gap-1">
        <div className="flex justify-between">
          <span className="text-[#CBD5E1]">Kuat Glitch</span>
          <span className="font-mono-tabular text-[#9CA3AF]">
            {Math.round(fx.glitchIntensity * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0.1}
          max={1}
          step={0.05}
          value={fx.glitchIntensity}
          onChange={(e) => onChange({ glitchIntensity: Number(e.target.value) })}
          className="w-full accent-[#F1F5F9]"
        />
      </label>
    </div>

    <div className="grid grid-cols-2 gap-2.5 items-center text-[11px]">
      <label className="flex flex-col gap-1">
        <div className="flex justify-between">
          <span className="text-[#CBD5E1]">Vignette</span>
          <span className="font-mono-tabular text-[#9CA3AF]">
            {Math.round(fx.vignetteStrength * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={fx.vignetteStrength}
          onChange={(e) => onChange({ vignetteStrength: Number(e.target.value) })}
          className="w-full accent-[#F1F5F9]"
        />
      </label>
      <label className="flex items-center justify-between min-h-[34px] px-2.5 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#E2E8F0] cursor-pointer">
        <span>Scanlines CRT</span>
        <input
          type="checkbox"
          checked={fx.scanlinesEnabled}
          onChange={(e) => onChange({ scanlinesEnabled: e.target.checked })}
          className="accent-[#F1F5F9]"
        />
      </label>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// #1 Multi-Shot Camera Keyframe Timeline Panel
// ---------------------------------------------------------------------------
interface MultiShotTimelinePanelProps {
  shots: CameraShotKeyframe[];
  timelineActive: boolean;
  timelinePlaying: boolean;
  timelineProgress: number;
  timelineDurationMs: number;
  onAddShot: (ease: CameraEaseId) => void;
  onOverwriteShot: (id: string) => void;
  onDeleteShot: (id: string) => void;
  onApplyShot: (shot: CameraShotKeyframe) => void;
  onChangeShotEase: (id: string, ease: CameraEaseId) => void;
  onClearShots: () => void;
  onTogglePlay: () => void;
  onScrub: (u: number) => void;
  onChangeDuration: (ms: number) => void;
  onExportXml: () => void;
}

export const MultiShotTimelinePanel: React.FC<MultiShotTimelinePanelProps> = ({
  shots,
  timelineActive,
  timelinePlaying,
  timelineProgress,
  timelineDurationMs,
  onAddShot,
  onOverwriteShot,
  onDeleteShot,
  onApplyShot,
  onChangeShotEase,
  onClearShots,
  onTogglePlay,
  onScrub,
  onChangeDuration,
  onExportXml,
}) => {
  const [nextEase, setNextEase] = useState<CameraEaseId>('easeInOut');

  return (
    <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5" />
          <span>Keyframe Timeline Multi-Shot ({shots.length} Shot)</span>
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Easing Shot Baru"
            value={nextEase}
            onChange={(e) => setNextEase(e.target.value as CameraEaseId)}
            className="min-h-[30px] px-2 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#E2E8F0]"
          >
            <option value="linear">Linear</option>
            <option value="easeInOut">Ease In/Out</option>
            <option value="whip">Whip AMV</option>
            <option value="bounce">Bounce</option>
          </select>
          <button
            type="button"
            onClick={() => onAddShot(nextEase)}
            className="min-h-[30px] px-2.5 rounded-lg bg-[#F1F5F9] text-[#090A0D] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Simpan Shot</span>
          </button>
          {shots.length > 0 && (
            <button
              type="button"
              onClick={onClearShots}
              className="min-h-[30px] px-2 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#9CA3AF] hover:text-white cursor-pointer"
            >
              Hapus Semua
            </button>
          )}
        </div>
      </div>

      {/* Shot List */}
      {shots.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#252934] px-3 py-2.5 text-[11px] text-[#94A3B8]">
          Atur sudut kamera bebas (Orbit/Geser/Zoom), lalu klik <strong>Simpan Shot</strong> untuk membuat Shot A, B, C dan transisi halus otomatis.
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {shots.map((s) => (
            <div
              key={s.id}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#12141A] border border-[#252934]"
            >
              <button
                type="button"
                onClick={() => onApplyShot(s)}
                className="text-[11px] font-bold text-[#F1F5F9] hover:underline cursor-pointer"
              >
                {s.label}
              </button>
              <select
                aria-label={`Easing ${s.label}`}
                value={s.ease}
                onChange={(e) => onChangeShotEase(s.id, e.target.value as CameraEaseId)}
                className="bg-[#090A0D] border border-[#252934] rounded px-1 py-0.5 text-[10px] text-[#CBD5E1]"
              >
                <option value="linear">Lin</option>
                <option value="easeInOut">Ease</option>
                <option value="whip">Whip</option>
                <option value="bounce">Bnc</option>
              </select>
              <button
                type="button"
                title={`Timpa ${s.label} dengan sudut sekarang`}
                onClick={() => onOverwriteShot(s.id)}
                className="text-[10px] text-[#94A3B8] hover:text-white cursor-pointer px-1"
              >
                Timpa
              </button>
              <button
                type="button"
                aria-label={`Hapus ${s.label}`}
                onClick={() => onDeleteShot(s.id)}
                className="text-[#94A3B8] hover:text-[#f87171] cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Playback & XML Export */}
      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#1E222D]">
        <button
          type="button"
          disabled={shots.length < 2}
          onClick={onTogglePlay}
          className="min-h-[34px] px-3 rounded-lg bg-[#181B23] border border-[#2F3545] text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer disabled:opacity-40"
        >
          {timelinePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{timelinePlaying ? 'Jeda' : 'Putar Multi-Shot'}</span>
        </button>

        <input
          type="range"
          aria-label="Scrubber Multi-Shot Timeline"
          min={0}
          max={1}
          step={0.005}
          disabled={shots.length < 2}
          value={timelineProgress}
          onChange={(e) => onScrub(Number(e.target.value))}
          className="flex-1 min-w-[120px] accent-[#F1F5F9] disabled:opacity-40"
        />

        <select
          aria-label="Durasi Multi-Shot"
          value={timelineDurationMs}
          onChange={(e) => onChangeDuration(Number(e.target.value))}
          className="min-h-[34px] px-2 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#E2E8F0]"
        >
          <option value={3000}>3 dtk</option>
          <option value={5000}>5 dtk</option>
          <option value={8000}>8 dtk</option>
        </select>

        <button
          type="button"
          disabled={shots.length < 2}
          onClick={onExportXml}
          className="min-h-[34px] px-3 rounded-lg bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] cursor-pointer disabled:opacity-40"
        >
          Ekspor XML Multi-Shot
        </button>
      </div>
      {timelineActive && shots.length >= 2 && (
        <div className="text-[10px] text-[#94A3B8]">
          Mode Timeline Multi-Shot aktif — seret kanvas untuk kembali ke kontrol bebas.
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// #6 Video WebM Export (Stage / Green Screen / Blue Screen / Alpha) Card
// ---------------------------------------------------------------------------
interface WebmExportCardProps {
  mode: VideoBackdropMode;
  previewMode: boolean;
  durationSec: number;
  isExporting: boolean;
  onChangeMode: (m: VideoBackdropMode) => void;
  onTogglePreview: (v: boolean) => void;
  onChangeDuration: (sec: number) => void;
  onRecordWebm: () => void;
}

export const WebmExportCard: React.FC<WebmExportCardProps> = ({
  mode,
  previewMode,
  durationSec,
  isExporting,
  onChangeMode,
  onTogglePreview,
  onChangeDuration,
  onRecordWebm,
}) => (
  <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
    <div className="flex items-center justify-between">
      <span className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
        <Film className="w-3.5 h-3.5" />
        <span>Video WebM (Chroma / Alpha)</span>
      </span>
      <label className="flex items-center gap-1 text-[10px] text-[#E2E8F0] cursor-pointer">
        <input
          type="checkbox"
          checked={previewMode}
          onChange={(e) => onTogglePreview(e.target.checked)}
          className="accent-[#F1F5F9]"
        />
        <span>Pratinjau</span>
      </label>
    </div>

    <div className="grid grid-cols-2 gap-1.5">
      {(
        [
          { id: 'stage', label: 'Stage Asli' },
          { id: 'green', label: 'Green Screen' },
          { id: 'blue', label: 'Blue Screen' },
          { id: 'alpha', label: 'Transparan' },
        ] as const
      ).map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => onChangeMode(m.id)}
          className={`min-h-[32px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
            mode === m.id
              ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
              : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>

    <div className="flex items-center gap-1.5">
      {[3, 5, 8].map((sec) => (
        <button
          key={sec}
          type="button"
          onClick={() => onChangeDuration(sec)}
          className={`min-h-[30px] flex-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
            durationSec === sec
              ? 'bg-[#1E293B] border-[#64748B] text-white'
              : 'bg-[#12141A] border-[#252934] text-[#9CA3AF]'
          }`}
        >
          {sec} dtk
        </button>
      ))}
    </div>

    <button
      type="button"
      disabled={isExporting}
      onClick={onRecordWebm}
      className="min-h-[38px] px-3 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] text-[#090A0D] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
    >
      <Film className="w-3.5 h-3.5" />
      <span>{isExporting ? 'Merekam WebM...' : 'Rekam Klip WebM'}</span>
    </button>
  </div>
);
