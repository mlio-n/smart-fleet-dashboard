"""
scripts/experiments/benchmark.py
--------------------------------
1a. Baseline comparison and hyperparameter sweep on the 30-stop Denizli CVRP instance.

Caches the pairwise distance matrix once in results/distance_matrix_30.json
(OSRM Table API first, falling back to Haversine * 1.3 if offline) so every
method uses the exact same matrix with zero network variance on re-runs.

Outputs (under scripts/experiments/results/):
- distance_matrix_30.json
- benchmark.csv
- hyperparam_grid.csv
- benchmark_summary.json
- benchmark_boxplot.png
- convergence_mean_std.png
"""

import csv
import json
import os
import random
import statistics
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import requests

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BACKEND = os.path.join(ROOT, "backend")
RESULTS_DIR = os.path.join(os.path.dirname(__file__), "results")
MATRIX_CACHE = os.path.join(RESULTS_DIR, "distance_matrix_30.json")

sys.path.insert(0, BACKEND)
import routing
import utils


def build_instance() -> tuple[list[tuple[float, float]], list[int]]:
    """Reproduce the exact 30-stop Denizli instance used in the presentation."""
    rng = random.Random(2026)
    coords: list[tuple[float, float]] = [(37.7765, 29.0864)]
    for _ in range(30):
        lat = 37.7765 + rng.uniform(-0.045, 0.045)
        lon = 29.0864 + rng.uniform(-0.055, 0.055)
        coords.append((lat, lon))
    demands = [0] + [rng.randint(3000, 12000) for _ in range(30)]
    return coords, demands


def load_or_fetch_matrix() -> dict:
    """Load cached distance matrix JSON, or fetch via OSRM (Haversine*1.3 fallback) once."""
    os.makedirs(RESULTS_DIR, exist_ok=True)
    if os.path.exists(MATRIX_CACHE):
        with open(MATRIX_CACHE, "r", encoding="utf-8") as f:
            return json.load(f)

    coords, demands = build_instance()
    n = len(coords)
    matrix = None
    source = "Haversine*1.3"
    osrm_null_pairs = 0

    try:
        coord_str = ";".join(f"{lon},{lat}" for lat, lon in coords)
        url = f"{utils.OSRM_TABLE_URL}/{coord_str}?annotations=distance"
        resp = requests.get(url, headers=utils.OSRM_HEADERS, timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            if data.get("code") == "Ok" and "distances" in data:
                raw = data["distances"]
                mat: list[list[int]] = []
                for i, row in enumerate(raw):
                    out_row: list[int] = []
                    for j, cell in enumerate(row):
                        if cell is None:
                            osrm_null_pairs += 1
                            out_row.append(0 if i == j else utils._haversine_road_m(coords[i], coords[j]))
                        else:
                            out_row.append(int(round(cell)))
                    mat.append(out_row)
                matrix = mat
                source = "OSRM" if osrm_null_pairs == 0 else f"OSRM (+{osrm_null_pairs} Haversine fallback)"
    except Exception:
        matrix = None

    if matrix is None:
        matrix = [[0] * n for _ in range(n)]
        for i in range(n):
            for j in range(i + 1, n):
                d = utils._haversine_road_m(coords[i], coords[j])
                matrix[i][j] = d
                matrix[j][i] = d
        source = "Haversine*1.3"

    payload = {
        "depot": [37.7765, 29.0864],
        "num_stops": 30,
        "capacity_g": 1_000_000,
        "matrix_source": source,
        "osrm_null_pairs": osrm_null_pairs,
        "coords": coords,
        "demands": demands,
        "matrix": matrix,
    }
    with open(MATRIX_CACHE, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    return payload


def tour_distance_m(tour: list[int], matrix: list[list[int]]) -> int:
    """Exact closed tour distance starting and ending at depot (0)."""
    if not tour:
        return 0
    dist = matrix[0][tour[0]]
    for idx in range(len(tour) - 1):
        dist += matrix[tour[idx]][tour[idx + 1]]
    dist += matrix[tour[-1]][0]
    return dist


def two_opt_local_search(initial_tour: list[int], matrix: list[list[int]]) -> list[int]:
    """Deterministic best-improvement 2-Opt local search (asymmetric-safe)."""
    best_tour = initial_tour[:]
    best_cost = tour_distance_m(best_tour, matrix)
    n = len(best_tour)

    improved = True
    while improved:
        improved = False
        best_candidate = None
        best_candidate_cost = best_cost
        for i in range(n - 1):
            for j in range(i + 1, n):
                candidate = best_tour[:i] + list(reversed(best_tour[i : j + 1])) + best_tour[j + 1 :]
                cost = tour_distance_m(candidate, matrix)
                if cost < best_candidate_cost:
                    best_candidate_cost = cost
                    best_candidate = candidate
        if best_candidate is not None:
            best_tour = best_candidate
            best_cost = best_candidate_cost
            improved = True

    return best_tour


def summarize(values: list[int | float], nn_dist: float) -> dict:
    mean_v = statistics.mean(values)
    std_v = statistics.stdev(values) if len(values) > 1 else 0.0
    best_v = min(values)
    worst_v = max(values)
    diff_pct = ((mean_v - nn_dist) / nn_dist) * 100.0
    return {
        "runs": len(values),
        "mean_m": round(mean_v, 1),
        "std_m": round(std_v, 1),
        "best_m": int(best_v),
        "worst_m": int(worst_v),
        "diff_vs_nn_pct": round(diff_pct, 2),
    }


def plot_boxplot(method_dists_km: dict[str, list[float]], out_png: str) -> None:
    fig, ax = plt.subplots(figsize=(7.2, 4.6), dpi=240)
    fig.patch.set_facecolor("#FFFFFF")
    ax.set_facecolor("#FAFAFA")

    labels = list(method_dists_km.keys())
    data = [method_dists_km[k] for k in labels]

    bp = ax.boxplot(
        data,
        tick_labels=labels,
        patch_artist=True,
        widths=0.52,
        medianprops=dict(color="#18181b", linewidth=2.0),
        whiskerprops=dict(color="#52525b", linewidth=1.3),
        capprops=dict(color="#52525b", linewidth=1.3),
        flierprops=dict(marker="o", markersize=4, markerfacecolor="#71717a", markeredgecolor="#52525b"),
    )

    colors = ["#e4e4e7", "#d4d4d8", "#a1a1aa", "#16a34a"]
    edge_colors = ["#52525b", "#3f3f46", "#27272a", "#14532d"]
    for patch, fc, ec in zip(bp["boxes"], colors, edge_colors):
        patch.set_facecolor(fc)
        patch.set_edgecolor(ec)
        patch.set_linewidth(1.5)
        patch.set_alpha(0.9)

    # Highlight deterministic point values clearly
    for idx, vals in enumerate(data, start=1):
        if len(vals) == 1:
            ax.scatter([idx], vals, color="#18181b", s=55, zorder=5)
            ax.annotate(
                f"{vals[0]:.2f} km",
                xy=(idx, vals[0]),
                xytext=(idx, vals[0] + max(1.5, (max(max(d) for d in data) - min(min(d) for d in data)) * 0.04)),
                ha="center",
                fontsize=9.5,
                fontweight="bold",
                color="#18181b",
            )

    ax.set_title("30 Duraklı Denizli Örneğinde Yöntem Karşılaştırması", fontsize=13, fontweight="bold", color="#18181b", pad=12)
    ax.set_ylabel("Toplam Rota Mesafesi (km)", fontsize=11.5, fontweight="bold", color="#27272a")
    ax.tick_params(axis="x", labelsize=10.5, colors="#18181b")
    ax.tick_params(axis="y", labelsize=10, colors="#52525b")
    ax.grid(True, axis="y", linestyle=":", alpha=0.6, color="#d4d4d8")

    plt.tight_layout()
    fig.savefig(out_png, dpi=240)
    plt.close(fig)


def plot_convergence_mean_std(
    histories: list[list[dict]],
    nn_km: float,
    nn2opt_km: float,
    out_png: str,
) -> None:
    gens = np.array([h["generation"] for h in histories[0]])
    best_mat = np.array([[h["best_fitness"] / 1000.0 for h in hist] for hist in histories])
    mean_curve = best_mat.mean(axis=0)
    std_curve = best_mat.std(axis=0, ddof=1)

    fig, ax = plt.subplots(figsize=(7.6, 4.6), dpi=240)
    fig.patch.set_facecolor("#FFFFFF")
    ax.set_facecolor("#FAFAFA")

    ax.fill_between(
        gens,
        mean_curve - std_curve,
        mean_curve + std_curve,
        color="#bbf7d0",
        alpha=0.55,
        label="GA ±1 Standart Sapma (30 seed)",
    )
    ax.plot(
        gens,
        mean_curve,
        color="#15803d",
        linewidth=2.6,
        label=f"GA Ortalama En İyi ({mean_curve[-1]:.2f} ± {std_curve[-1]:.2f} km)",
    )
    ax.axhline(nn_km, color="#52525b", linestyle="--", linewidth=1.6, label=f"Nearest Neighbor ({nn_km:.2f} km)")
    ax.axhline(nn2opt_km, color="#18181b", linestyle=":", linewidth=1.8, label=f"NN + 2-Opt ({nn2opt_km:.2f} km)")

    ax.set_title("GA Yakınsama Eğrisi — 30 Bağımsız Seed Ortalaması", fontsize=13, fontweight="bold", color="#18181b", pad=12)
    ax.set_xlabel("Nesil (Generation)", fontsize=11.5, fontweight="bold", color="#27272a")
    ax.set_ylabel("En İyi Rota Mesafesi (km)", fontsize=11.5, fontweight="bold", color="#27272a")
    ax.tick_params(labelsize=10, colors="#52525b")
    ax.grid(True, linestyle=":", alpha=0.55, color="#d4d4d8")
    ax.legend(loc="upper right", fontsize=9.5, framealpha=0.95, edgecolor="#d4d4d8")

    plt.tight_layout()
    fig.savefig(out_png, dpi=240)
    plt.close(fig)


def main() -> None:
    payload = load_or_fetch_matrix()
    matrix = payload["matrix"]
    demands = payload["demands"]
    n_nodes = len(matrix)
    customers = list(range(1, n_nodes))
    cap = [payload["capacity_g"]]

    # 1. Nearest Neighbor (deterministic)
    nn_tour = routing._create_nearest_neighbor_chromosome(n_nodes, matrix)
    nn_dist = tour_distance_m(nn_tour, matrix)

    # 2. NN + 2-Opt (deterministic local search)
    nn2opt_tour = two_opt_local_search(nn_tour, matrix)
    nn2opt_dist = tour_distance_m(nn2opt_tour, matrix)

    # 3. Random permutations (seeds 1..30)
    rand_dists: list[int] = []
    for seed in range(1, 31):
        r = random.Random(seed)
        t = customers[:]
        r.shuffle(t)
        rand_dists.append(tour_distance_m(t, matrix))

    # 4. GA (pop=80, gen=250, mut=0.25, seeds 1..30 -> time_limit disabled)
    ga_dists: list[int] = []
    ga_histories: list[list[dict]] = []
    for seed in range(1, 31):
        res = routing.solve_cvrp(
            distance_matrix=matrix,
            demands=demands,
            num_vehicles=1,
            vehicle_capacities=cap,
            population_size=80,
            generations=250,
            mutation_rate=0.25,
            seed=seed,
        )
        assert res["status"] == "SUCCESS" and not res["dropped"]
        ga_dists.append(res["total_distance_m"])
        ga_histories.append(res["history"])

    baseline_rows = [
        {"method": "Rastgele Permütasyon", **summarize(rand_dists, nn_dist)},
        {"method": "Nearest Neighbor (NN)", **summarize([nn_dist], nn_dist)},
        {"method": "NN + 2-Opt", **summarize([nn2opt_dist], nn_dist)},
        {"method": "GA (pop=80, gen=250, mut=0.25)", **summarize(ga_dists, nn_dist)},
    ]

    csv_path = os.path.join(RESULTS_DIR, "benchmark.csv")
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["method", "runs", "mean_m", "std_m", "best_m", "worst_m", "diff_vs_nn_pct"])
        writer.writeheader()
        writer.writerows(baseline_rows)

    # 5. Hyperparameter grid: pop {40, 80, 160} x mut {0.05, 0.25, 0.5}, 10 seeds each
    grid_rows = []
    for pop in (40, 80, 160):
        for mut in (0.05, 0.25, 0.5):
            cell_dists = []
            for seed in range(1, 11):
                res = routing.solve_cvrp(
                    distance_matrix=matrix,
                    demands=demands,
                    num_vehicles=1,
                    vehicle_capacities=cap,
                    population_size=pop,
                    generations=250,
                    mutation_rate=mut,
                    seed=seed,
                )
                cell_dists.append(res["total_distance_m"])
            grid_rows.append({
                "population_size": pop,
                "mutation_rate": mut,
                "runs": 10,
                "mean_m": round(statistics.mean(cell_dists), 1),
                "std_m": round(statistics.stdev(cell_dists), 1),
                "best_m": min(cell_dists),
                "worst_m": max(cell_dists),
            })

    grid_csv = os.path.join(RESULTS_DIR, "hyperparam_grid.csv")
    with open(grid_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["population_size", "mutation_rate", "runs", "mean_m", "std_m", "best_m", "worst_m"])
        writer.writeheader()
        writer.writerows(grid_rows)

    # 6. Charts
    plot_boxplot(
        {
            "Rastgele\n(30 seed)": [d / 1000.0 for d in rand_dists],
            "Nearest\nNeighbor": [nn_dist / 1000.0],
            "NN +\n2-Opt": [nn2opt_dist / 1000.0],
            "GA\n(30 seed)": [d / 1000.0 for d in ga_dists],
        },
        os.path.join(RESULTS_DIR, "benchmark_boxplot.png"),
    )
    plot_convergence_mean_std(
        ga_histories,
        nn_dist / 1000.0,
        nn2opt_dist / 1000.0,
        os.path.join(RESULTS_DIR, "convergence_mean_std.png"),
    )

    summary = {
        "matrix_source": payload["matrix_source"],
        "osrm_null_pairs": payload["osrm_null_pairs"],
        "num_stops": payload["num_stops"],
        "baseline": baseline_rows,
        "hyperparam_grid": grid_rows,
    }
    with open(os.path.join(RESULTS_DIR, "benchmark_summary.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)

    print(f"BENCHMARK_OK source={payload['matrix_source']}")
    for row in baseline_rows:
        print(row)


if __name__ == "__main__":
    main()
