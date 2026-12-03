import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { fetchOrders, fetchStats, deleteOrder, clearAllOrders, regeocodeOrder, updateOrder } from './api';
import StatsBar from './components/StatsBar';
import OrderCard from './components/OrderCard';
import ResolveModal from './components/ResolveModal';
import NewOrderModal from './components/NewOrderModal';
import RoutePanel from './components/RoutePanel';
import MapView from './components/MapView';
import NavigationHUD from './components/NavigationHUD';
import { calculateDistanceKm } from './utils/geo';
import { REFRESH_MS, MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH, DEFAULT_SIDEBAR_WIDTH, DEPOT_COORDS, STATUS_LABELS } from './constants';

export default function App() {
  const [orders, setOrders] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const [statusFilter, setStatusFilter] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [resolveTarget, setResolveTarget] = useState(null);
  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);
  const [routes, setRoutes] = useState(null);
  const [mobileView, setMobileView] = useState('queue');

  // Navigation Mode State
  const [isNavigating, setIsNavigating] = useState(false);
  const [showRoutePreview, setShowRoutePreview] = useState(false);
  const [currentStopIndex, setCurrentStopIndex] = useState(0);

  // Resizable Dispatch Rail Width
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    if (typeof window !== 'undefined') {
      const target = Math.round(window.innerWidth * 0.28);
      return Math.min(Math.max(target, MIN_SIDEBAR_WIDTH), MAX_SIDEBAR_WIDTH);
    }
    return DEFAULT_SIDEBAR_WIDTH;
  });
  const [isResizing, setIsResizing] = useState(false);
  const animationFrameRef = useRef(null);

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
          const newWidth = Math.min(Math.max(e.clientX, MIN_SIDEBAR_WIDTH), MAX_SIDEBAR_WIDTH);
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

  useEffect(() => {
    const id = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const handleDeleteOrder = useCallback(async (orderId) => {
    try {
      await deleteOrder(orderId);
      setSelectedOrder((current) => (current?.id === orderId ? null : current));
      refresh();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Sipariş silinirken hata oluştu.');
    }
  }, [refresh, showToast]);

  const handleClearAllOrders = useCallback(async () => {
    try {
      await clearAllOrders();
      setSelectedOrder(null);
      setRoutes(null);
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

  const handleRegeocode = useCallback(async (orderId) => {
    try {
      await regeocodeOrder(orderId);
      refresh();
    } catch (err) {
      showToast(err.response?.data?.detail || 'Yeniden geocoding başlatılamadı.');
    }
  }, [refresh, showToast]);

  const activeRoute = routes?.routes?.[0];
  const allStops = useMemo(() => activeRoute?.stops || [], [activeRoute]);

  const deliveryStops = useMemo(() => {
    return allStops.filter((s) => s.node !== 'DEPOT');
  }, [allStops]);

  const currentTargetStop = deliveryStops[currentStopIndex] || null;

  const prevStop = useMemo(() => {
    if (currentStopIndex === 0) {
      return allStops[0] || { lat: DEPOT_COORDS[0], lon: DEPOT_COORDS[1] };
    }
    return deliveryStops[currentStopIndex - 1] || allStops[0];
  }, [currentStopIndex, deliveryStops, allStops]);

  const distanceToNextStop = useMemo(() => {
    if (!currentTargetStop || !prevStop) return 0;
    return calculateDistanceKm(
      prevStop.lat,
      prevStop.lon,
      currentTargetStop.lat,
      currentTargetStop.lon
    );
  }, [prevStop, currentTargetStop]);

  const handleStartJourney = useCallback((routeData) => {
    if (routeData) setRoutes(routeData);
    setShowRoutePreview(false);
    setIsNavigating(true);
    setCurrentStopIndex(0);
    setSelectedOrder(null);
  }, []);

  const handleExitNavigation = useCallback(() => {
    setIsNavigating(false);
    setShowRoutePreview(false);
    setCurrentStopIndex(0);
    setSelectedOrder(null);
  }, []);

  const handleClosePreview = useCallback(() => {
    setShowRoutePreview(false);
  }, []);

  const handleOpenPreview = useCallback(() => {
    setShowRoutePreview(true);
  }, []);

  const handleRoutesGenerated = useCallback((data) => {
    setRoutes(data);
    setShowRoutePreview(true);
    refresh();
  }, [refresh]);

  const handleMarkDelivered = async () => {
    if (!currentTargetStop) return;

    try {
      if (currentTargetStop.order_id) {
        await updateOrder(currentTargetStop.order_id, { status: 'DELIVERED' });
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

  const handleSelectOrder = useCallback((order) => {
    setSelectedOrder(order);
    if (typeof window !== 'undefined' && window.innerWidth <= 960) {
      setMobileView('map');
    }
  }, []);

  const hudActive = isNavigating || showRoutePreview;
  const isQueueCentered = orders.length === 0 && (loading || !error);
  const activeFilterLabel = statusFilter ? (STATUS_LABELS[statusFilter] || statusFilter) : null;

  return (
    <div className={`sf-shell ${isResizing ? 'sf-shell--resizing' : ''}`}>
      {/* Top Command Bar */}
      <header className="sf-topbar">
        <div className="sf-brand">
          <div className="sf-emblem" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3.5 2.5" strokeOpacity="0.65" />
              <path d="M12 4.5L17.5 17.5L12 14.5L6.5 17.5L12 4.5Z" fill="currentColor" />
            </svg>
          </div>
          <div className="sf-brand-copy">
            <h1 className="sf-brand-title">Smart Fleet</h1>
            <span className="sf-brand-sub">Denizli 37.7765° N, 29.0864° E</span>
          </div>
        </div>

        <div className="sf-topbar-stats">
          <StatsBar stats={stats} activeFilter={statusFilter} onFilter={handleFilterChange} />
        </div>

        <div className="sf-topbar-actions">
          <button
            type="button"
            onClick={() => setMobileView((v) => (v === 'queue' ? 'map' : 'queue'))}
            className="sf-btn sf-btn--sm sf-mobile-toggle"
          >
            {mobileView === 'queue' ? 'Harita' : 'Liste'}
          </button>

          <button
            type="button"
            onClick={() => setIsNewOrderOpen(true)}
            className="sf-btn sf-btn--sm sf-btn--accent-outline"
          >
            + Yeni sipariş
          </button>

          <button
            type="button"
            onClick={handleClearAllOrders}
            disabled={orders.length === 0 && !(stats.total > 0)}
            title="Tüm siparişleri ve mevcut rotayı sil"
            className="sf-btn sf-btn--sm sf-btn--danger"
          >
            Temizle
          </button>
        </div>
      </header>

      {/* Main Split Mission Control Workspace */}
      <div
        style={{ '--rail-w': `${sidebarWidth}px` }}
        className={`sf-workspace ${hudActive ? 'sf-workspace--hud' : ''}`}
      >
        <aside
          aria-label="Sipariş kuyruğu ve rota optimizasyonu"
          className={`sf-rail ${mobileView === 'map' && !hudActive ? 'is-collapsed-mobile' : ''}`}
        >
          <RoutePanel
            routes={routes}
            onRoutesGenerated={handleRoutesGenerated}
            onOpenPreview={handleOpenPreview}
            onStartJourney={handleStartJourney}
          />

          <div className="sf-rail-header">
            <h2 className="sf-rail-heading">Sipariş akışı</h2>
            <div className="sf-rail-header-meta">
              {activeFilterLabel && (
                <button
                  type="button"
                  onClick={() => handleFilterChange(null)}
                  className="sf-btn--link"
                >
                  Tümü
                </button>
              )}
              <span className="sf-rail-count">
                {loading
                  ? 'Yükleniyor…'
                  : `${orders.length} kayıt${activeFilterLabel ? ` (${activeFilterLabel})` : ''}`}
              </span>
            </div>
          </div>

          <div className={`sf-queue ${isQueueCentered ? 'sf-queue--empty' : ''}`}>
            {error && (
              <div role="alert" className="sf-banner sf-banner--error sf-queue-banner">
                {error}
              </div>
            )}

            {loading && orders.length === 0 && (
              <div className="sf-state-box">
                <span className="sf-spinner" aria-hidden="true" />
                <p className="sf-state-title">Siparişler yükleniyor</p>
                <p className="sf-state-copy">Backend API ile bağlantı kuruluyor…</p>
              </div>
            )}

            {!loading && !error && orders.length === 0 && (
              <div className="sf-state-box">
                <p className="sf-state-title">Sipariş bulunamadı</p>
                <p className="sf-state-copy">
                  Yeni bir sipariş ekleyebilir veya üstteki durum filtresini değiştirebilirsiniz.
                </p>
                <button
                  type="button"
                  onClick={() => setIsNewOrderOpen(true)}
                  className="sf-btn sf-btn--sm sf-btn--accent-outline"
                >
                  + Yeni sipariş ekle
                </button>
              </div>
            )}

            {orders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                isSelected={selectedOrder?.id === order.id}
                onSelect={handleSelectOrder}
                onResolve={setResolveTarget}
                onRetry={handleRegeocode}
                onDelete={handleDeleteOrder}
              />
            ))}
          </div>
        </aside>

        {!hudActive && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Panel genişliğini ayarla"
            onMouseDown={startResizing}
            className="sf-resizer"
            title="Genişliği ayarlamak için sürükleyin"
          >
            <div className="sf-resizer-line" />
          </div>
        )}

        <main className="sf-map-stage">
          <MapView
            orders={orders}
            selectedOrder={selectedOrder}
            routes={routes}
            isNavigating={isNavigating}
            showRoutePreview={showRoutePreview}
            currentStopIndex={currentStopIndex}
            deliveryStops={deliveryStops}
            sidebarWidth={sidebarWidth}
            mobileView={mobileView}
          />
        </main>
      </div>

      <NavigationHUD
        isNavigating={isNavigating}
        showRoutePreview={showRoutePreview}
        routes={routes}
        currentStopIndex={currentStopIndex}
        deliveryStops={deliveryStops}
        currentTargetStop={currentTargetStop}
        distanceToNextStop={distanceToNextStop}
        onStartJourney={handleStartJourney}
        onExitNavigation={handleExitNavigation}
        onClosePreview={handleClosePreview}
        onMarkDelivered={handleMarkDelivered}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`sf-toast ${toast.type === 'success' ? 'sf-toast--success' : ''}`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Bildirimi kapat"
            className="sf-btn sf-btn--sm"
          >
            Kapat
          </button>
        </div>
      )}

      {isNewOrderOpen && (
        <NewOrderModal
          onClose={() => setIsNewOrderOpen(false)}
          onCreated={(keepOpen) => {
            if (!keepOpen) {
              setIsNewOrderOpen(false);
            }
            refresh();
            setTimeout(() => refresh(), 1800);
          }}
        />
      )}

      {resolveTarget && (
        <ResolveModal
          order={resolveTarget}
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
