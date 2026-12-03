import { memo } from 'react';
import { STATUS_LABELS, STATUS_TAG_CLASSES } from '../constants';

const STATUS_ROW_CLASSES = {
  PENDING: 'sf-order-row--pending',
  ANOMALY: 'sf-order-row--anomaly',
  RESOLVED_MANUALLY: 'sf-order-row--resolved',
  ROUTED: 'sf-order-row--routed',
  DELIVERED: 'sf-order-row--delivered',
};

function OrderCard({
  order,
  onResolve,
  onRetry,
  onDelete,
  isSelected,
  onSelect,
}) {
  const statusLabel = STATUS_LABELS[order.status] || STATUS_LABELS.PENDING;
  const statusClass = STATUS_TAG_CLASSES[order.status] || STATUS_TAG_CLASSES.PENDING;
  const rowStatusClass = STATUS_ROW_CLASSES[order.status] || '';
  const hasLocation = order.latitude != null && order.longitude != null;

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
      className={`sf-order-row ${rowStatusClass} ${isSelected ? 'is-selected' : ''}`}
    >
      <div className="sf-order-top">
        <span className="sf-order-id">#{order.id}</span>

        <div className="sf-order-right">
          <span className={statusClass}>{statusLabel}</span>

          <button
            type="button"
            title="Siparişi sil"
            aria-label={`Sipariş #${order.id} sil`}
            onClick={(e) => {
              e.stopPropagation();
              onDelete?.(order.id);
            }}
            className="sf-delete-btn"
          >
            <svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        </div>
      </div>

      <h3 className="sf-order-name">{order.customer_name}</h3>
      <p className="sf-order-address">{order.raw_address}</p>

      <div className="sf-order-footer">
        <div className="sf-order-meta">
          <span>
            <strong>{order.weight}</strong> kg
          </span>
          <span>
            Rank <strong>{order.place_rank ?? '—'}</strong>
          </span>
          {!hasLocation && <span className="sf-order-unlocated">Konum yok</span>}
        </div>

        {order.status === 'ANOMALY' && (
          <div className="sf-order-actions">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRetry?.(order.id);
              }}
              className="sf-btn sf-btn--sm"
            >
              Yeniden tara
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onResolve?.(order);
              }}
              className="sf-btn sf-btn--sm sf-btn--resolve"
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
