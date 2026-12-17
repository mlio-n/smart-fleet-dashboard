"""
routers/routes.py
-----------------
Route generation endpoint running the Evolutionary Genetic Algorithm (GA) CVRP solver.
"""

import json
import logging
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session

from database import get_db
from models import Order, OrderStatus, RoutePlan
from schemas import RouteGenerationRequest
from services.geocoding import process_orders_geocoding, wait_for_pending_geocoding
from utils import create_distance_matrix, get_route_driving_geometry
from routing import solve_cvrp

logger = logging.getLogger("smart_fleet.routing_router")

router = APIRouter(prefix="/routes", tags=["routes"])

# Central Depot – Denizli, Turkey
DEPOT_LATITUDE = 37.7765
DEPOT_LONGITUDE = 29.0864


def _unroute_status(order: Order) -> OrderStatus:
    """Return the pre-route status for a ROUTED order."""
    return (
        OrderStatus.RESOLVED_MANUALLY
        if (order.resolved_by is not None or order.resolved_at is not None)
        else OrderStatus.PENDING
    )


@router.post(
    "/generate",
    status_code=status.HTTP_200_OK,
    summary="Generate optimised delivery routes (CVRP)",
    description="Runs the GA CVRP solver on routable orders and transitions routed ones to ROUTED.",
)
def generate_routes(
    payload: RouteGenerationRequest,
    db: Session = Depends(get_db),
) -> dict:
    # Wait for any in-flight background geocoding tasks so recently submitted
    # PENDING orders are never silently omitted from route optimization.
    pending_ungeocoded_ids = [
        row[0]
        for row in (
            db.query(Order.id)
            .filter(
                Order.status == OrderStatus.PENDING,
                or_(Order.latitude.is_(None), Order.longitude.is_(None)),
            )
            .order_by(Order.id.asc())
            .all()
        )
    ]
    if pending_ungeocoded_ids:
        logger.info(
            "Route generation waiting for %s pending ungeocoded order(s): %s",
            len(pending_ungeocoded_ids),
            pending_ungeocoded_ids,
        )
        db.rollback()
        wait_for_pending_geocoding(
            pending_ungeocoded_ids,
            timeout_s=min(90.0, max(20.0, len(pending_ungeocoded_ids) * 4.0)),
        )
        still_pending_ids = [
            row[0]
            for row in (
                db.query(Order.id)
                .filter(
                    Order.id.in_(pending_ungeocoded_ids),
                    Order.status == OrderStatus.PENDING,
                    or_(Order.latitude.is_(None), Order.longitude.is_(None)),
                )
                .order_by(Order.id.asc())
                .all()
            )
        ]
        if still_pending_ids:
            logger.info(
                "Running synchronous geocoding fallback for %s pending order(s): %s",
                len(still_pending_ids),
                still_pending_ids,
            )
            db.rollback()
            process_orders_geocoding(still_pending_ids)
        db.expire_all()

    routable_statuses = [
        OrderStatus.PENDING,
        OrderStatus.RESOLVED_MANUALLY,
        OrderStatus.ROUTED,
    ]

    routable_orders: list[Order] = (
        db.query(Order)
        .filter(
            Order.status.in_(routable_statuses),
            Order.latitude.isnot(None),
            Order.longitude.isnot(None),
        )
        .order_by(Order.id.asc())
        .all()
    )

    if not routable_orders:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No routable orders found. Orders must have status PENDING or RESOLVED_MANUALLY and valid coordinates.",
        )

    logger.info("Route generation – %s routable order(s) found.", len(routable_orders))

    # 1. Coordinates list (Depot at index 0)
    coordinates = [(DEPOT_LATITUDE, DEPOT_LONGITUDE)]
    for order in routable_orders:
        coordinates.append((order.latitude, order.longitude))

    # 2. Distance matrix
    distance_matrix = create_distance_matrix(coordinates)

    # 3. Demands & vehicle capacities
    demands = [0]
    for order in routable_orders:
        demands.append(int(round(order.weight * 1000)))

    vehicle_capacity_g = int(round(payload.vehicle_capacity * 1000))
    vehicle_capacities = [vehicle_capacity_g] * payload.num_vehicles

    # 4. Solve CVRP
    result = solve_cvrp(
        distance_matrix=distance_matrix,
        demands=demands,
        num_vehicles=payload.num_vehicles,
        vehicle_capacities=vehicle_capacities,
        population_size=payload.population_size,
        generations=payload.generations,
        mutation_rate=payload.mutation_rate,
        seed=payload.seed,
    )

    logger.info("CVRP result – status=%s  total_distance=%s m  dropped=%s node(s).",
                result["status"], result["total_distance_m"], len(result["dropped"]))

    if result["status"] == "NO_SOLUTION":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="GA solver could not find any feasible solution for the given fleet parameters.",
        )

    dropped_node_set = set(result["dropped"])
    routed_order_ids: list[int] = []
    vehicle_routes = []

    for route in result["routes"]:
        route_order_details = []
        for node_index in route["route_nodes"]:
            if node_index == 0:
                route_order_details.append({
                    "node": "DEPOT",
                    "lat": DEPOT_LATITUDE,
                    "lon": DEPOT_LONGITUDE,
                })
            else:
                order = routable_orders[node_index - 1]
                route_order_details.append({
                    "node": node_index,
                    "order_id": order.id,
                    "customer_name": order.customer_name,
                    "raw_address": order.raw_address,
                    "weight_kg": order.weight,
                    "lat": order.latitude,
                    "lon": order.longitude,
                })
                routed_order_ids.append(order.id)

        if len(route_order_details) > 2:
            stop_coords = [
                (s["lat"], s["lon"])
                for s in route_order_details
                if s.get("lat") is not None and s.get("lon") is not None
            ]
            road_data = get_route_driving_geometry(stop_coords)
            actual_distance = int(round(road_data.get("distance_m") or route["route_distance_m"]))
            duration_mins = round((road_data.get("duration_s") or 0) / 60, 1)
            geometry = road_data.get("geometry", [])
            legs_geometry = road_data.get("legs_geometry", [])
        else:
            actual_distance = 0
            duration_mins = 0.0
            geometry = []
            legs_geometry = []

        vehicle_routes.append({
            "vehicle": route["vehicle"],
            "stops": route_order_details,
            "route_distance_m": actual_distance,
            "duration_minutes": duration_mins,
            "geometry": geometry,
            "legs_geometry": legs_geometry,
        })

    # 5. Batch update routed orders
    if routed_order_ids:
        db.query(Order).filter(Order.id.in_(routed_order_ids)).update(
            {Order.status: OrderStatus.ROUTED},
            synchronize_session=False,
        )

    # 6. Unassigned orders (revert previously ROUTED orders that could not be assigned)
    unassigned = []
    for node_index in sorted(dropped_node_set):
        order = routable_orders[node_index - 1]
        if order.status == OrderStatus.ROUTED:
            order.status = _unroute_status(order)
        unassigned.append({
            "order_id": order.id,
            "customer_name": order.customer_name,
            "raw_address": order.raw_address,
            "weight_kg": order.weight,
            "reason": "Dropped by solver – insufficient fleet capacity.",
        })

    logger.info("Route generation complete – %s order(s) routed, %s dropped.", len(routed_order_ids), len(unassigned))

    total_road_distance = sum(r["route_distance_m"] for r in vehicle_routes)

    response_payload = {
        "status": result["status"],
        "total_distance_m": total_road_distance,
        "num_vehicles_used": sum(1 for r in vehicle_routes if len(r["stops"]) > 2),
        "routes": vehicle_routes,
        "unassigned_orders": unassigned,
        "history": result.get("history", []),
    }

    # 7. Persist only the latest route plan in SQLite
    db.query(RoutePlan).delete()
    db.add(RoutePlan(id=1, plan_json=json.dumps(response_payload, ensure_ascii=False)))
    db.commit()

    return response_payload


@router.post(
    "/reset",
    status_code=status.HTTP_200_OK,
    summary="Reset active routes and revert ROUTED orders",
    description="Reverts ROUTED orders to RESOLVED_MANUALLY or PENDING and clears the stored route plan.",
)
def reset_routes(db: Session = Depends(get_db)) -> dict:
    routed_orders = db.query(Order).filter(Order.status == OrderStatus.ROUTED).all()
    to_pending = 0
    to_resolved = 0

    for order in routed_orders:
        target_status = _unroute_status(order)
        order.status = target_status
        if target_status == OrderStatus.RESOLVED_MANUALLY:
            to_resolved += 1
        else:
            to_pending += 1

    db.query(RoutePlan).delete()
    db.commit()

    logger.info(
        "Routes reset – reverted %s order(s) (%s PENDING, %s RESOLVED_MANUALLY).",
        len(routed_orders), to_pending, to_resolved,
    )
    return {
        "status": "ok",
        "reset_count": len(routed_orders),
        "reverted_to_pending": to_pending,
        "reverted_to_resolved_manually": to_resolved,
    }


@router.get(
    "/export",
    status_code=status.HTTP_200_OK,
    summary="Export latest route plan as GeoJSON",
    description="Returns the latest stored route plan and stops as a QGIS-compatible GeoJSON FeatureCollection.",
)
def export_routes_geojson(db: Session = Depends(get_db)) -> JSONResponse:
    plan_row = db.query(RoutePlan).order_by(RoutePlan.id.desc()).first()
    if plan_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active route plan found. Generate routes first.",
        )

    plan = json.loads(plan_row.plan_json)
    routes_list = plan.get("routes", [])

    stop_order_ids = [
        stop["order_id"]
        for route in routes_list
        for stop in route.get("stops", [])
        if stop.get("node") != "DEPOT" and stop.get("order_id") is not None
    ]
    status_by_id: dict[int, str] = {}
    if stop_order_ids:
        rows = db.query(Order.id, Order.status).filter(Order.id.in_(stop_order_ids)).all()
        status_by_id = {oid: st.value for oid, st in rows}

    features: list[dict] = [
        {
            "type": "Feature",
            "geometry": {
                "type": "Point",
                "coordinates": [DEPOT_LONGITUDE, DEPOT_LATITUDE],
            },
            "properties": {
                "feature_type": "depot",
                "stop_sequence": 0,
                "name": "Denizli Merkez Dağıtım Deposu",
                "order_id": None,
                "weight_kg": 0.0,
            },
        }
    ]

    for route in routes_list:
        stops = route.get("stops", [])
        if len(stops) <= 2:
            continue

        raw_geom = route.get("geometry") or []
        if len(raw_geom) >= 2:
            line_coords = [[pt[1], pt[0]] for pt in raw_geom]
        else:
            line_coords = [
                [s["lon"], s["lat"]]
                for s in stops
                if s.get("lat") is not None and s.get("lon") is not None
            ]

        delivery_stops = [s for s in stops if s.get("node") != "DEPOT"]

        if len(line_coords) >= 2:
            features.append({
                "type": "Feature",
                "geometry": {
                    "type": "LineString",
                    "coordinates": line_coords,
                },
                "properties": {
                    "feature_type": "route",
                    "vehicle": route.get("vehicle"),
                    "distance_m": route.get("route_distance_m"),
                    "duration_minutes": route.get("duration_minutes"),
                    "stop_count": len(delivery_stops),
                },
            })

        for seq, stop in enumerate(delivery_stops, start=1):
            lat = stop.get("lat")
            lon = stop.get("lon")
            if lat is None or lon is None:
                continue
            oid = stop.get("order_id")
            features.append({
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [lon, lat],
                },
                "properties": {
                    "feature_type": "delivery_stop",
                    "vehicle": route.get("vehicle"),
                    "stop_sequence": seq,
                    "order_id": oid,
                    "customer_name": stop.get("customer_name"),
                    "raw_address": stop.get("raw_address"),
                    "weight_kg": stop.get("weight_kg"),
                    "status": status_by_id.get(oid, OrderStatus.ROUTED.value),
                },
            })

    geojson_payload = {
        "type": "FeatureCollection",
        "name": "smart_fleet_routes",
        "features": features,
    }
    return JSONResponse(
        content=geojson_payload,
        media_type="application/geo+json",
        headers={"Content-Disposition": 'attachment; filename="smart_fleet_route.geojson"'},
    )
