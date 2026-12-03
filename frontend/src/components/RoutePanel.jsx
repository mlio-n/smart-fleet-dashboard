import { memo, useState } from 'react';
import { exportRoutesGeoJSON, generateRoutes } from '../api';

function formatRouteError(err, fallback) {
  if (!err?.response) {
    return 'Sunucuya bağlanılamadı. Backend servisinin çalıştığından emin olun.';
  }
  const detail = typeof err.response.data?.detail === 'string' ? err.response.data.detail : '';
  if (detail.includes('No routable orders found')) {
    return 'Rotalanabilir sipariş bulunamadı. Geçerli konuma sahip bir sipariş ekleyin veya anomali siparişleri çözün.';
  }
  if (detail.includes('could not find any feasible solution')) {
    return 'Mevcut araç kapasitesiyle uygun bir rota oluşturulamadı.';
  }
  if (detail.includes('No active route plan found')) {
    return 'İndirilecek aktif bir rota bulunamadı. Önce rotaları hesaplayın.';
  }
  return fallback;
}

function RoutePanel({ routes, onRoutesGenerated, onStartJourney, onOpenPreview }) {
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(null);
  const [showGaParams, setShowGaParams] = useState(false);
  const [gaParams, setGaParams] = useState({
    population_size: '80',
    generations: '250',
    mutation_rate: '0.25',
    seed: '',
  });

  const FIXED_VEHICLES = 1;
  const FIXED_CAPACITY = 1000;

  const updateParam = (key) => (e) => {
    setGaParams((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = {
        num_vehicles: FIXED_VEHICLES,
        vehicle_capacity: FIXED_CAPACITY,
      };
      const pop = parseInt(gaParams.population_size, 10);
      const gen = parseInt(gaParams.generations, 10);
      const mut = parseFloat(gaParams.mutation_rate);
      const seedVal = gaParams.seed.trim() === '' ? null : parseInt(gaParams.seed, 10);

      if (!Number.isNaN(pop)) payload.population_size = pop;
      if (!Number.isNaN(gen)) payload.generations = gen;
      if (!Number.isNaN(mut)) payload.mutation_rate = mut;
      if (seedVal !== null && !Number.isNaN(seedVal)) payload.seed = seedVal;

      const data = await generateRoutes(payload);
      onRoutesGenerated?.(data);
    } catch (err) {
      setError(formatRouteError(err, 'Rota optimizasyonu başarısız oldu.'));
    } finally {
      setLoading(false);
    }
  };

  const handleExportGeoJSON = async () => {
    setDownloading(true);
    setError(null);
    try {
      const geojson = await exportRoutesGeoJSON();
      const blob = new Blob([JSON.stringify(geojson, null, 2)], {
        type: 'application/geo+json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'smart_fleet_route.geojson';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(formatRouteError(err, 'GeoJSON indirilemedi.'));
    } finally {
      setDownloading(false);
    }
  };

  const hasRoutes = Boolean(routes && (!Array.isArray(routes.routes) || routes.routes.length > 0));
  const primaryRoute = routes?.routes?.[0];
  const deliveryStopCount = primaryRoute?.stops
    ? primaryRoute.stops.filter((s) => s.node !== 'DEPOT').length
    : 0;
  const routeDuration = primaryRoute?.duration_minutes;
  const estimatedMins = routeDuration
    ? Math.round(routeDuration)
    : Math.round(((routes?.total_distance_m || 0) / 1000) * 2.2);

  const history = Array.isArray(routes?.history) ? routes.history : [];
  const firstHist = history[0];
  const lastHist = history[history.length - 1];

  const gaSummaryText = `GA: Pop ${gaParams.population_size || 80}, ${gaParams.generations || 250} nesil, Mut ${gaParams.mutation_rate || '0.25'}`;

  return (
    <section className="sf-route-panel" aria-label="Rota optimizasyonu">
      <div className="sf-route-head">
        <h2 className="sf-section-heading">Rota optimizasyonu</h2>
        <span className="sf-fleet-spec">1 araç / 1000 kg</span>
      </div>

      {!hasRoutes ? (
        <>
          <button
            type="button"
            onClick={() => setShowGaParams((v) => !v)}
            aria-expanded={showGaParams}
            className="sf-ga-toggle"
          >
            <span className="sf-ga-summary">{gaSummaryText}</span>
            <span className="sf-ga-toggle-label">
              <span>{showGaParams ? 'Ayarları gizle' : 'GA ayarları'}</span>
              <svg
                width="14"
                height="14"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="square"
                aria-hidden="true"
                className="sf-ga-chevron"
              >
                <path d="M5 8l5 5 5-5" />
              </svg>
            </span>
          </button>

          {showGaParams && (
            <div className="sf-ga-grid">
              <div className="sf-ga-field">
                <label htmlFor="ga-pop">Popülasyon</label>
                <input
                  id="ga-pop"
                  name="population_size"
                  type="number"
                  min="10"
                  max="2000"
                  value={gaParams.population_size}
                  onChange={updateParam('population_size')}
                  className="sf-input sf-input--mono"
                />
              </div>

              <div className="sf-ga-field">
                <label htmlFor="ga-gen">Nesil</label>
                <input
                  id="ga-gen"
                  name="generations"
                  type="number"
                  min="1"
                  max="5000"
                  value={gaParams.generations}
                  onChange={updateParam('generations')}
                  className="sf-input sf-input--mono"
                />
              </div>

              <div className="sf-ga-field">
                <label htmlFor="ga-mut">Mutasyon (0–1)</label>
                <input
                  id="ga-mut"
                  name="mutation_rate"
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={gaParams.mutation_rate}
                  onChange={updateParam('mutation_rate')}
                  className="sf-input sf-input--mono"
                />
              </div>

              <div className="sf-ga-field">
                <label htmlFor="ga-seed">Seed (opsiyonel)</label>
                <input
                  id="ga-seed"
                  name="seed"
                  type="number"
                  placeholder="3 sn sınır"
                  value={gaParams.seed}
                  onChange={updateParam('seed')}
                  className="sf-input sf-input--mono"
                />
              </div>

              <span className="sf-ga-note">
                Seed girilirse süre sınırı kalkar ve tüm nesiller tamamlanır.
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="sf-btn sf-btn--primary sf-btn--lg sf-btn--full"
          >
            {loading ? (
              <>
                <span className="sf-spinner sf-spinner--inline" aria-hidden="true" />
                <span>Rotalar hesaplanıyor…</span>
              </>
            ) : (
              <>
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="square"
                  aria-hidden="true"
                >
                  <path d="M5 4l11 6-11 6V4z" fill="currentColor" />
                </svg>
                <span>Rotaları hesapla</span>
              </>
            )}
          </button>

          {error && (
            <div role="alert" className="sf-banner sf-banner--error">
              {error}
            </div>
          )}
        </>
      ) : (
        <div className="sf-route-summary">
          <div className="sf-metric-grid">
            <div className="sf-metric-cell">
              <span className="sf-metric-label">Toplam mesafe</span>
              <span className="sf-metric-val sf-metric-val--accent">
                {(routes.total_distance_m / 1000).toFixed(1)} km
              </span>
            </div>
            <div className="sf-metric-cell">
              <span className="sf-metric-label">Tahmini süre</span>
              <span className="sf-metric-val">~{estimatedMins} dk</span>
            </div>
            <div className="sf-metric-cell">
              <span className="sf-metric-label">Durak</span>
              <span className="sf-metric-val">{deliveryStopCount}</span>
            </div>
          </div>

          {firstHist && lastHist && (
            <div className="sf-ga-convergence-line">
              Gen {firstHist.generation}: {(firstHist.best_fitness / 1000).toFixed(1)} km / Gen {lastHist.generation}: {(lastHist.best_fitness / 1000).toFixed(1)} km
            </div>
          )}

          {routes.unassigned_orders?.length > 0 && (
            <div className="sf-banner sf-banner--warn">
              {routes.unassigned_orders.length} sipariş araç kapasitesi nedeniyle atanamadı.
            </div>
          )}

          <div className="sf-action-row">
            <button
              type="button"
              onClick={() => {
                if (onOpenPreview) {
                  onOpenPreview();
                } else {
                  onStartJourney?.(routes);
                }
              }}
              className="sf-btn sf-btn--primary"
            >
              Yolculuk kartını aç
            </button>

            <button
              type="button"
              onClick={handleExportGeoJSON}
              disabled={downloading}
              className="sf-btn"
            >
              {downloading ? 'Hazırlanıyor…' : 'GeoJSON indir'}
            </button>
          </div>

          {error && (
            <div role="alert" className="sf-banner sf-banner--error">
              {error}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default memo(RoutePanel);
