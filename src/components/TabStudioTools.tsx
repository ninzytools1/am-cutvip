import React, { useState } from 'react';
import { Box, Clapperboard, Eraser, Maximize2, Music } from 'lucide-react';
import type { SliceProject } from '../core/types';
import { Tab3DStage } from './Tab3DStage';
import { AutoLyricPanel } from './studio/AutoLyricPanel';
import { MangaCleanerPanel } from './studio/MangaCleanerPanel';
import { XmlResizerPanel } from './studio/XmlResizerPanel';
import { NinzyStudioApp } from '../ninzy/ui/NinzyStudioApp';

export type StudioToolId = 'resizer' | 'manga' | 'lyric' | 'stage3d' | 'ninzy3d';

interface TabStudioToolsProps {
  currentProjectXml: string;
  project: SliceProject | null;
  onLoadSampleAndSlice: () => void;
  onGoImport: () => void;
}

export const TabStudioTools: React.FC<TabStudioToolsProps> = ({
  currentProjectXml,
  project,
  onLoadSampleAndSlice,
  onGoImport,
}) => {
  const [activeTool, setActiveTool] = useState<StudioToolId>('resizer');

  const tools: Array<{ id: StudioToolId; label: string; icon: typeof Maximize2 }> = [
    { id: 'resizer', label: 'Resize XML', icon: Maximize2 },
    { id: 'manga', label: 'Teks Manga', icon: Eraser },
    { id: 'lyric', label: 'Lirik XML', icon: Music },
    { id: 'stage3d', label: 'Panggung 3D', icon: Box },
    { id: 'ninzy3d', label: 'NINZY 3D', icon: Clapperboard },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Studio Tool Switcher */}
      <div className="bg-[#12141A] border border-[#252934] rounded-2xl p-2 flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div className="px-2 py-1">
          <span className="text-xs font-semibold text-[#CBD5E1]">Studio Alat Editor AM</span>
        </div>
        <div
          role="tablist"
          aria-label="Pilih alat Studio AM"
          className="grid grid-cols-2 sm:grid-cols-5 gap-1 p-1 rounded-xl bg-[#0D0F14] border border-[#252934] md:min-w-[610px]"
        >
          {tools.map((tool) => {
            const Icon = tool.icon;
            const selected = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTool(tool.id)}
                className={`min-h-[42px] px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  tool.id === 'ninzy3d' ? 'col-span-2 sm:col-span-1 ' : ''
                }${
                  selected
                    ? tool.id === 'ninzy3d'
                      ? 'bg-[#8B5CF6] text-white'
                      : 'bg-[#F1F5F9] text-[#090A0D]'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {activeTool === 'resizer' && <XmlResizerPanel currentProjectXml={currentProjectXml} />}
      {activeTool === 'manga' && <MangaCleanerPanel />}
      {activeTool === 'lyric' && <AutoLyricPanel />}
      {activeTool === 'stage3d' && (
        <Tab3DStage
          project={project}
          onLoadSampleAndSlice={onLoadSampleAndSlice}
          onGoImport={onGoImport}
        />
      )}
      {activeTool === 'ninzy3d' && <NinzyStudioApp />}
    </div>
  );
};
