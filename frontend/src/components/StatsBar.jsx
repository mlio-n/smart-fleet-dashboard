import { memo } from 'react';

const CARDS = [
  { key: 'total', label: 'Toplam', valueClass: 'sf-stat-value' },
  { key: 'PENDING', label: 'Beklemede', valueClass: 'sf-stat-value' },
  { key: 'ANOMALY', label: 'Anomali', valueClass: 'sf-stat-value sf-stat-value--anomaly' },
  { key: 'RESOLVED_MANUALLY', label: 'Düzeltildi', valueClass: 'sf-stat-value sf-stat-value--resolved' },
  { key: 'ROUTED', label: 'Rotalandı', valueClass: 'sf-stat-value sf-stat-value--routed' },
];

function StatsBar({ stats, onFilter, activeFilter }) {
  return (
    <nav aria-label="Sipariş durum filtreleri" className="sf-stats">
      {CARDS.map(({ key, label, valueClass }) => {
        const isActive = activeFilter === (key === 'total' ? null : key);
        const count = stats[key] ?? 0;

        return (
          <button
            type="button"
            key={key}
            onClick={() => onFilter(key === 'total' ? null : key)}
            aria-pressed={isActive}
            className={`sf-stat-btn ${isActive ? 'is-active' : ''}`}
          >
            <span className="sf-stat-label">{label}</span>
            <span className={valueClass}>{count}</span>
          </button>
        );
      })}
    </nav>
  );
}

export default memo(StatsBar);
