import { memo } from 'react';

function NavigationHUD({
  isNavigating,
  showRoutePreview,
  routes,
  currentStopIndex,
  deliveryStops = [],
  currentTargetStop,
  distanceToNextStop,
  onStartJourney,
  onExitNavigation,
  onClosePreview,
  onMarkDelivered,
}) {
  if (!isNavigating && !showRoutePreview) return null;

  const firstDeliveryStop = deliveryStops[0] || null;
  const totalKm = routes?.total_distance_m ? (routes.total_distance_m / 1000).toFixed(1) : null;
  const totalMins = routes?.total_distance_m ? Math.round((routes.total_distance_m / 1000) * 2.2) : null;

  return (
    <section aria-label="Sürücü navigasyon paneli" className="sf-hud sf-ticks">
      {totalKm && (
        <div className="sf-hud-banner">
          <span className="sf-hud-banner-title">Optimum dağıtım rotası</span>
          <span className="sf-hud-banner-meta">
            {totalKm} km / ~{totalMins} dk / {deliveryStops.length} durak
          </span>
        </div>
      )}

      {showRoutePreview && !isNavigating ? (
        <>
          <div className="sf-hud-head">
            <span className="sf-status-tag sf-status-tag--routed">Rota hazır</span>
            <button type="button" onClick={onClosePreview} className="sf-btn sf-btn--sm">
              Kapat
            </button>
          </div>

          <div>
            <h2 className="sf-hud-target-name">
              {firstDeliveryStop?.customer_name || 'Dağıtım başlangıcı'}
            </h2>
            <p className="sf-hud-target-addr">
              {firstDeliveryStop?.raw_address || 'Merkez Dağıtım Deposu'}
            </p>
          </div>

          <div className="sf-metric-grid">
            <div className="sf-metric-cell">
              <span className="sf-metric-label">Mesafe</span>
              <span className="sf-metric-val">{distanceToNextStop} km</span>
            </div>
            <div className="sf-metric-cell">
              <span className="sf-metric-label">Tahmini varış</span>
              <span className="sf-metric-val sf-metric-val--accent">
                ~{Math.max(1, Math.round(distanceToNextStop * 2.2))} dk
              </span>
            </div>
            <div className="sf-metric-cell">
              <span className="sf-metric-label">Ağırlık</span>
              <span className="sf-metric-val">{firstDeliveryStop?.weight_kg ?? 1} kg</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onStartJourney(routes)}
            className="sf-btn sf-btn--primary sf-btn--full"
          >
            Yolculuğa başla
          </button>
        </>
      ) : currentStopIndex >= deliveryStops.length ? (
        <div className="sf-hud-complete">
          <div className="sf-hud-complete-mark">
            <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="square" strokeLinejoin="miter" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="sf-hud-target-name">Rota tamamlandı</h2>
          <p className="sf-state-copy">
            Tüm paketler teslim edildi. Depoya dönüş rotasını tamamlayabilir veya ana panele dönebilirsiniz.
          </p>
          <button
            type="button"
            onClick={onExitNavigation}
            className="sf-btn sf-btn--primary sf-btn--full"
          >
            Ana görünüme dön
          </button>
        </div>
      ) : (
        <>
          <div className="sf-hud-head">
            <span className="sf-status-tag sf-status-tag--pending">
              Durak {currentStopIndex + 1} / {deliveryStops.length}
            </span>
            <button type="button" onClick={onExitNavigation} className="sf-btn sf-btn--sm sf-btn--danger">
              Sürüşten çık
            </button>
          </div>

          <div>
            <h2 className="sf-hud-target-name">{currentTargetStop?.customer_name}</h2>
            <p className="sf-hud-target-addr">{currentTargetStop?.raw_address}</p>
          </div>

          <div className="sf-metric-grid">
            <div className="sf-metric-cell">
              <span className="sf-metric-label">Mesafe</span>
              <span className="sf-metric-val">{distanceToNextStop} km</span>
            </div>
            <div className="sf-metric-cell">
              <span className="sf-metric-label">Tahmini varış</span>
              <span className="sf-metric-val sf-metric-val--accent">
                ~{Math.max(1, Math.round(distanceToNextStop * 2.2))} dk
              </span>
            </div>
            <div className="sf-metric-cell">
              <span className="sf-metric-label">Ağırlık</span>
              <span className="sf-metric-val">{currentTargetStop?.weight_kg ?? 1} kg</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onMarkDelivered}
            className="sf-btn sf-btn--primary sf-btn--full"
          >
            Teslim edildi
          </button>
        </>
      )}
    </section>
  );
}

export default memo(NavigationHUD);
