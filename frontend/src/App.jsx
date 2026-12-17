import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { fetchOrders, fetchStats, deleteOrder, clearAllOrders, regeocodeOrder, updateOrder } from './api';
import StatsBar from './components/StatsBar';
import OrderCard from './components/OrderCard';
import ResolveModal from './components/ResolveModal';
import NewOrderModal from './components/NewOrderModal';
import RoutePanel from './components/RoutePanel';
import MapView from './components/MapView';
import NavigationHUD from './components/NavigationHUD';
import { calculateDistanceKm, calculatePolylineDistanceM } from './utils/geo';
import { REFRESH_MS, MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH, DEFAULT_SIDEBAR_WIDTH, DEPOT_COORDS } from './constants';

export default function App() {
  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((text, type = 'error') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ text, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const [statusFilter, setStatusFilter] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [resolveTarget, setResolveTarget] = useState(null);
  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);
  const [routes, setRoutes] = useState(null);

  // ─── Navigation Mode State ─────────────────────────────────────────
  const [isNavigating, setIsNavigating] = useState(false);
  const [showRoutePreview, setShowRoutePreview] = useState(false);
  const [currentStopIndex, setCurrentStopIndex] = useState(0);
  const [completedOrderIds, setCompletedOrderIds] = useState(() => new Set());
  const [deletedOrderIds, setDeletedOrderIds] = useState(() => new Set());
  const [tripStops, setTripStops] = useState(null);

  // ─── Resizable Sidebar State (Default 25%) ─────────────────────────
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    if (typeof window !== 'undefined') {
      return Math.round(window.innerWidth * 0.25);
    }
    return DEFAULT_SIDEBAR_WIDTH;
  });
  const [isResizing, setIsResizing] = useState(false);
  const animationFrameRef = useRef(null);

  // Proportional scaling factor relative to default width
  const scale = useMemo(() => {
    return Math.max(0.75, Math.min(2.2, sidebarWidth / DEFAULT_SIDEBAR_WIDTH));
  }, [sidebarWidth]);

  const startResizing = useCallback((e) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  const stopResizing = useCallback(() => {
    setIsResizing(false);
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
  }, []);

  const resize = useCallback(
    (e) => {
      if (isResizing) {
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
        }
        animationFrameRef.current = requestAnimationFrame(() => {
          // Precise cursor tracking: subtract sidebar left offset (16px)
          const newWidth = Math.min(Math.max(e.clientX - 16, MIN_SIDEBAR_WIDTH), MAX_SIDEBAR_WIDTH);
          setSidebarWidth(newWidth);
        });
      }
    },
    [isResizing]
  );

  useEffect(() => {
    if (!isResizing) return;
    window.addEventListener('mousemove', resize);
    window.addEventListener('mouseup', stopResizing);
    return () => {
      window.removeEventListener('mousemove', resize);
      window.removeEventListener('mouseup', stopResizing);
    };
  }, [isResizing, resize, stopResizing]);

  // ─── Data fetching ───────────────────────────────────────────────
  const refresh = useCallback(async () => {
    try {
      const [ordersData, statsData] = await Promise.all([
        fetchOrders(statusFilter),
        fetchStats(),
      ]);
      setOrders(ordersData);
      setStats(statsData);
      setError(null);
    } catch (err) {
      console.error('Fetch failed:', err);
      setError('Backend API servisine ulaşılamadı.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  const handleFilterChange = useCallback((newFilter) => {
    setLoading(true);
    setStatusFilter(newFilter);
  }, []);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    refresh();
  }, [refresh]);

  // Auto-refresh interval
  useEffect(() => {
    const id = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  // Handle delete order
  const handleDeleteOrder = useCallback(async (orderId) => {
    try {
      await deleteOrder(orderId);
      setSelectedOrder((current) => (current?.id === orderId ? null : current));
      setDeletedOrderIds((prev) => {
        const next = new Set(prev);
        next.add(orderId);
        return next;
      });
      refresh();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Sipariş silinirken hata oluştu.');
    }
  }, [refresh, showToast]);

  // Handle clear all orders (deletes all orders & clears stored route plan)
  const handleClearAllOrders = useCallback(async () => {
    try {
      await clearAllOrders();
      setSelectedOrder(null);
      setRoutes(null);
      setCompletedOrderIds(new Set());
      setDeletedOrderIds(new Set());
      setTripStops(null);
      setShowRoutePreview(false);
      setIsNavigating(false);
      setCurrentStopIndex(0);
      refresh();
    } catch (err) {
      console.error('Clear all orders failed:', err);
      const msg = err.response?.data?.detail || 'Siparişler temizlenirken hata oluştu.';
      setError(msg);
      showToast(msg);
    }
  }, [refresh, showToast]);

  // Handle re-geocode order
  const handleRegeocode = useCallback(async (orderId) => {
    try {
      await regeocodeOrder(orderId);
      refresh();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Yeniden geocoding başlatılamadı.');
    }
  }, [refresh, showToast]);

  // ─── Navigation Stops & Distance ─────────────────────────────────
  const activeRoute = routes?.routes?.[0];
  const allStops = useMemo(() => activeRoute?.stops || [], [activeRoute]);

  const deliveredIdSet = useMemo(() => {
    const next = new Set(completedOrderIds);
    orders.forEach((o) => {
      if (o.status === 'DELIVERED') {
        next.add(o.id);
      }
    });
    return next;
  }, [completedOrderIds, orders]);

  const allRouteDeliveryStops = useMemo(() => {
    return allStops
      .filter((s) => s.node !== 'DEPOT' && !deletedOrderIds.has(s.order_id))
      .map((s, idx) => ({
        ...s,
        originalStopIndex: idx,
        isDelivered: deliveredIdSet.has(s.order_id),
      }));
  }, [allStops, deletedOrderIds, deliveredIdSet]);

  const remainingDeliveryStops = useMemo(() => {
    return allRouteDeliveryStops.filter((s) => !s.isDelivered);
  }, [allRouteDeliveryStops]);

  const deliveredCount = allRouteDeliveryStops.length - remainingDeliveryStops.length;
  const pendingGeocodingCount = useMemo(
    () => orders.filter((o) => o.status === 'PENDING' && (o.latitude == null || o.longitude == null)).length,
    [orders]
  );

  const legDistancesM = useMemo(
    () =>
      Array.isArray(activeRoute?.legs_geometry)
        ? activeRoute.legs_geometry.map(calculatePolylineDistanceM)
        : [],
    [activeRoute]
  );

  const remainingMetrics = useMemo(() => {
    const totalDistanceM = routes?.total_distance_m || 0;
    const totalDurationMins = activeRoute?.duration_minutes
      ? Math.round(activeRoute.duration_minutes)
      : Math.round((totalDistanceM / 1000) * 2.2);

    if (deliveredCount === 0) {
      return { distanceM: totalDistanceM, durationMins: totalDurationMins };
    }
    if (remainingDeliveryStops.length === 0) {
      return { distanceM: 0, durationMins: 0 };
    }

    const firstOrigIdx = remainingDeliveryStops[0].originalStopIndex;
    if (legDistancesM.length > firstOrigIdx) {
      const totalPolyM = legDistancesM.reduce((sum, dist) => sum + dist, 0);
      const remPolyM = legDistancesM.slice(firstOrigIdx).reduce((sum, dist) => sum + dist, 0);
      if (totalPolyM > 0) {
        const ratio = remPolyM / totalPolyM;
        return {
          distanceM: Math.round(totalDistanceM * ratio),
          durationMins: Math.max(1, Math.round(totalDurationMins * ratio)),
        };
      }
    }

    const origin =
      firstOrigIdx > 0
        ? allRouteDeliveryStops[firstOrigIdx - 1]
        : { lat: DEPOT_COORDS[0], lon: DEPOT_COORDS[1] };
    let distKm = 0;
    let prevPt = origin;
    for (const stop of remainingDeliveryStops) {
      distKm += calculateDistanceKm(prevPt.lat, prevPt.lon, stop.lat, stop.lon);
      prevPt = stop;
    }
    distKm += calculateDistanceKm(prevPt.lat, prevPt.lon, DEPOT_COORDS[0], DEPOT_COORDS[1]);
    return {
      distanceM: Math.round(distKm * 1000),
      durationMins: Math.max(1, Math.round(distKm * 2.2)),
    };
  }, [routes, activeRoute, legDistancesM, deliveredCount, remainingDeliveryStops, allRouteDeliveryStops]);

  const sessionStops = isNavigating ? (tripStops || remainingDeliveryStops) : remainingDeliveryStops;
  const currentTargetStop = isNavigating ? (sessionStops[currentStopIndex] || null) : null;
  const activeLegIndex = currentTargetStop
    ? currentTargetStop.originalStopIndex
    : allRouteDeliveryStops.length;
  const completedLegCount =
    remainingDeliveryStops.length > 0
      ? remainingDeliveryStops[0].originalStopIndex
      : allRouteDeliveryStops.length;

  // Previous stop location for distance calculation
  const prevStop = useMemo(() => {
    if (!currentTargetStop) {
      return allStops[0] || { lat: DEPOT_COORDS[0], lon: DEPOT_COORDS[1] };
    }
    if (currentTargetStop.originalStopIndex > 0) {
      return allRouteDeliveryStops[currentTargetStop.originalStopIndex - 1] || allStops[0];
    }
    return allStops[0] || { lat: DEPOT_COORDS[0], lon: DEPOT_COORDS[1] };
  }, [currentTargetStop, allRouteDeliveryStops, allStops]);

  // Distance from previous stop to current stop
  const distanceToNextStop = useMemo(() => {
    if (!currentTargetStop || !prevStop) return 0;
    return calculateDistanceKm(
      prevStop.lat,
      prevStop.lon,
      currentTargetStop.lat,
      currentTargetStop.lon
    );
  }, [prevStop, currentTargetStop]);

  // Start Navigation Journey (Zooms directly to courier's current location)
  const handleStartJourney = useCallback((routeData) => {
    if (routeData) setRoutes(routeData);
    setTripStops(remainingDeliveryStops);
    setShowRoutePreview(false);
    setIsNavigating(true);
    setCurrentStopIndex(0);
    setSelectedOrder(null);
  }, [remainingDeliveryStops]);

  // Exit active driving step and return to Optimum Dağıtım Rotası overview
  const handleExitNavigation = useCallback(() => {
    setIsNavigating(false);
    setTripStops(null);
    setCurrentStopIndex(0);
    setSelectedOrder(null);
    setShowRoutePreview(true);
  }, []);

  // Finish completed route and return cleanly to main workspace
  const handleFinishRoute = useCallback(() => {
    setIsNavigating(false);
    setShowRoutePreview(false);
    setTripStops(null);
    setCurrentStopIndex(0);
    setSelectedOrder(null);
    setRoutes(null);
  }, []);

  const handleClosePreview = useCallback(() => {
    setShowRoutePreview(false);
  }, []);

  const handleOpenPreview = useCallback(() => {
    setShowRoutePreview(true);
  }, []);

  const handleRoutesGenerated = useCallback((data) => {
    setRoutes(data);
    setCompletedOrderIds(new Set());
    setDeletedOrderIds(new Set());
    setTripStops(null);
    setCurrentStopIndex(0);
    setIsNavigating(false);
    setShowRoutePreview(true);
    refresh();
  }, [refresh]);

  // Mark Delivered & Advance to Next Stop
  const handleMarkDelivered = async () => {
    if (!currentTargetStop) return;

    try {
      if (currentTargetStop.order_id) {
        const deliveredId = currentTargetStop.order_id;
        await updateOrder(deliveredId, { status: 'DELIVERED' });
        setCompletedOrderIds((prev) => {
          const next = new Set(prev);
          next.add(deliveredId);
          return next;
        });
      }
    } catch (err) {
      console.error('Could not update order status to DELIVERED:', err);
      showToast(err.response?.data?.detail || 'Teslimat durumu güncellenemedi.');
      return;
    }

    const nextIndex = currentStopIndex + 1;
    setCurrentStopIndex(nextIndex);
    refresh();
  };

  // Dynamic layout values based on scale
  const headerTitleSize = Math.round(14 * scale);
  const headerSubtitleSize = Math.round(11.5 * scale);
  const newOrderBtnSize = Math.round(12 * scale);
  const paddingScaled = Math.round(12 * scale);

  // ─── Render ──────────────────────────────────────────────────────
  return (
    <div
      className={`relative h-screen w-screen overflow-hidden bg-zinc-900 ${
        isResizing ? 'select-none cursor-col-resize' : ''
      }`}
    >
      {/* ── Background Live Map (Full Viewport Underlay) ──────── */}
      <div className="absolute inset-0 w-full h-full z-0">
        <MapView
          orders={orders}
          selectedOrder={selectedOrder}
          routes={routes}
          isNavigating={isNavigating}
          showRoutePreview={showRoutePreview}
          currentStopIndex={currentStopIndex}
          deliveryStops={remainingDeliveryStops}
          allDeliveryStops={allRouteDeliveryStops}
          activeLegIndex={activeLegIndex}
          completedLegCount={completedLegCount}
          sidebarWidth={sidebarWidth}
        />
      </div>

      {/* ── Top-Right Floating Glass Island (Metrics & Filters) ── */}
      <div
        className="absolute top-3 left-3 right-3 md:left-auto md:top-3.5 md:right-4 z-30 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] transform translate-y-0 opacity-100"
      >
        <StatsBar stats={stats} activeFilter={statusFilter} onFilter={handleFilterChange} />
      </div>

      {/* ── Resizable Glassmorphic Sidebar Floating Over Map ─── */}
      <aside
        style={{
          width: `${sidebarWidth}px`,
          top: '14px',
          bottom: '14px',
          left: '16px',
        }}
        className={`absolute z-20 flex flex-col glass-panel rounded-3xl overflow-hidden shadow-[0_20px_50px_-10px_rgba(0,0,0,0.18)] pointer-events-auto max-md:!w-[calc(100vw-1.5rem)] max-md:!left-3 max-md:!top-auto max-md:!bottom-3 max-md:max-h-[54vh] ${
          isResizing ? 'transition-none select-none' : 'transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]'
        } ${
          isNavigating ? '-translate-x-[120%] opacity-0 pointer-events-none' : 'translate-x-0 opacity-100'
        }`}
      >
        {/* Header: Clean Brand & Order Stream with Glassmorphism */}
        <div
          style={{ padding: `${paddingScaled}px` }}
          className="glass-panel-subtle !border-t-0 !border-x-0 !border-b border-white/50 relative"
        >
          {/* Specular top highlight */}
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent pointer-events-none" />

          {/* Brand Logo & Name */}
          <div className="flex items-center gap-3">
            {/* Precision GIS Fleet Emblem */}
            <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-b from-zinc-900 via-zinc-950 to-black shadow-md border border-white/10 shrink-0 overflow-hidden">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(34,197,94,0.22),transparent_70%)] pointer-events-none" />
              <svg
                className="w-5 h-5 relative z-10"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="emblemGreenGrad" x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#4ade80" />
                    <stop offset="100%" stopColor="#16a34a" />
                  </linearGradient>
                </defs>
                {/* Orbit Waypoint Track */}
                <circle
                  cx="12"
                  cy="12"
                  r="8.5"
                  stroke="url(#emblemGreenGrad)"
                  strokeWidth="1.6"
                  strokeDasharray="3.5 2.5"
                  strokeOpacity="0.6"
                />
                {/* Navigation Fleet Vector */}
                <path
                  d="M12 4.5L17.5 17.5L12 14.5L6.5 17.5L12 4.5Z"
                  fill="url(#emblemGreenGrad)"
                />
                {/* Core Coordinate Node */}
                <circle cx="12" cy="11.5" r="1.5" fill="#ffffff" />
              </svg>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h1 className="text-[16px] font-bold text-zinc-900 tracking-tight leading-none">
                  Smart<span className="font-extrabold text-green-700">Fleet</span>
                </h1>
                <span className="px-1.5 py-0.5 rounded-md text-[9px] font-extrabold tracking-wider uppercase bg-green-500/10 text-green-800 border border-green-600/20">
                  GIS
                </span>
              </div>
              <p className="text-[11px] text-zinc-600 font-medium tracking-tight mt-1 truncate">
                Lojistik Operasyon & Rota Yönetimi
              </p>
            </div>
          </div>

          {/* Subheader: Order Stream & Actions */}
          <div className="mt-4 pt-3.5 border-t border-zinc-200/60 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2
                className="font-semibold text-zinc-800"
                style={{ fontSize: `${headerTitleSize}px` }}
              >
                Sipariş Akışı
              </h2>
              <p
                className="text-zinc-600 font-medium truncate"
                style={{ fontSize: `${headerSubtitleSize}px`, marginTop: `${Math.round(1 * scale)}px` }}
              >
                {loading ? 'Yükleniyor...' : `${orders.length} sipariş gösteriliyor`}
                {statusFilter && <span className="font-semibold text-green-700"> · {statusFilter}</span>}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsNewOrderOpen(true)}
                style={{
                  fontSize: `${newOrderBtnSize}px`,
                  padding: `${Math.round(5 * scale)}px ${Math.round(10 * scale)}px`,
                  borderRadius: `${Math.round(8 * scale)}px`,
                }}
                className="flex items-center gap-1 bg-green-700 hover:bg-green-800 text-white font-medium shadow-sm transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 cursor-pointer"
              >
                <span>+</span> Yeni Sipariş
              </button>

              <button
                type="button"
                onClick={handleClearAllOrders}
                disabled={orders.length === 0 && !(stats.total > 0)}
                title="Tüm siparişleri ve mevcut rotayı sil"
                style={{
                  fontSize: `${newOrderBtnSize}px`,
                  padding: `${Math.round(5 * scale)}px ${Math.round(8 * scale)}px`,
                  borderRadius: `${Math.round(8 * scale)}px`,
                }}
                className="flex items-center gap-1 bg-white/85 hover:bg-rose-50 border border-zinc-200/80 text-zinc-700 hover:text-rose-700 font-medium transition cursor-pointer shadow-sm active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                Temizle
              </button>
            </div>
          </div>
        </div>

        {/* Order list: Spacious padding & dynamically scaled gap */}
        <div
          style={{
            padding: `${paddingScaled}px`,
            gap: `${Math.round(11 * scale)}px`,
          }}
          className="flex-1 overflow-y-auto flex flex-col"
        >
          {error && (
            <div role="alert" className="text-xs p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 shadow-sm font-medium">
              {error}
            </div>
          )}

          {loading && orders.length === 0 && (
            <div className="p-6 rounded-2xl border border-zinc-200/70 bg-white/80 text-center my-4 shadow-sm flex flex-col items-center gap-2">
              <span className="w-5 h-5 rounded-full border-2 border-green-700 border-t-transparent animate-spin" aria-hidden="true" />
              <p className="font-medium text-zinc-700 text-xs">
                Siparişler yükleniyor...
              </p>
            </div>
          )}

          {!loading && !error && orders.length === 0 && (
            <div className="p-6 rounded-2xl border border-zinc-200/70 bg-white/85 text-center my-4 shadow-sm">
              <div className="w-10 h-10 rounded-full bg-green-50 border border-green-200/70 text-green-700 flex items-center justify-center mx-auto mb-2.5">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                </svg>
              </div>
              <p className="font-semibold text-zinc-800 text-sm">
                Sipariş bulunamadı.
              </p>
              <p className="text-zinc-600 text-xs mt-1">
                Yeni bir sipariş ekleyebilir veya filtreyi temizleyebilirsiniz.
              </p>
            </div>
          )}

          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              isSelected={selectedOrder?.id === order.id}
              onSelect={setSelectedOrder}
              onResolve={setResolveTarget}
              onRetry={handleRegeocode}
              onDelete={handleDeleteOrder}
              scale={scale}
            />
          ))}
        </div>

        {/* Route generation panel with Start Journey trigger */}
        <RoutePanel
          routes={routes}
          remainingDistanceM={remainingMetrics.distanceM}
          remainingDurationMins={remainingMetrics.durationMins}
          remainingStopCount={remainingDeliveryStops.length}
          deliveredCount={deliveredCount}
          pendingGeocodingCount={pendingGeocodingCount}
          onRoutesGenerated={handleRoutesGenerated}
          onOpenPreview={handleOpenPreview}
          onStartJourney={handleStartJourney}
        />
      </aside>

      {/* ── Resizer Drag Bar (Clean Inset Pill - Desktop Only) ─────── */}
      <div
        onMouseDown={isNavigating ? undefined : startResizing}
        style={{
          left: `${sidebarWidth + 16}px`,
          top: '46px',
          bottom: '46px',
        }}
        className={`group hidden md:flex absolute w-6 -ml-3 cursor-col-resize z-[25] items-center justify-center ${
          isResizing ? 'transition-none select-none' : 'transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]'
        } ${isNavigating ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
        title="Genişliği ayarlamak için sürükleyin"
      >
        {/* Straight Edge Guide (Safely stops before rounded corners) */}
        <div
          className={`w-[2.5px] h-full rounded-full transition-all duration-200 ${
            isResizing
              ? 'bg-green-600/80 shadow-[0_0_8px_rgba(22,163,74,0.4)]'
              : 'bg-black/5 group-hover:bg-green-600/40'
          }`}
        />

        {/* Substantial Tactile Grip Capsule */}
        <div
          className={`absolute top-1/2 -translate-y-1/2 rounded-full backdrop-blur-md shadow-md transition-all duration-200 flex items-center justify-center gap-0.5 cursor-col-resize ${
            isResizing
              ? 'h-24 w-3 bg-green-700 shadow-[0_0_20px_rgba(22,163,74,0.6)]'
              : 'h-16 w-2 bg-white/95 border border-zinc-300/90 group-hover:h-20 group-hover:w-2.5 group-hover:bg-green-600 group-hover:border-transparent group-hover:shadow-[0_0_16px_rgba(22,163,74,0.45)]'
          }`}
        >
          {/* Dual tactile vertical grip grooves */}
          <span
            className={`w-[1.5px] h-5 rounded-full transition-colors duration-150 ${
              isResizing ? 'bg-white' : 'bg-zinc-400 group-hover:bg-white'
            }`}
          />
          <span
            className={`w-[1.5px] h-5 rounded-full transition-colors duration-150 ${
              isResizing ? 'bg-white' : 'bg-zinc-400 group-hover:bg-white'
            }`}
          />
        </div>
      </div>

      {/* ── Floating Driver HUD (VisionOS / Dynamic Island Style) ─────────── */}
      <NavigationHUD
        isNavigating={isNavigating}
        showRoutePreview={showRoutePreview}
        routes={routes}
        currentStopIndex={currentStopIndex}
        deliveryStops={allRouteDeliveryStops}
        remainingStops={remainingDeliveryStops}
        sessionStops={sessionStops}
        deliveredCount={deliveredCount}
        remainingDistanceM={remainingMetrics.distanceM}
        remainingDurationMins={remainingMetrics.durationMins}
        currentTargetStop={currentTargetStop}
        distanceToNextStop={distanceToNextStop}
        sidebarWidth={isNavigating ? 0 : sidebarWidth}
        onStartJourney={handleStartJourney}
        onExitNavigation={handleExitNavigation}
        onFinishRoute={handleFinishRoute}
        onClosePreview={handleClosePreview}
        onMarkDelivered={handleMarkDelivered}
      />

      {/* Floating Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-[3000] max-w-[calc(100vw-2rem)] glass-panel rounded-2xl px-4 py-2.5 shadow-xl flex items-center gap-3 text-xs font-medium animate-fade-backdrop ${
            toast.type === 'error'
              ? 'border-rose-300/80 text-rose-800 bg-rose-50/90'
              : 'border-green-300/80 text-green-800 bg-green-50/90'
          }`}
        >
          <span className="truncate">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Bildirimi kapat"
            className="text-zinc-500 hover:text-zinc-900 px-1.5 py-0.5 rounded-lg hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* New Order Modal */}
      {isNewOrderOpen && (
        <NewOrderModal
          sidebarWidth={sidebarWidth}
          onClose={() => setIsNewOrderOpen(false)}
          onCreated={(keepOpen) => {
            if (!keepOpen) {
              setIsNewOrderOpen(false);
            }
            refresh();
            // Automatically poll again once background geocoding (incl. fallback candidates) completes
            setTimeout(() => refresh(), 1800);
            setTimeout(() => refresh(), 3600);
          }}
        />
      )}

      {/* Resolve Anomaly Modal */}
      {resolveTarget && (
        <ResolveModal
          order={resolveTarget}
          sidebarWidth={sidebarWidth}
          onClose={() => setResolveTarget(null)}
          onResolved={() => {
            setResolveTarget(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}
