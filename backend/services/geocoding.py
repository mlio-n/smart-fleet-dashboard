"""
services/geocoding.py
---------------------
Asynchronous geocoding worker and Turkish address parsing helpers
using OpenStreetMap Nominatim with rate limiting and street fallbacks.
"""

import json
import math
import re
import threading
import time
import logging
from functools import lru_cache
from pathlib import Path
import requests
from requests.adapters import HTTPAdapter
import numpy as np
import shapely
from shapely.geometry import Point, shape
from shapely.ops import unary_union
from shapely.prepared import prep
from sqlalchemy.orm import Session

from database import SessionLocal
from models import Order, OrderStatus

logger = logging.getLogger("smart_fleet.geocoding")

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_HEADERS = {"User-Agent": "ArvatoSupportPoC_v1.0", "Accept-Language": "tr"}
RATE_LIMIT_SLEEP = 1.2   # seconds – required by OSM usage policy
MIN_PLACE_RANK = 26      # results below this threshold are treated as anomalies

_nominatim_lock = threading.Lock()
_last_request_ts = 0.0

_cache_lock = threading.Lock()
_nominatim_cache: dict[str, list] = {}
_MAX_CACHE_ENTRIES = 512

_in_flight_cond = threading.Condition()
_in_flight_order_ids: set[int] = set()


def mark_geocoding_queued(order_ids: list[int]) -> None:
    """Register order IDs as actively queued or in progress for geocoding."""
    if not order_ids:
        return
    with _in_flight_cond:
        _in_flight_order_ids.update(order_ids)


def clear_in_flight_order_ids(order_ids: list[int] | None = None) -> None:
    """Remove completed/deleted order IDs from in-flight tracking and wake waiters."""
    with _in_flight_cond:
        if order_ids is None:
            _in_flight_order_ids.clear()
        else:
            _in_flight_order_ids.difference_update(order_ids)
        _in_flight_cond.notify_all()


def wait_for_pending_geocoding(order_ids: list[int], timeout_s: float = 90.0) -> list[int]:
    """Wait until all target order IDs leave in-flight geocoding or timeout elapses."""
    target = set(order_ids)
    if not target:
        return []
    deadline = time.monotonic() + max(0.0, timeout_s)
    with _in_flight_cond:
        while True:
            remaining = target & _in_flight_order_ids
            if not remaining:
                return []
            left = deadline - time.monotonic()
            if left <= 0:
                return sorted(remaining)
            _in_flight_cond.wait(timeout=left)

DISTRICTS_GEOJSON_PATH = Path(__file__).resolve().parent.parent / "data" / "denizli_districts.geojson"
BOUNDARY_BUFFER_METERS = 750.0
_REF_LON = 29.1
_REF_LAT = 37.8
_METERS_PER_DEG_LON = 111_320.0 * math.cos(math.radians(_REF_LAT))
_METERS_PER_DEG_LAT = 111_132.0


def _to_local_meters(lon: float, lat: float) -> tuple[float, float]:
    """Project WGS-84 (lon, lat) onto a local metric plane centred on Denizli."""
    return (
        (lon - _REF_LON) * _METERS_PER_DEG_LON,
        (lat - _REF_LAT) * _METERS_PER_DEG_LAT,
    )


def _project_coords_to_meters(coords: np.ndarray) -> np.ndarray:
    """Vectorized projection of (N, 2) WGS-84 (lon, lat) coordinates to local metres."""
    return np.column_stack([
        (coords[:, 0] - _REF_LON) * _METERS_PER_DEG_LON,
        (coords[:, 1] - _REF_LAT) * _METERS_PER_DEG_LAT,
    ])


@lru_cache(maxsize=1)
def _get_prepared_denizli_boundary():
    """Load Denizli district polygons, apply a 750 m metric buffer, and prepare for containment checks."""
    with DISTRICTS_GEOJSON_PATH.open("r", encoding="utf-8") as fh:
        fc = json.load(fh)
    geoms = [
        shapely.transform(shape(feature["geometry"]), _project_coords_to_meters)
        for feature in fc.get("features", [])
    ]
    if not geoms:
        raise RuntimeError(f"No district polygons found in {DISTRICTS_GEOJSON_PATH}")
    buffered = unary_union(geoms).buffer(BOUNDARY_BUFFER_METERS)
    return prep(buffered)


def is_within_denizli_bounds(lat: float, lon: float) -> bool:
    """Return True if (lat, lon) falls inside Denizli's 19 districts plus the 750 m buffer."""
    x_m, y_m = _to_local_meters(lon, lat)
    return _get_prepared_denizli_boundary().contains(Point(x_m, y_m))


_ADDRESS_NOISE_RE = re.compile(
    r"(?i)(?:,?\s*\b(?:kapı\s*no|bina\s*no|no|kat|daire)\b\.?\s*:?\s*\d[\w/-]*|,?\s*\b(?:blok|apt)\b\.?\s*:?\s*[A-Za-z0-9]{1,4}\b)"
)
_PAU_UNIT_SUFFIXES = (
    "fakültesi",
    "yüksekokulu",
    "enstitüsü",
    "meslek yüksekokulu",
    "hastanesi",
    "yerleşkesi",
    "kampüsü",
    "teknokent",
)
_CONCRETE_PLACE_SUFFIXES = (
    "caddesi",
    "cad.",
    "bulvarı",
    "bulv.",
    "sokak",
    "sokağı",
    "sok.",
    "mahallesi",
    "mah.",
    "fakültesi",
    "üniversitesi",
    "yüksekokulu",
    "enstitüsü",
    "hastanesi",
    "lisesi",
    "okulu",
    "avm",
    "kampüsü",
    "yerleşkesi",
    "meydanı",
    "parkı",
    "stadyumu",
    "otogarı",
    "teknokent",
)
_GENERIC_DENIZLI_TOKENS = {"denizli", "pamukkale", "merkezefendi"}
_ADMIN_ONLY_TOKENS = frozenset({
    # 19 Denizli districts (Turkish lowercase + ASCII-folded variants)
    "acıpayam", "acipayam",
    "babadağ", "babadag",
    "baklan",
    "bekilli",
    "beyağaç", "beyagac",
    "bozkurt",
    "buldan",
    "çal", "cal",
    "çameli", "cameli",
    "çardak", "cardak",
    "çivril", "civril",
    "güney", "guney",
    "honaz",
    "kale",
    "merkezefendi",
    "pamukkale",
    "sarayköy", "saraykoy",
    "serinhisar",
    "tavas",
    # Province, country, and generic administrative labels
    "denizli",
    "türkiye", "turkiye", "turkey",
    "merkez",
    "ilçesi", "ilcesi",
    "ili", "il",
    "ege",
    "bölgesi", "bolgesi",
})
_TRAILING_DENIZLI_RE = re.compile(
    r"(?i)(?:^|,\s*|\s+)(?:(?:pamukkale|merkezefendi)\s*(?:/|,)\s*)?denizli\s*$"
)
_LEADING_ADMIN_STREET_RE = re.compile(
    r"(?i)^(?:[^,]+?\b(?:mahallesi|mah\.?|caddesi|cad\.?|cd\.?|bulvarı|bulv\.?|blv\.?|sokağı|sokak|sok\.?|sk\.?)\s*,?\s*)+"
)


def _tr_lower(text: str) -> str:
    return text.replace("İ", "i").replace("I", "ı").lower()


def is_vague_admin_only_address(raw: str) -> bool:
    """Return True if raw contains only district/province/country/postal-code tokens."""
    tokens = re.findall(r"[a-zçğıöşü0-9]+", _tr_lower(raw or ""))
    if not tokens:
        return True
    return all(tok in _ADMIN_ONLY_TOKENS or re.fullmatch(r"20\d{3}", tok) for tok in tokens)


def _strip_trailing_denizli(text: str) -> str:
    return _TRAILING_DENIZLI_RE.sub("", text).strip(" ,./-")


def _extract_poi_after_street_or_mahalle(text: str) -> tuple[str | None, str | None]:
    """Strip leading Mahalle/Cadde/Bulvar/Sokak segments to isolate a trailing POI."""
    stripped = _LEADING_ADMIN_STREET_RE.sub("", text).strip(" ,.-")
    if not stripped or _tr_lower(stripped) == _tr_lower(text.strip()):
        return None, None
    core = _strip_trailing_denizli(stripped)
    if not core or _tr_lower(core) in _GENERIC_DENIZLI_TOKENS:
        return None, None
    return stripped, core


def extract_street_fallback(raw: str) -> str | None:
    """
    Extract street/avenue name and city for Nominatim fallback when exact
    Turkish address (with door number or district mismatch) returns empty.
    """
    if not raw:
        return None
    match = re.search(
        r"([A-Za-z\u00C0-\u017F0-9\s]+?\s+(?:Caddesi|Bulvarı|Sokak|Sokağı|(?:Cad|Cd|Bulv|Blv|Sok|Sk)\.?))(?=\s|,|/|$)",
        raw,
        re.IGNORECASE,
    )
    if not match:
        return None
    street = match.group(1).strip()
    if "," in street:
        street = street.split(",")[-1].strip()
    street = re.sub(r"(?i)^.*?\b(?:mahallesi|mah\.?)\s+", "", street).strip()
    street = re.sub(r"(?i)\b(?:cad|cd)\.?(?=\s|$)", "Caddesi", street)
    street = re.sub(r"(?i)\b(?:bulv|blv)\.?(?=\s|$)", "Bulvarı", street)
    street = re.sub(r"(?i)\b(?:sok|sk)\.?(?=\s|$)", "Sokak", street)
    street = re.sub(r"\s+", " ", street).strip(" ,.")
    if not street:
        return None

    city = "Denizli"
    raw_low = _tr_lower(raw)
    for d in ["Pamukkale", "Merkezefendi"]:
        if d.lower() in raw_low:
            city = f"{d}, Denizli"
            break
    return f"{street}, {city}"


def _append_candidate(candidates: list[str], seen: set[str], value: str | None) -> None:
    if not value:
        return
    normalized = re.sub(r"\s*,\s*", ", ", re.sub(r"\s+", " ", value.strip())).strip(" ,")
    if not normalized:
        return
    key = _tr_lower(normalized)
    if key not in seen:
        seen.add(key)
        candidates.append(normalized)


def _append_pau_variants(candidates: list[str], seen: set[str], segment: str | None) -> None:
    if not segment:
        return
    core = _strip_trailing_denizli(segment)
    if not core:
        return
    core_low = _tr_lower(core)
    if "pamukkale üniversitesi" in core_low:
        _append_candidate(candidates, seen, f"{core}, Denizli")
        pau_alias = re.sub(r"(?i)pamukkale\s+üniversitesi", "PAÜ", core).strip()
        _append_candidate(candidates, seen, f"{pau_alias}, Denizli")
        sub_unit = re.sub(r"(?i)pamukkale\s+üniversitesi", "", core).strip(" ,.-")
        if sub_unit and any(suf in _tr_lower(sub_unit) for suf in _PAU_UNIT_SUFFIXES):
            _append_candidate(candidates, seen, f"{sub_unit}, Denizli")
    elif re.search(r"(?i)\bpaü\b", core_low):
        expanded = re.sub(r"(?i)\bpaü\b", "Pamukkale Üniversitesi", core).strip()
        _append_candidate(candidates, seen, f"{expanded}, Denizli")
        sub_unit = re.sub(r"(?i)\bpaü\b", "", core).strip(" ,.-")
        if sub_unit and any(suf in _tr_lower(sub_unit) for suf in _PAU_UNIT_SUFFIXES):
            _append_candidate(candidates, seen, f"{sub_unit}, Denizli")
        _append_candidate(candidates, seen, f"{core}, Denizli")


def build_geocoding_candidates(raw: str) -> list[str]:
    """
    Build ordered Nominatim fallback queries (most specific -> general) for
    Turkish Denizli addresses, handling apartment noise, university/PAÜ
    aliases, multi-segment POIs, and street-level fallbacks.
    """
    raw_clean = (raw or "").strip()
    if not raw_clean or is_vague_admin_only_address(raw_clean):
        return []

    candidates: list[str] = []
    seen: set[str] = set()

    # 1. Exact input
    _append_candidate(candidates, seen, raw_clean)

    # 2. Strip building/apartment/floor tokens
    stripped_noise = _ADDRESS_NOISE_RE.sub("", raw_clean)
    cleaned = re.sub(r"\s*,\s*,+", ", ", stripped_noise).strip(" ,")
    if cleaned:
        _append_candidate(candidates, seen, cleaned)
    else:
        cleaned = raw_clean

    # 3. Trailing POI after leading Mahalle/Cadde/Bulvar/Sokak prefixes
    poi_with_region, poi_core = _extract_poi_after_street_or_mahalle(cleaned)
    if poi_with_region:
        _append_candidate(candidates, seen, poi_with_region)
    if poi_core:
        _append_candidate(candidates, seen, f"{poi_core}, Denizli")
        _append_pau_variants(candidates, seen, poi_core)

    # 4. Bidirectional Pamukkale Üniversitesi <-> PAÜ expansion on leading segment
    lead = cleaned.split(",")[0].strip()
    _append_pau_variants(candidates, seen, lead)

    # 5. Multi-part comma-separated POI fallback
    if "," in cleaned and len(lead.split()) >= 2:
        _append_candidate(candidates, seen, f"{lead}, Denizli")

    # 6. Street/avenue/boulevard fallback (with abbreviated suffixes expanded)
    _append_candidate(candidates, seen, extract_street_fallback(cleaned))

    # 7. Unqualified landmark/street -> append Denizli
    cleaned_low = _tr_lower(cleaned)
    if "denizli" not in cleaned_low and any(suf in cleaned_low for suf in _CONCRETE_PLACE_SUFFIXES):
        _append_candidate(candidates, seen, f"{cleaned}, Denizli")

    return candidates


def _flag_anomaly(order: Order, place_rank: int | None = None) -> None:
    """Clear coordinates and mark an order as ANOMALY."""
    order.latitude = None
    order.longitude = None
    order.place_rank = place_rank
    order.status = OrderStatus.ANOMALY
    order.was_anomalous = True


def _nominatim_search(session: requests.Session, query: str) -> list:
    """Run a single rate-limited Nominatim search with caching and 429/5xx retry."""
    global _last_request_ts
    cache_key = _tr_lower(query.strip())
    if cache_key:
        with _cache_lock:
            cached = _nominatim_cache.get(cache_key)
            if cached is not None:
                return list(cached)

    params = {"q": query, "format": "json", "addressdetails": 1, "limit": 5}

    with _nominatim_lock:
        for attempt in range(2):
            elapsed = time.monotonic() - _last_request_ts
            if elapsed < RATE_LIMIT_SLEEP:
                time.sleep(RATE_LIMIT_SLEEP - elapsed)
            response = session.get(NOMINATIM_URL, params=params, timeout=10)
            _last_request_ts = time.monotonic()
            if response.status_code in (429, 500, 502, 503, 504) and attempt == 0:
                logger.warning(
                    "Nominatim HTTP %s for query %r; retrying after backoff.",
                    response.status_code,
                    query,
                )
                time.sleep(1.5)
                continue
            response.raise_for_status()
            break

    results = response.json()
    if not isinstance(results, list):
        return []

    # Prefer results inside Denizli bounds while preserving Nominatim's relevance
    # rank so vague area queries keep their low place_rank and trigger ANOMALY.
    def _sort_key(item: dict) -> int:
        try:
            lat = float(item["lat"])
            lon = float(item["lon"])
            return 0 if is_within_denizli_bounds(lat, lon) else 1
        except (KeyError, TypeError, ValueError):
            return 1

    sorted_results = sorted(results, key=_sort_key) if results else []
    if cache_key:
        with _cache_lock:
            if len(_nominatim_cache) >= _MAX_CACHE_ENTRIES:
                _nominatim_cache.clear()
            _nominatim_cache[cache_key] = list(sorted_results)
    return sorted_results


def search_nominatim_with_fallbacks(session: requests.Session, raw_address: str) -> list:
    """Query Nominatim across ordered fallback candidates until a match is found."""
    candidates = build_geocoding_candidates(raw_address)
    for idx, query in enumerate(candidates):
        if idx > 0:
            logger.info("Geocoding fallback attempt %s for %r -> %r", idx, raw_address, query)
        try:
            results = _nominatim_search(session, query)
        except (requests.RequestException, ValueError) as exc:
            logger.warning("Nominatim request failed for query %r: %s", query, exc)
            results = []
        if results:
            return results
    return []


def geocode_query_single(query: str) -> dict | None:
    """Synchronously geocode an open address string using fallback candidates."""
    cleaned = (query or "").strip()
    if not cleaned:
        return None

    session = requests.Session()
    session.headers.update(NOMINATIM_HEADERS)
    adapter = HTTPAdapter(pool_connections=2, pool_maxsize=2)
    session.mount("https://", adapter)
    session.mount("http://", adapter)

    try:
        results = search_nominatim_with_fallbacks(session, cleaned)
        if not results:
            return None
        best = results[0]
        return {
            "latitude": float(best["lat"]),
            "longitude": float(best["lon"]),
            "place_rank": int(best.get("place_rank", 0)),
            "display_name": best.get("display_name", cleaned),
        }
    finally:
        session.close()


def _geocode_order(session: requests.Session, order: Order) -> None:
    """Geocode one order in place and apply the anomaly business rules."""
    order_id = order.id
    results = search_nominatim_with_fallbacks(session, order.raw_address)

    # Business rule evaluation
    if not results:
        logger.warning("Order id=%s flagged ANOMALY – Nominatim returned no results.", order_id)
        _flag_anomaly(order)
        return

    best_match = results[0]
    place_rank = int(best_match.get("place_rank", 0))
    lat = float(best_match["lat"])
    lon = float(best_match["lon"])

    if place_rank < MIN_PLACE_RANK:
        logger.warning("Order id=%s flagged ANOMALY – place_rank=%s < %s.", order_id, place_rank, MIN_PLACE_RANK)
        _flag_anomaly(order, place_rank)
    elif not is_within_denizli_bounds(lat, lon):
        logger.warning(
            "Order id=%s flagged ANOMALY – coordinates (%.6f, %.6f) outside Denizli district boundaries.",
            order_id, lat, lon,
        )
        _flag_anomaly(order, place_rank)
    else:
        logger.info("Order id=%s geocoded successfully (lat=%.6f, lon=%.6f, place_rank=%s).", order_id, lat, lon, place_rank)
        order.latitude = lat
        order.longitude = lon
        order.place_rank = place_rank


def process_orders_geocoding(order_ids: list[int]) -> None:
    """
    Background task: geocode each order via Nominatim and apply business rules.

    Business rules:
    - Empty API response -> status = ANOMALY, was_anomalous = True
    - place_rank < 26    -> status = ANOMALY, was_anomalous = True
    - place_rank >= 26   -> latitude / longitude / place_rank updated,
                            status remains PENDING (ready for routing)
    - Any unexpected per-order error -> that order becomes ANOMALY; the
      remaining orders in the batch are still processed.
    """
    mark_geocoding_queued(order_ids)
    db: Session = SessionLocal()
    session = requests.Session()
    session.headers.update(NOMINATIM_HEADERS)
    adapter = HTTPAdapter(pool_connections=5, pool_maxsize=5)
    session.mount("https://", adapter)
    session.mount("http://", adapter)

    try:
        for order_id in order_ids:
            try:
                order: Order | None = db.get(Order, order_id)
                if order is None:
                    logger.warning("Geocoding skipped – order id=%s not found.", order_id)
                    continue

                logger.info("Geocoding order id=%s  address=%r", order_id, order.raw_address)
                try:
                    _geocode_order(session, order)
                except Exception as exc:  # noqa: BLE001 – isolate failures per order
                    logger.exception("Unexpected geocoding error for order id=%s; flagging ANOMALY: %s", order_id, exc)
                    _flag_anomaly(order)

                db.commit()
            except Exception as db_exc:  # noqa: BLE001 – keep processing remaining orders
                logger.error("Failed to persist geocoding result for order id=%s: %s", order_id, db_exc)
                db.rollback()
            finally:
                clear_in_flight_order_ids([order_id])
    finally:
        clear_in_flight_order_ids(order_ids)
        session.close()
        db.close()
