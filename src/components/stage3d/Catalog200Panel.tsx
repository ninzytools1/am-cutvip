import React, { useMemo, useState } from 'react';
import { Check, RotateCcw, Search, Shuffle, Sparkles, X } from 'lucide-react';
import {
  ALL_CATALOG_FEATURES,
  CATALOG_CATEGORIES,
  TOTAL_3D_FEATURE_COUNT,
  filterCatalogFeatures,
  type CatalogCategoryId,
} from '../../core/catalog3d200';

interface Catalog200PanelProps {
  activeIds: string[];
  onToggleFeature: (id: string) => void;
  onResetAll: () => void;
  onRandomCombo: () => void;
}

export const Catalog200Panel: React.FC<Catalog200PanelProps> = ({
  activeIds,
  onToggleFeature,
  onResetAll,
  onRandomCombo,
}) => {
  const [category, setCategory] = useState<CatalogCategoryId | 'all' | 'active'>('all');
  const [query, setQuery] = useState('');

  const activeSet = useMemo(() => new Set(activeIds), [activeIds]);

  const filtered = useMemo(
    () => filterCatalogFeatures(category, query, activeSet),
    [category, query, activeSet]
  );

  const countByCat = useMemo(() => {
    const map: Record<string, number> = {};
    for (const f of ALL_CATALOG_FEATURES) {
      map[f.category] = (map[f.category] ?? 0) + 1;
    }
    return map;
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {/* Top Toolbar: Summary + Search + Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#38BDF8]" />
            Katalog {TOTAL_3D_FEATURE_COUNT} Fitur 3D Unik
          </span>
          <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded-md bg-[#1D2230] border border-[#334155] text-[#CBD5E1]">
            0 duplikat · {activeIds.length} aktif
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-64 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari fitur 3D (mis. spiral, salju, F045)..."
              aria-label="Cari fitur 3D"
              className="w-full min-h-[34px] pl-8 pr-7 rounded-xl bg-[#0D0F14] border border-[#252934] focus:border-[#38BDF8] outline-none text-xs text-[#F1F5F9] placeholder-[#64748B]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Hapus pencarian"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onRandomCombo}
            className="min-h-[34px] px-2.5 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Acak Kombo</span>
          </button>
          <button
            type="button"
            onClick={onResetAll}
            disabled={activeIds.length === 0}
            className="min-h-[34px] px-2.5 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#CBD5E1] disabled:opacity-40 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setCategory('all')}
          className={`shrink-0 min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
            category === 'all'
              ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
              : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1] hover:border-[#3B4254]'
          }`}
        >
          Semua ({TOTAL_3D_FEATURE_COUNT})
        </button>
        <button
          type="button"
          onClick={() => setCategory('active')}
          className={`shrink-0 min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
            category === 'active'
              ? 'bg-[#38BDF8] border-[#38BDF8] text-[#061018]'
              : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1] hover:border-[#3B4254]'
          }`}
        >
          Aktif ({activeIds.length})
        </button>
        {CATALOG_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              title={cat.description}
              className={`shrink-0 min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                active
                  ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                  : 'bg-[#0D0F14] border-[#252934] text-[#9CA3AF] hover:text-white hover:border-[#3B4254]'
              }`}
            >
              {cat.shortLabel} ({countByCat[cat.id] ?? 0})
            </button>
          );
        })}
      </div>

      {/* Scrollable Feature Grid (Clean, Zero Clutter) */}
      {filtered.length === 0 ? (
        <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-6 text-center text-xs text-[#9CA3AF]">
          {category === 'active'
            ? 'Belum ada fitur tambahan katalog yang diaktifkan. Pilih dari kategori lain atau klik "Acak Kombo".'
            : `Tidak ada fitur 3D yang cocok dengan pencarian "${query}".`}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 max-h-[380px] overflow-y-auto pr-1">
          {filtered.map((feat) => {
            const isOn = feat.isCore || activeSet.has(feat.id);
            const catMeta = CATALOG_CATEGORIES.find((c) => c.id === feat.category);
            return (
              <button
                key={feat.id}
                type="button"
                onClick={() => {
                  if (!feat.isCore) onToggleFeature(feat.id);
                }}
                aria-pressed={isOn}
                className={`text-left p-2.5 rounded-xl border transition-colors flex flex-col gap-1 ${
                  feat.isCore
                    ? 'bg-[#111520] border-[#263044] cursor-default'
                    : isOn
                    ? 'bg-[#162231] border-[#38BDF8] cursor-pointer'
                    : 'bg-[#0D0F14] border-[#1E222D] hover:border-[#3B4254] cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono-tabular text-[#64748B]">
                    {feat.code} · {catMeta?.shortLabel}
                  </span>
                  {feat.isCore ? (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#1E293B] text-[#94A3B8]">
                      Inti
                    </span>
                  ) : isOn ? (
                    <span className="w-4 h-4 rounded-full bg-[#38BDF8] text-[#051018] flex items-center justify-center shrink-0">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-[#334155] shrink-0" />
                  )}
                </div>
                <span
                  className={`text-xs font-semibold leading-snug ${
                    isOn && !feat.isCore ? 'text-[#E0F2FE]' : 'text-[#F1F5F9]'
                  }`}
                >
                  {feat.label}
                </span>
                <span className="text-[10px] leading-relaxed text-[#9CA3AF]">
                  {feat.summary}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
