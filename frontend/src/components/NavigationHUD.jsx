import { memo } from 'react';
import FloatingWindow from './FloatingWindow';

function ExpandToggleButton({ isExpanded, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={isExpanded ? 'Küçült' : 'Büyüt'}
      aria-label={isExpanded ? 'Pencereyi küçült' : 'Pencereyi büyüt'}
      className="text-xs font-medium text-zinc-600 hover:text-zinc-900 px-2 py-1 rounded-lg hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 transition cursor-pointer shrink-0"
    >
      {isExpanded ? '⤡' : '⤢'}
    </button>
  );
}

function NavigationHUD({
  isNavigating,
  showRoutePreview,
  routes,
  currentStopIndex,
  deliveryStops = [],
  remainingStops,
  sessionStops,
  deliveredCount = 0,
  remainingDistanceM,
  remainingDurationMins,
  currentTargetStop,
  distanceToNextStop,
  sidebarWidth = 380,
  onStartJourney,
  onExitNavigation,
  onFinishRoute,
  onClosePreview,
  onMarkDelivered,
}) {
  if (!isNavigating && !showRoutePreview) return null;

  const stopsToPreview = remainingStops ?? deliveryStops;
  const activeSessionStops = sessionStops ?? stopsToPreview;
  const finishHandler = onFinishRoute || onExitNavigation;

  const primaryRoute = routes?.routes?.[0];
  const displayDistanceM = remainingDistanceM ?? routes?.total_distance_m ?? 0;
  const displayDistanceKm = (displayDistanceM / 1000).toFixed(1);
  const displayDurationMins =
    remainingDurationMins ??
    (primaryRoute?.duration_minutes
      ? Math.round(primaryRoute.duration_minutes)
      : Math.round((displayDistanceM / 1000) * 2.2));
  const remainingWeightKg = stopsToPreview.reduce((sum, s) => sum + (Number(s.weight_kg) || 0), 0);
  const formattedWeight = Number.isInteger(remainingWeightKg)
    ? String(remainingWeightKg)
    : remainingWeightKg.toFixed(1);
  const history = Array.isArray(routes?.history) ? routes.history : [];
  const firstGen = history[0];
  const lastGen = history[history.length - 1];
  const unassignedCount = routes?.unassigned_orders?.length || 0;

  const isRouteCompleted =
    (showRoutePreview && !isNavigating && stopsToPreview.length === 0) ||
    (isNavigating && currentStopIndex >= activeSessionStops.length);

  return (
    <FloatingWindow
      defaultWidth={560}
      minWidth={340}
      minHeight={250}
      anchorOffsetLeft={sidebarWidth + 28}
      defaultTop={76}
      zIndex={2000}
      ariaLabel="Yolculuk kartı"
      className="animate-fade-backdrop"
    >
      {({ isCustomHeight, isExpanded, toggleExpand }) => (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Total Route Mini Banner (only during active navigation) */}
          {isNavigating && (displayDistanceM > 0 || routes?.total_distance_m) && (
            <div
              data-drag-handle
              className="relative flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-zinc-700 glass-card rounded-xl px-4 py-2.5 mb-3.5 border border-white/60 cursor-grab active:cursor-grabbing select-none shrink-0"
            >
              <span className="flex items-center gap-2 text-green-800 font-semibold">
                <span className="w-2 h-2 rounded-full bg-green-600 inline-block animate-pulse"></span>
                Optimum Dağıtım Rotası
              </span>
              <span className="font-semibold text-zinc-800">
                {displayDistanceKm} km · ~{displayDurationMins} dk ·{' '}
                {deliveredCount > 0 ? `${stopsToPreview.length} Kalan Durak` : `${activeSessionStops.length} Durak`}
              </span>
            </div>
          )}

          {/* ── Mode 2: Route Completed Screen ── */}
          {isRouteCompleted ? (
            <div className="relative text-center py-3 flex flex-col flex-1 min-h-0 justify-between">
              <div
                data-drag-handle
                className="flex items-center justify-end gap-1 pb-2 cursor-grab active:cursor-grabbing select-none"
              >
                <ExpandToggleButton isExpanded={isExpanded} onToggle={toggleExpand} />
              </div>
              <div>
                <div className="w-14 h-14 rounded-full bg-green-50 text-green-700 flex items-center justify-center mx-auto mb-3.5 border border-green-200/80">
                  <svg className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <h3 className="text-xl font-semibold text-zinc-900 mb-1.5">
                  Rota Tamamlandı!
                </h3>
                <p className="text-xs text-zinc-600 mb-5 leading-relaxed font-normal">
                  Tüm paketler teslim edildi. Depoya dönüş rotasını tamamlayabilir veya ana panele dönebilirsiniz.
                </p>
              </div>
              <button
                type="button"
                onClick={finishHandler}
                className="w-full rounded-2xl bg-zinc-900 hover:bg-black text-green-400 font-medium py-3 text-sm shadow-sm transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 cursor-pointer shrink-0"
              >
                Normal Görünüme Dön
              </button>
            </div>
          ) : showRoutePreview && !isNavigating ? (
            /* ── Mode 1: Optimum Dağıtım Rotası Özeti ("Yolculuğa Başla" / "Yolculuğa Devam Et") ── */
            <div className="relative flex flex-col flex-1 min-h-0">
              {/* Top Title & Controls Header (Draggable) */}
              <div
                data-drag-handle
                className="flex items-center justify-between border-b border-zinc-200/60 pb-3.5 mb-3.5 gap-2 cursor-grab active:cursor-grabbing select-none shrink-0"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-2.5 w-2.5 relative shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-600"></span>
                  </span>
                  <h3 className="text-base sm:text-lg font-semibold text-zinc-900 tracking-tight truncate">
                    Optimum Dağıtım Rotası
                  </h3>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <ExpandToggleButton isExpanded={isExpanded} onToggle={toggleExpand} />
                  <button
                    type="button"
                    onClick={onClosePreview}
                    className="text-xs font-medium text-zinc-600 hover:text-zinc-900 px-3 py-1.5 rounded-lg hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 transition cursor-pointer shrink-0"
                  >
                    ✕ Kapat
                  </button>
                </div>
              </div>

              {/* 4-Cell Route KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 text-center text-sm font-medium glass-card rounded-2xl p-3 sm:p-4 border border-white/60 mb-3.5 shrink-0">
                <div>
                  <span className="text-zinc-500 text-[10.5px] block font-medium uppercase tracking-wider">Toplam Mesafe</span>
                  <strong className="text-zinc-900 font-semibold text-sm sm:text-base">
                    {displayDistanceKm} km
                  </strong>
                </div>
                <div>
                  <span className="text-zinc-500 text-[10.5px] block font-medium uppercase tracking-wider">Tahmini Süre</span>
                  <strong className="text-green-700 font-semibold text-sm sm:text-base">
                    ~{displayDurationMins} dk
                  </strong>
                </div>
                <div>
                  <span className="text-zinc-500 text-[10.5px] block font-medium uppercase tracking-wider">Teslimat</span>
                  <strong className="text-zinc-900 font-semibold text-sm sm:text-base">
                    {stopsToPreview.length} Durak
                  </strong>
                </div>
                <div>
                  <span className="text-zinc-500 text-[10.5px] block font-medium uppercase tracking-wider">Toplam Yük</span>
                  <strong className="text-zinc-900 font-semibold text-sm sm:text-base">
                    {formattedWeight} / 1000 kg
                  </strong>
                </div>
              </div>

              {/* GA & GIS Solver Summary Bar */}
              <div className="glass-card rounded-xl px-3.5 py-2 mb-3.5 border border-white/60 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                <span className="text-green-800 font-semibold">OSRM Yol Ağı · Yük Duyarlı Genetik Algoritma</span>
                {firstGen && lastGen && (
                  <span className="text-zinc-700 font-medium tabular-nums">
                    {unassignedCount === 0 && firstGen.best_fitness < 1_000_000
                      ? `Nesil ${firstGen.generation}: ${(firstGen.best_fitness / 1000).toFixed(1)} → Nesil ${lastGen.generation}: ${(lastGen.best_fitness / 1000).toFixed(1)} maliyet`
                      : `${lastGen.generation} nesil`}
                  </span>
                )}
              </div>

              {/* Delivery Stop Sequence */}
              <div className="flex flex-col flex-1 min-h-0 mb-4">
                <div className="flex items-center justify-between mb-2 shrink-0">
                  <span className="text-[11px] font-semibold text-zinc-600 uppercase tracking-wider">
                    Teslimat Sırası
                  </span>
                </div>

                <div
                  className={`${
                    isCustomHeight ? 'flex-1 min-h-[9rem]' : 'max-h-44'
                  } overflow-y-auto glass-card rounded-2xl border border-white/60 divide-y divide-zinc-200/60`}
                >
                  {deliveryStops.map((stop, idx) => (
                    <div
                      key={stop.order_id ?? `${stop.node}-${idx}`}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs ${
                        stop.isDelivered ? 'opacity-75' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-green-100 text-green-800 border border-green-200/80 font-semibold text-[11px] flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-zinc-900 truncate">{stop.customer_name}</p>
                          <p className="text-[11px] text-zinc-600 truncate">{stop.raw_address}</p>
                        </div>
                      </div>
                      {stop.isDelivered ? (
                        <span className="bg-green-100 text-green-800 border border-green-200/80 rounded-full px-2.5 py-0.5 text-[11px] font-semibold shrink-0">
                          Teslim Edildi
                        </span>
                      ) : (
                        <span className="font-semibold text-zinc-700 shrink-0 tabular-nums">
                          {stop.weight_kg ?? 1} kg
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {unassignedCount > 0 && (
                <div className="mb-4 p-2.5 rounded-xl bg-amber-50/90 border border-amber-300/80 text-amber-900 text-xs font-medium shrink-0">
                  {unassignedCount} sipariş araç kapasitesi nedeniyle rotaya atanamadı.
                </div>
              )}

              {/* Yolculuğa Başla / Devam Et Button */}
              <button
                type="button"
                onClick={() => onStartJourney(routes)}
                className="w-full rounded-2xl bg-green-700 hover:bg-green-800 text-white font-medium py-3.5 px-6 text-sm shadow-lg shadow-green-900/15 transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 cursor-pointer flex items-center justify-center gap-2 shrink-0"
              >
                <span>{deliveredCount > 0 ? 'Yolculuğa Devam Et' : 'Yolculuğa Başla'}</span>
              </button>
            </div>
          ) : (
            /* ── Mode 3: Active Driver Navigation HUD ── */
            <div className="relative flex flex-col flex-1 min-h-0">
              {/* Top Status & Exit Header (Draggable) */}
              <div
                data-drag-handle
                className="flex items-center justify-between border-b border-zinc-200/60 pb-3.5 mb-4 cursor-grab active:cursor-grabbing select-none shrink-0"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-2.5 w-2.5 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-600"></span>
                  </span>
                  <span className="bg-green-50 text-green-800 border border-green-200/70 rounded-full px-3 py-1 text-xs font-medium">
                    Durak {currentStopIndex + 1} / {activeSessionStops.length}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <ExpandToggleButton isExpanded={isExpanded} onToggle={toggleExpand} />
                  <button
                    type="button"
                    onClick={onExitNavigation}
                    className="text-xs font-medium text-zinc-600 hover:text-rose-600 px-3 py-1.5 rounded-lg hover:bg-rose-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 transition cursor-pointer"
                  >
                    Sürüşten Çık
                  </button>
                </div>
              </div>

              {/* Target Customer Info */}
              <div className="mb-5 flex-1">
                <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                  Hedef Müşteri
                </span>
                <h3 className="text-lg sm:text-xl font-semibold text-zinc-900 truncate mt-1">
                  {currentTargetStop?.customer_name}
                </h3>
                <p className="text-xs text-zinc-600 font-normal leading-relaxed mt-1 line-clamp-2">
                  {currentTargetStop?.raw_address}
                </p>

                <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3 text-center text-sm font-medium glass-card rounded-2xl p-3 sm:p-4 border border-white/60">
                  <div>
                    <span className="text-zinc-500 text-[10.5px] block font-medium uppercase tracking-wider">Mesafe</span>
                    <strong className="text-zinc-900 font-semibold text-sm sm:text-base">
                      {distanceToNextStop} km
                    </strong>
                  </div>
                  <div className="border-x border-zinc-200/60 px-1">
                    <span className="text-zinc-500 text-[10.5px] block font-medium uppercase tracking-wider">Tahmini Varış</span>
                    <strong className="text-green-700 font-semibold text-sm sm:text-base">
                      ~{Math.max(1, Math.round(distanceToNextStop * 2.2))} dk
                    </strong>
                  </div>
                  <div>
                    <span className="text-zinc-500 text-[10.5px] block font-medium uppercase tracking-wider">Ağırlık</span>
                    <strong className="text-zinc-900 font-semibold text-sm sm:text-base">
                      {currentTargetStop?.weight_kg ?? 1} kg
                    </strong>
                  </div>
                </div>
              </div>

              {/* Mark Delivered Button */}
              <button
                type="button"
                onClick={onMarkDelivered}
                className="w-full rounded-2xl bg-green-700 hover:bg-green-800 text-white font-medium py-3.5 px-6 text-sm shadow-lg shadow-green-900/15 transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 cursor-pointer flex items-center justify-center gap-2 shrink-0 mt-auto"
              >
                <span>Teslim Edildi</span>
              </button>
            </div>
          )}
        </div>
      )}
    </FloatingWindow>
  );
}

export default memo(NavigationHUD);
