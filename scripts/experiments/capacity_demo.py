"""
scripts/experiments/capacity_demo.py
------------------------------------
1b. Capacity overflow demonstration on the cached 30-stop Denizli instance.

Scales order weights so total demand is ~1.4x the 1000 kg vehicle capacity
(~1400 kg) and runs solve_cvrp across 5 seeds to verify DROP_PENALTY and
unassigned_orders behavior.

Outputs (under scripts/experiments/results/):
- capacity_demo.csv
- capacity_demo.json
"""

import csv
import json
import os
import statistics
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BACKEND = os.path.join(ROOT, "backend")
RESULTS_DIR = os.path.join(os.path.dirname(__file__), "results")
MATRIX_CACHE = os.path.join(RESULTS_DIR, "distance_matrix_30.json")

sys.path.insert(0, BACKEND)
import routing


def main() -> None:
    if not os.path.exists(MATRIX_CACHE):
        raise FileNotFoundError(f"Run benchmark.py first to generate {MATRIX_CACHE}")

    with open(MATRIX_CACHE, "r", encoding="utf-8") as f:
        payload = json.load(f)

    matrix = payload["matrix"]
    base_demands = payload["demands"]
    capacity_g = payload["capacity_g"]  # 1,000,000 g (1000 kg)

    base_total_g = sum(base_demands[1:])
    target_total_g = int(round(capacity_g * 1.4))
    scale_factor = target_total_g / base_total_g
    scaled_demands = [0] + [int(round(d * scale_factor)) for d in base_demands[1:]]
    actual_total_kg = round(sum(scaled_demands[1:]) / 1000.0, 2)

    rows = []
    for seed in range(1, 6):
        res = routing.solve_cvrp(
            distance_matrix=matrix,
            demands=scaled_demands,
            num_vehicles=1,
            vehicle_capacities=[capacity_g],
            population_size=80,
            generations=250,
            mutation_rate=0.25,
            seed=seed,
        )
        route_nodes = res["routes"][0]["route_nodes"]
        assigned_nodes = [n for n in route_nodes if n != 0]
        dropped_nodes = res["dropped"]
        carried_kg = round(sum(scaled_demands[n] for n in assigned_nodes) / 1000.0, 2)

        assert len(assigned_nodes) + len(dropped_nodes) == len(scaled_demands) - 1
        assert carried_kg <= 1000.0

        rows.append({
            "seed": seed,
            "assigned_count": len(assigned_nodes),
            "unassigned_count": len(dropped_nodes),
            "carried_kg": carried_kg,
            "total_demand_kg": actual_total_kg,
            "total_distance_m": res["total_distance_m"],
        })

    csv_path = os.path.join(RESULTS_DIR, "capacity_demo.csv")
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["seed", "assigned_count", "unassigned_count", "carried_kg", "total_demand_kg", "total_distance_m"],
        )
        writer.writeheader()
        writer.writerows(rows)

    summary = {
        "capacity_kg": capacity_g / 1000.0,
        "total_demand_kg": actual_total_kg,
        "overflow_ratio": round(actual_total_kg / (capacity_g / 1000.0), 3),
        "runs": rows,
        "mean_assigned": round(statistics.mean(r["assigned_count"] for r in rows), 2),
        "mean_unassigned": round(statistics.mean(r["unassigned_count"] for r in rows), 2),
        "mean_carried_kg": round(statistics.mean(r["carried_kg"] for r in rows), 2),
        "mean_distance_m": round(statistics.mean(r["total_distance_m"] for r in rows), 1),
    }
    with open(os.path.join(RESULTS_DIR, "capacity_demo.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)

    print("CAPACITY_OK", summary["mean_assigned"], summary["mean_unassigned"], summary["mean_carried_kg"], summary["mean_distance_m"])


if __name__ == "__main__":
    main()
