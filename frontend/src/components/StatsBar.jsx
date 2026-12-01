import { memo } from 'react';

const CARDS = [
  { key: 'total',              label: 'Toplam Sipariş',  textColor: 'text-zinc-950',      bgColor: 'bg-green-100/80 border-green-500/80 shadow-sm' },
  { key: 'PENDING',            label: 'Beklemede',       textColor: 'text-zinc-900',      bgColor: 'bg-zinc-200/80 border-zinc-400/80 shadow-sm' },
  { key: 'ANOMALY',            label: 'Anomali',         textColor: 'text-rose-700',      bgColor: 'bg-rose-100/80 border-rose-300 shadow-sm' },
  { key: 'RESOLVED_MANUALLY',  label: 'Düzeltildi',      textColor: 'text-amber-800',     bgColor: 'bg-amber-100/80 border-amber-300 shadow-sm' },
  { key: 'ROUTED',             label: 'Rotalandı',       textColor: 'text-green-800',     bgColor: 'bg-green-100/80 border-green-500/80 shadow-sm' },
];

function StatsBar({ stats, onFilter, activeFilter }) {
  return (
    <header className="flex items-center gap-2.5 sm:gap-3 px-3.5 sm:px-4 py-2 sm:py-2.5 glass-panel rounded-2xl z-20 relative shadow-[0_16px_40px_-10px_rgba(0,0,0,0.15)] max-w-full overflow-x-auto no-scrollbar">
      {/* Specular top reflection highlight */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent pointer-events-none" />

      {/* Live Status Tag */}
      <div className="hidden sm:flex items-center gap-2 pr-3 border-r border-zinc-200/70 shrink-0">
        <span className="flex h-2.5 w-2.5 relative">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-600"></span>
        </span>
        <span className="text-[11px] font-black uppercase tracking-wider text-zinc-700">
          Filo Durumu
        </span>
      </div>

      {/* Metric Filter Buttons */}
      <div className="flex items-center gap-2 shrink-0">
        {CARDS.map(({ key, label, textColor, bgColor }) => {
          const isActive = activeFilter === (key === 'total' ? null : key);
          const count = stats[key] ?? 0;

          return (
            <button
              type="button"
              key={key}
              onClick={() => onFilter(key === 'total' ? null : key)}
              aria-pressed={isActive}
              className={`shrink-0 flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl border backdrop-blur-md transition-all duration-200 apple-spring cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 ${
                isActive
                  ? `${bgColor} font-black ring-2 ring-green-600 shadow-md scale-[1.02]`
                  : 'glass-panel-subtle text-zinc-800 hover:bg-white/80 hover:shadow-sm'
              }`}
            >
              <span className="text-[10px] font-bold text-zinc-600 uppercase tracking-wide">{label}:</span>
              <span className={`text-sm sm:text-base font-black ${textColor}`}>{count}</span>
            </button>
          );
        })}
      </div>
    </header>
  );
}

export default memo(StatsBar);
