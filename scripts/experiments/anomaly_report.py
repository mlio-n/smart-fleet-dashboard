"""
scripts/experiments/anomaly_report.py
-------------------------------------
1c. Real Nominatim + Shapely point-in-polygon audit on the 38 demo orders from
scripts/seed_demo.py using an isolated temporary SQLite database.

Never modifies backend/smart_fleet.db or application code.
Exits non-zero if Nominatim is unreachable.

Output:
- scripts/experiments/results/anomaly_report.json
"""

import json
import os
import shutil
import sys
import tempfile
import requests
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BACKEND = os.path.join(ROOT, "backend")
SCRIPTS = os.path.join(ROOT, "scripts")
RESULTS_DIR = os.path.join(os.path.dirname(__file__), "results")

sys.path.insert(0, BACKEND)
sys.path.insert(0, SCRIPTS)

from database import Base
from models import Order, OrderStatus
from services import geocoding
import seed_demo


def probe_nominatim() -> None:
    resp = requests.get(
        geocoding.NOMINATIM_URL,
        params={"q": "Denizli, Turkey", "format": "json", "limit": 1},
        headers=geocoding.NOMINATIM_HEADERS,
        timeout=10,
    )
    resp.raise_for_status()


def classify_anomaly_reason(order: Order) -> str:
    if order.place_rank is None:
        return "Nominatim sonucu boş (no_results)"
    if order.place_rank < geocoding.MIN_PLACE_RANK:
        return f"Düşük place_rank ({order.place_rank} < {geocoding.MIN_PLACE_RANK})"
    return f"Denizli ilçe sınırı (+750 m tampon) dışı (place_rank={order.place_rank})"


def main() -> int:
    try:
        probe_nominatim()
    except Exception as exc:
        print(f"NOMINATIM_UNREACHABLE: {exc}", file=sys.stderr)
        return 2

    os.makedirs(RESULTS_DIR, exist_ok=True)
    tmp_dir = tempfile.mkdtemp(prefix="smart_fleet_anomaly_audit_")
    orig_session_local = geocoding.SessionLocal

    try:
        db_path = os.path.join(tmp_dir, "audit.db")
        engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
        Base.metadata.create_all(bind=engine)
        TempSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
        geocoding.SessionLocal = TempSessionLocal

        db = TempSessionLocal()
        order_meta: dict[int, bool] = {}  # order_id -> is_intentional_anomaly
        order_ids: list[int] = []
        try:
            for idx, item in enumerate(seed_demo.DEMO_ORDERS):
                o = Order(
                    customer_name=item["customer_name"],
                    raw_address=item["raw_address"],
                    weight=item["weight"],
                    status=OrderStatus.PENDING,
                )
                db.add(o)
                db.flush()
                order_ids.append(o.id)
                order_meta[o.id] = (idx >= 34)  # last 4 in seed_demo.DEMO_ORDERS are intentional anomalies
            db.commit()
        finally:
            db.close()

        geocoding.process_orders_geocoding(order_ids)

        db = TempSessionLocal()
        try:
            orders = db.query(Order).order_by(Order.id.asc()).all()
            pending_with_coords = [
                o for o in orders
                if o.status == OrderStatus.PENDING and o.latitude is not None and o.longitude is not None
            ]
            anomalies = [o for o in orders if o.status == OrderStatus.ANOMALY]

            false_positives = []
            for o in orders:
                if not order_meta[o.id] and o.status == OrderStatus.ANOMALY:
                    false_positives.append({
                        "order_id": o.id,
                        "customer_name": o.customer_name,
                        "raw_address": o.raw_address,
                        "place_rank": o.place_rank,
                        "reason": classify_anomaly_reason(o),
                    })

            intentional_results = []
            caught_intentional = 0
            for o in orders:
                if order_meta[o.id]:
                    caught = o.status == OrderStatus.ANOMALY
                    if caught:
                        caught_intentional += 1
                    intentional_results.append({
                        "order_id": o.id,
                        "customer_name": o.customer_name,
                        "raw_address": o.raw_address,
                        "status": o.status.value,
                        "place_rank": o.place_rank,
                        "reason": classify_anomaly_reason(o) if caught else "caught=False (geocoded)",
                    })

            report = {
                "total_orders": len(orders),
                "realistic_count": 34,
                "intentional_broken_count": 4,
                "pending_with_coords": len(pending_with_coords),
                "anomaly_total": len(anomalies),
                "realistic_false_positives_count": len(false_positives),
                "realistic_false_positives": false_positives,
                "intentional_caught_count": caught_intentional,
                "intentional_results": intentional_results,
            }
        finally:
            db.close()
            engine.dispose()

        out_path = os.path.join(RESULTS_DIR, "anomaly_report.json")
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)

        print(
            f"ANOMALY_OK total={report['total_orders']} pending_coords={report['pending_with_coords']} "
            f"anomaly={report['anomaly_total']} false_pos={report['realistic_false_positives_count']} "
            f"intentional_caught={report['intentional_caught_count']}/4"
        )
        return 0
    finally:
        geocoding.SessionLocal = orig_session_local
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
