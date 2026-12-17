import { memo } from 'react';

const STATUS_CONFIG = {
  PENDING: {
    label: 'Beklemede',
    badge: 'bg-zinc-100 text-zinc-700 border border-zinc-200/70 rounded-full px-2.5 py-0.5 text-xs font-medium',
  },
  ANOMALY: {
    label: 'Anomali',
    badge: 'bg-rose-50 text-rose-700 border border-rose-200/60 rounded-full px-2.5 py-0.5 text-xs font-medium',
  },
  RESOLVED_MANUALLY: {
    label: 'Düzeltildi',
    badge: 'bg-amber-50 text-amber-800 border border-amber-200/60 rounded-full px-2.5 py-0.5 text-xs font-medium',
  },
  ROUTED: {
    label: 'Rotalandı',
    badge: 'bg-green-50 text-green-800 border border-green-200/70 rounded-full px-2.5 py-0.5 text-xs font-medium',
  },
  DELIVERED: {
    label: 'Teslim Edildi',
    badge: 'bg-green-100 text-green-900 border border-green-300/60 rounded-full px-2.5 py-0.5 text-xs font-medium',
  },
};

function OrderCard({
  order,
  onResolve,
  onRetry,
  onDelete,
  isSelected,
  onSelect,
  scale = 1,
}) {
  const isGeocoding =
    order.status === 'PENDING' && (order.latitude == null || order.longitude == null);
  const config = isGeocoding
    ? {
        label: 'Konumlandırılıyor...',
        badge:
          'bg-sky-50 text-sky-700 border border-sky-200/70 rounded-full px-2.5 py-0.5 text-xs font-medium animate-pulse',
      }
    : STATUS_CONFIG[order.status] || STATUS_CONFIG.PENDING;

  // Proportional sizing based on sidebar scale factor
  const titleSize = Math.round(15 * scale);
  const addressSize = Math.round(12 * scale);
  const metaSize = Math.round(11 * scale);
  const badgeSize = Math.round(10.5 * scale);
  const pad = Math.round(20 * scale);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect?.(order)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelect?.(order);
        }
      }}
      style={{
        padding: `${pad}px`,
      }}
      className={`group relative flex flex-col justify-between gap-4 w-full p-6 rounded-3xl glass-card border border-white/60 transition-all duration-200 cursor-pointer select-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 ${
        isSelected
          ? 'ring-2 ring-green-600 !bg-green-50/70 shadow-2xl shadow-green-900/15 scale-[1.01]'
          : 'shadow-xl shadow-green-900/10 hover:shadow-2xl hover:shadow-green-900/15 hover:!bg-white/75 hover:scale-[1.008]'
      }`}
    >
      <div>
        {/* Top Header: ID & Status Badge */}
        <div className="flex items-center justify-between mb-2">
          <span
            className="font-medium text-zinc-500"
            style={{ fontSize: `${metaSize}px` }}
          >
            #{order.id}
          </span>

          <div className="flex items-center gap-1.5">
            <span
              className={config.badge}
              style={{
                fontSize: `${badgeSize}px`,
                padding: `${Math.round(2 * scale)}px ${Math.round(8 * scale)}px`,
              }}
            >
              {config.label}
            </span>

            <button
              type="button"
              title="Siparişi Sil"
              aria-label={`Sipariş #${order.id} sil`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete?.(order.id);
              }}
              className="opacity-80 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 focus-visible:opacity-100 p-1.5 text-zinc-500 hover:text-rose-600 rounded-lg hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 transition cursor-pointer"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
            </button>
          </div>
        </div>

        {/* Customer Name (Proportionally scales with sidebar width) */}
        <h3
          className="font-semibold text-zinc-900 leading-snug tracking-tight"
          style={{ fontSize: `${titleSize}px` }}
        >
          {order.customer_name}
        </h3>

        {/* Address */}
        <p
          className="text-zinc-600 line-clamp-2 mt-1 leading-relaxed break-words"
          style={{ fontSize: `${addressSize}px` }}
        >
          {order.raw_address}
        </p>
      </div>

      {/* Footer Info & Buttons */}
      <div
        className="border-t border-zinc-200/60 flex items-center justify-between gap-2 flex-wrap text-zinc-600"
        style={{
          marginTop: `${Math.round(10 * scale)}px`,
          paddingTop: `${Math.round(8 * scale)}px`,
          fontSize: `${metaSize}px`,
        }}
      >
        <div className="flex items-center gap-1.5 font-medium">
          <span>
            Rank: <strong className="text-zinc-800 font-semibold">{order.place_rank ?? '—'}</strong>
          </span>
          <span aria-hidden="true">•</span>
          <span>
            <strong className="text-zinc-800 font-semibold">{order.weight}</strong> kg
          </span>
        </div>

        {order.status === 'ANOMALY' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              title="Yeniden tara"
              onClick={(e) => {
                e.stopPropagation();
                onRetry?.(order.id);
              }}
              style={{ fontSize: `${metaSize}px` }}
              className="font-medium rounded-2xl bg-zinc-50 hover:bg-zinc-100 text-zinc-700 border border-zinc-200/80 px-3.5 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 transition cursor-pointer"
            >
              Yeniden Tara
            </button>
            <button
              type="button"
              title="Koordinat çöz"
              onClick={(e) => {
                e.stopPropagation();
                onResolve?.(order);
              }}
              style={{ fontSize: `${metaSize}px` }}
              className="font-medium rounded-2xl bg-green-700 hover:bg-green-800 text-white px-4 py-2 shadow-md shadow-green-900/10 transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 cursor-pointer"
            >
              Çöz
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(OrderCard);
