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

function RoutePanel({
  routes,
  remainingDistanceM,
  remainingDurationMins,
  remainingStopCount,
  deliveredCount = 0,
  pendingGeocodingCount = 0,
  onRoutesGenerated,
  onStartJourney,
  onOpenPreview,
}) {
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(null);

  const FIXED_VEHICLES = 1;
  const FIXED_CAPACITY = 1000;

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await generateRoutes({
        num_vehicles: FIXED_VEHICLES,
        vehicle_capacity: FIXED_CAPACITY,
      });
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

  const primaryStops = routes?.routes?.[0]?.stops;
  const fallbackStopCount = primaryStops
    ? primaryStops.filter((s) => s.node !== 'DEPOT').length
    : 0;
  const effectiveStopCount = remainingStopCount ?? fallbackStopCount;
  const hasRoutes = Boolean(
    routes && (!Array.isArray(routes.routes) || routes.routes.length > 0) && effectiveStopCount > 0
  );

  const displayDistanceM = remainingDistanceM ?? routes?.total_distance_m ?? 0;
  const routeDuration = routes?.routes?.[0]?.duration_minutes;
  const estimatedMins =
    remainingDurationMins ??
    (routeDuration ? Math.round(routeDuration) : Math.round((displayDistanceM / 1000) * 2.2));

  return (
    <div className="sticky bottom-0 bg-zinc-50/95 backdrop-blur-md border-t border-zinc-200/80 rounded-b-3xl p-4 shadow-sm z-10">
      {!hasRoutes ? (
        <>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="w-full bg-green-700 hover:bg-green-800 disabled:opacity-50 text-white font-medium py-3.5 px-6 rounded-2xl shadow-xl shadow-green-900/10 transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <span>
                {pendingGeocodingCount > 0
                  ? 'Konumlar bekleniyor & rota hesaplanıyor...'
                  : 'Rotalar Hesaplanıyor...'}
              </span>
            ) : (
              <span>Rotaları Hesapla</span>
            )}
          </button>

          {!loading && pendingGeocodingCount > 0 && (
            <p className="mt-2 text-[11px] text-sky-700 font-medium text-center">
              {pendingGeocodingCount} sipariş konumlandırılıyor — rota hesabında otomatik beklenecek.
            </p>
          )}

          {error && (
            <div className="mt-2.5 p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}
        </>
      ) : (
        <div className="rounded-3xl p-4 sm:p-5 bg-white/85 glass-card border border-green-200/80 text-zinc-800 shadow-xl shadow-green-900/10 flex flex-col gap-3">
          <div>
            <div className="flex items-center justify-between font-semibold text-zinc-900 text-xs">
              <span>
                {deliveredCount > 0
                  ? `Kalan Dağıtım Rotası (${effectiveStopCount} durak)`
                  : 'Dağıtım Rotası Hazır'}
              </span>
              <span className="text-green-700 font-bold">{(displayDistanceM / 1000).toFixed(1)} km</span>
            </div>

            <div className="mt-1 flex items-center justify-between text-xs text-zinc-600 font-medium">
              <span>Ortalama Sürüş Süresi:</span>
              <span className="font-semibold text-zinc-800">~{estimatedMins} dakika</span>
            </div>

            {routes.unassigned_orders?.length > 0 && (
              <p className="text-rose-700 font-medium text-xs mt-1.5">
                {routes.unassigned_orders.length} sipariş atanamadı (kapasite veya konum dışı).
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (onOpenPreview) {
                onOpenPreview();
              } else {
                onStartJourney?.(routes);
              }
            }}
            className="w-full rounded-2xl bg-green-700 hover:bg-green-800 text-white font-medium py-3.5 px-6 text-sm transition shadow-lg shadow-green-900/15 cursor-pointer flex items-center justify-center gap-2 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1"
          >
            Yolculuk Kartını Aç
          </button>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="w-full rounded-2xl bg-green-50 hover:bg-green-100/90 disabled:opacity-50 text-green-800 border border-green-300/80 font-semibold py-2.5 px-4 text-xs transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 cursor-pointer flex items-center justify-center gap-1.5"
          >
            {loading
              ? pendingGeocodingCount > 0
                ? 'Konumlar bekleniyor & rota hesaplanıyor...'
                : 'Rotalar Hesaplanıyor...'
              : 'Rotaları Yeniden Hesapla'}
          </button>

          {!loading && pendingGeocodingCount > 0 && (
            <p className="text-[11px] text-sky-700 font-medium text-center">
              {pendingGeocodingCount} sipariş konumlandırılıyor — rota hesabında otomatik beklenecek.
            </p>
          )}

          <button
            type="button"
            onClick={handleExportGeoJSON}
            disabled={downloading}
            className="w-full rounded-2xl bg-zinc-50 hover:bg-zinc-100 disabled:opacity-50 text-zinc-700 border border-zinc-200/80 font-medium py-2.5 px-4 text-xs transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 cursor-pointer flex items-center justify-center gap-1.5"
          >
            {downloading ? 'GeoJSON Hazırlanıyor...' : 'GeoJSON İndir'}
          </button>

          {error && (
            <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(RoutePanel);
