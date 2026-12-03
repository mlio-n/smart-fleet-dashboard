import { memo, useEffect, useMemo } from 'react';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap, ZoomControl } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {
  DEPOT_COORDS,
  DEFAULT_MAP_ZOOM,
  STATUS_LABELS,
  STATUS_MARKER_CLASSES,
  ROUTE_POLY_CLASSES,
} from '../constants';

import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const DEPOT_ICON = L.divIcon({
  className: '',
  html: '<div class="sf-marker--depot" aria-label="Merkez Depo"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 10h6v11H9z"/></svg></div>',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  popupAnchor: [0, -17],
});

const VEHICLE_ICON = L.divIcon({
  className: '',
  html: '<div class="sf-marker--vehicle" aria-label="Dağıtım Aracı"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" aria-hidden="true"><path d="M12 3l7 16-7-3.5L5 19 12 3z"/></svg></div>',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  popupAnchor: [0, -17],
});

const iconCache = new Map();

function createStatusIcon(status, isSelected) {
  const key = `${status}_${isSelected ? 1 : 0}`;
  let icon = iconCache.get(key);
  if (!icon) {
    const baseClass = STATUS_MARKER_CLASSES[status] || 'sf-marker';
    const cls = isSelected ? `${baseClass} sf-marker--selected` : baseClass;
    const size = isSelected ? 18 : 14;
    icon = L.divIcon({
      className: '',
      html: `<div class="${cls}"></div>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -size / 2],
    });
    iconCache.set(key, icon);
  }
  return icon;
}

function FlyToSelected({ selected, isNavigating }) {
  const map = useMap();
  useEffect(() => {
    if (!isNavigating && selected?.latitude != null && selected?.longitude != null) {
      map.flyTo([selected.latitude, selected.longitude], 15, { duration: 0.7 });
    }
  }, [selected, isNavigating, map]);
  return null;
}

function AutoFitRoute({ routes, isNavigating, showRoutePreview }) {
  const map = useMap();
  useEffect(() => {
    if (!isNavigating && !showRoutePreview && routes?.routes?.length > 0) {
      const allPoints = [];
      routes.routes.forEach((r) => {
        if (r.geometry && r.geometry.length > 0) {
          allPoints.push(...r.geometry);
        } else if (r.stops) {
          r.stops.forEach((s) => {
            if (s.lat != null && s.lon != null) {
              allPoints.push([s.lat, s.lon]);
            }
          });
        }
      });
      if (allPoints.length > 0) {
        map.fitBounds(allPoints, { padding: [48, 48], maxZoom: 15 });
      }
    }
  }, [routes, isNavigating, showRoutePreview, map]);
  return null;
}

function CenterPreviewZoom({ showRoutePreview }) {
  const map = useMap();
  useEffect(() => {
    if (showRoutePreview) {
      map.flyTo(DEPOT_COORDS, 15, { duration: 0.9 });
    }
  }, [showRoutePreview, map]);
  return null;
}

function CourierNavigationFocus({ isNavigating, courierPosition }) {
  const map = useMap();
  useEffect(() => {
    if (isNavigating && courierPosition) {
      map.flyTo(courierPosition, 16, { duration: 0.9 });
    }
  }, [isNavigating, courierPosition, map]);
  return null;
}

function AutoResizeMap({ isNavigating, showRoutePreview, sidebarWidth, mobileView }) {
  const map = useMap();
  useEffect(() => {
    const t1 = setTimeout(() => map.invalidateSize(), 60);
    const t2 = setTimeout(() => map.invalidateSize(), 260);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isNavigating, showRoutePreview, sidebarWidth, mobileView, map]);
  return null;
}

function MapView({
  orders,
  selectedOrder,
  routes,
  isNavigating = false,
  showRoutePreview = false,
  currentStopIndex = 0,
  deliveryStops = [],
  sidebarWidth,
  mobileView,
}) {
  const ordersWithCoords = useMemo(
    () => orders.filter((o) => o.latitude != null && o.longitude != null),
    [orders]
  );

  const courierPosition = useMemo(() => {
    if (!isNavigating) return null;
    if (currentStopIndex === 0 || !deliveryStops || deliveryStops.length === 0) {
      return DEPOT_COORDS;
    }
    const prev = deliveryStops[currentStopIndex - 1];
    if (prev && prev.lat != null && prev.lon != null) {
      return [prev.lat, prev.lon];
    }
    return DEPOT_COORDS;
  }, [isNavigating, currentStopIndex, deliveryStops]);

  const primaryRoute = routes?.routes?.[0];
  const routeLegs = useMemo(() => {
    if (!primaryRoute) return [];
    if (Array.isArray(primaryRoute.legs_geometry) && primaryRoute.legs_geometry.length > 0) {
      return primaryRoute.legs_geometry;
    }
    const validStops = (primaryRoute.stops || []).filter((s) => s.lat != null && s.lon != null);
    const result = [];
    for (let i = 0; i < validStops.length - 1; i++) {
      result.push([
        [validStops[i].lat, validStops[i].lon],
        [validStops[i + 1].lat, validStops[i + 1].lon],
      ]);
    }
    return result;
  }, [primaryRoute]);

  const overviewRouteLines = useMemo(() => {
    return (routes?.routes || []).map((route, idx) => {
      const hasGeometry = Array.isArray(route.geometry) && route.geometry.length > 1;
      const positions = hasGeometry
        ? route.geometry
        : route.stops
            .filter((s) => s.lat != null && s.lon != null)
            .map((s) => [s.lat, s.lon]);

      return {
        positions,
        className: ROUTE_POLY_CLASSES[idx % ROUTE_POLY_CLASSES.length],
        vehicle: route.vehicle,
      };
    });
  }, [routes]);

  return (
    <>
      <MapContainer
        center={DEPOT_COORDS}
        zoom={DEFAULT_MAP_ZOOM}
        zoomControl={false}
        style={{ height: '100%', width: '100%' }}
      >
        <ZoomControl position="bottomright" />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />

        <FlyToSelected selected={selectedOrder} isNavigating={isNavigating || showRoutePreview} />
        <AutoFitRoute routes={routes} isNavigating={isNavigating} showRoutePreview={showRoutePreview} />
        <CenterPreviewZoom showRoutePreview={showRoutePreview} />
        <CourierNavigationFocus isNavigating={isNavigating} courierPosition={courierPosition} />
        <AutoResizeMap
          isNavigating={isNavigating}
          showRoutePreview={showRoutePreview}
          sidebarWidth={sidebarWidth}
          mobileView={mobileView}
        />

        <Marker position={DEPOT_COORDS} icon={DEPOT_ICON}>
          <Popup>
            <div className="sf-popup-body">
              <div className="sf-popup-head">
                <span className="sf-popup-title">Merkez Dağıtım Deposu</span>
              </div>
              <span className="sf-popup-addr">Denizli Lojistik Üssü</span>
              <span className="sf-popup-mono">37.7765° N, 29.0864° E</span>
            </div>
          </Popup>
        </Marker>

        {isNavigating && courierPosition && (
          <Marker position={courierPosition} icon={VEHICLE_ICON} zIndexOffset={2000}>
            <Popup>
              <div className="sf-popup-body">
                <span className="sf-popup-title">Dağıtım Aracı</span>
                <span className="sf-popup-mono">
                  {courierPosition[0].toFixed(4)}° N, {courierPosition[1].toFixed(4)}° E
                </span>
              </div>
            </Popup>
          </Marker>
        )}

        {ordersWithCoords.map((order) => {
          const isSelected = selectedOrder?.id === order.id;
          return (
            <Marker
              key={order.id}
              position={[order.latitude, order.longitude]}
              icon={createStatusIcon(order.status, isSelected)}
            >
              <Popup>
                <div className="sf-popup-body">
                  <div className="sf-popup-head">
                    <span className="sf-popup-title">{order.customer_name}</span>
                    <span className="sf-popup-mono">#{order.id}</span>
                  </div>
                  <p className="sf-popup-addr">{order.raw_address}</p>
                  <div className="sf-popup-foot">
                    <span>{STATUS_LABELS[order.status] || order.status}</span>
                    <span className="sf-popup-mono">{order.weight} kg</span>
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {isNavigating
          ? routeLegs.map((legPositions, legIdx) => {
              let className = 'sf-poly-upcoming';
              let opacity = 0.65;
              let weight = 4;
              let dashArray = null;

              if (legIdx < currentStopIndex) {
                className = 'sf-poly-past';
                opacity = 0.45;
                weight = 3;
                dashArray = '6, 6';
              } else if (legIdx === currentStopIndex) {
                className = 'sf-poly-active';
                opacity = 1.0;
                weight = 6;
              }

              return (
                <Polyline
                  key={`nav-leg-${legIdx}`}
                  positions={legPositions}
                  pathOptions={{
                    className,
                    weight,
                    opacity,
                    dashArray,
                    lineJoin: 'miter',
                    lineCap: 'square',
                  }}
                />
              );
            })
          : overviewRouteLines.map((line, idx) => (
              <Polyline
                key={`overview-route-${idx}`}
                positions={line.positions}
                pathOptions={{
                  className: line.className,
                  weight: 4,
                  opacity: 0.9,
                  lineJoin: 'miter',
                  lineCap: 'square',
                }}
              />
            ))}
      </MapContainer>

      <div className="sf-map-telemetry" aria-label="Harita telemetri bilgisi">
        <span>
          Depo <strong>37.7765° N, 29.0864° E</strong>
        </span>
        <span>
          Koordinatlı <strong>{ordersWithCoords.length}/{orders.length}</strong>
        </span>
        {isNavigating && deliveryStops.length > 0 && (
          <span>
            Durak <strong>{Math.min(currentStopIndex + 1, deliveryStops.length)}/{deliveryStops.length}</strong>
          </span>
        )}
      </div>
    </>
  );
}

export default memo(MapView);
