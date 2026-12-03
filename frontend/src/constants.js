export const REFRESH_MS = 10_000;
export const MIN_SIDEBAR_WIDTH = 300;
export const MAX_SIDEBAR_WIDTH = 680;
export const DEFAULT_SIDEBAR_WIDTH = 390;

export const DEPOT_COORDS = [37.7765, 29.0864];
export const DEFAULT_MAP_ZOOM = 13;

export const STATUS_LABELS = {
  PENDING: 'Beklemede',
  ANOMALY: 'Anomali',
  RESOLVED_MANUALLY: 'Düzeltildi',
  ROUTED: 'Rotalandı',
  DELIVERED: 'Teslim edildi',
};

export const STATUS_TAG_CLASSES = {
  PENDING: 'sf-status-tag sf-status-tag--pending',
  ANOMALY: 'sf-status-tag sf-status-tag--anomaly',
  RESOLVED_MANUALLY: 'sf-status-tag sf-status-tag--resolved',
  ROUTED: 'sf-status-tag sf-status-tag--routed',
  DELIVERED: 'sf-status-tag sf-status-tag--delivered',
};

export const STATUS_MARKER_CLASSES = {
  PENDING: 'sf-marker sf-marker--pending',
  ANOMALY: 'sf-marker sf-marker--anomaly',
  RESOLVED_MANUALLY: 'sf-marker sf-marker--resolved',
  ROUTED: 'sf-marker sf-marker--routed',
  DELIVERED: 'sf-marker sf-marker--delivered',
};

export const ROUTE_POLY_CLASSES = [
  'sf-poly-overview-0',
  'sf-poly-overview-1',
  'sf-poly-overview-2',
];
