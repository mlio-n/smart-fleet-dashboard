# Smart Fleet & Anomaly Support Dashboard

A driver-centric delivery operations and single-vehicle CVRP route optimization dashboard built for evolutionary computation and GIS coursework. While the backend solver accepts general fleet parameters, the application workflow operates around a single delivery vehicle (1 vehicle, 1000 kg capacity) departing from and returning to a central Denizli depot: orders are ingested asynchronously, geocoded via OpenStreetMap Nominatim with Turkish street-level fallback, screened for geographic anomalies so support agents can resolve ambiguous addresses, sequenced by an Evolutionary Genetic Algorithm (GA) over OSRM road distances, and completed stop by stop through a driver navigation HUD.

---

## Tech Stack

### Backend & Optimization Engine
- Python 3.11+
- FastAPI (High-performance ASGI framework with lifespan lifecycle)
- SQLAlchemy 2.0 (Modern mapped DeclarativeBase ORM)
- SQLite (Local ACID-compliant relational persistence)
- Evolutionary Genetic Algorithm (Custom Python Load-Dependent FCR-CVRP solver with OX1 crossover, 2-Opt/relocate/swap mutation, elitism, and penalty-based node dropping)
- OSRM (Open Source Routing Machine for real street distance matrices and turn-by-turn GeoJSON geometry)
- OpenStreetMap Nominatim API (Asynchronous forward geocoding with rate limiting)
- Shapely 2.0+ (Point-in-polygon spatial validation with metric boundary buffering)
- Uvicorn (ASGI production server)

### Frontend & User Interface
- React 19
- Vite 8
- Tailwind CSS 3 (Utility-first styling with custom frosted glass extensions)
- Leaflet & React-Leaflet (Interactive GIS mapping engine with custom marker rendering and polyline routing)
- Axios (HTTP client with centralized baseURL configuration)

---

## Architecture & Key Features

### 1. Real Road Network Routing (OSRM Integration)
- Real Street Distance Matrix: Unlike basic Euclidean or aerial Haversine distance calculations, the routing pipeline leverages the OSRM Table API to retrieve driving distance matrices across genuine road segments.
- Offline & Unreachable Pair Fallback: If external network connectivity fails—or when OSRM returns `null` for unreachable origin/destination pairs—distances automatically fall back to Haversine calculations augmented by a 1.3x urban circuity factor.
- Turn-by-Turn Driving Geometry: The OSRM Route API extracts high-precision street coordinates (GeoJSON), leg-by-leg geometries, and estimated travel durations (minutes) for every dispatched route.

### 2. Evolutionary Genetic Algorithm (GA) CVRP Solver
- Single-Vehicle Driver Scenario: Solves the Capacitated Vehicle Routing Problem (CVRP) starting and ending at the primary distribution depot (Denizli central depot: 37.7765 N, 29.0864 E). The UI fixes the workflow to 1 delivery vehicle (`1000 kg` capacity) tailored for single-driver dispatch and step-by-step navigation.
- Initial Population & Giant-Tour Decoding: Combines a Nearest-Neighbor greedy seed with randomized customer permutations. During evolution, chromosomes are scored via scalar arithmetic combining road distance and Load-Dependent CVRP (Ton-Km / instantaneous payload × distance cost with `LOAD_PENALTY_FACTOR = 0.35`) so heavy shipments near the depot are unloaded earlier in the tour while materialising final route structures only once for the winning tour.
- Evolutionary Operators: Employs Tournament Selection (k=3), Order Crossover (OX1) to preserve stop ordering without duplicates, hybrid 2-Opt segment inversion, relocate (insertion), and swap mutation, and Elitism across generations.
- Configurable Hyperparameters & Convergence History: `POST /routes/generate` accepts optional `population_size`, `generations`, `mutation_rate`, and `seed`. Supplying `seed` disables the 3.0-second time limit and executes the full `generations` count for reproducible runs. Every generation logs `{generation, best_fitness, avg_fitness}` in the response `history` field.
- Graceful Degradation: Applies `DROP_PENALTY` in the fitness evaluation so excess orders beyond vehicle capacity are safely reported as unassigned (and previously `ROUTED` dropped orders revert cleanly) rather than failing outright.

### 3. Asynchronous Geocoding with Turkish Street Fallback
- Non-blocking Ingestion: Orders submitted via batch or single endpoints are saved immediately in PENDING status. Geocoding runs in the background using FastAPI BackgroundTasks.
- Rate-Limit & Cache Compliance: Enforces a 1.2-second delay between external OSM requests with an in-memory Nominatim query cache and thread synchronization so `POST /routes/generate` automatically awaits any in-flight `PENDING` geocoding tasks before optimizing.
- Specificity Validation: Results with a Nominatim place_rank below 26 (e.g., city or region-level matches without street specificity) are automatically flagged as ANOMALY.
- Boundary Validation (Point-in-Polygon): Automatic geocoding checks resolved coordinates against simplified OSM `admin_level=6` polygons for Denizli's 19 districts (`backend/data/denizli_districts.geojson`) with a 750 m metric buffer via Shapely; out-of-province matches are flagged as ANOMALY, whereas manual support resolutions (`/orders/{order_id}/resolve`) remain unrestricted.
- Intelligent Candidate Fallback: When an exact address (with apartment/floor numbers, university/campus phrasing, or multi-part POIs) yields no match, `build_geocoding_candidates` strips noise tokens (`No/Kat/Daire/Blok`), extracts Turkish streets (`Caddesi`, `Bulvarı`, `Sokak`), expands bidirectional campus aliases (`Pamukkale Üniversitesi` ↔ `PAÜ`), and falls back cleanly across multi-segment POIs in Denizli.
- Interactive Anomaly Address Geocoding: In `ResolveModal`, support agents enter a single open address ("Doğru Açık Adres") instead of raw lat/lon coordinates; submitting queries `GET /orders/geocode` (sharing the same Nominatim + Turkish fallback pipeline as ingestion) and automatically maps resolved coordinates to `PATCH /orders/{order_id}/resolve`.

### 4. Interactive Command Center & Driver Navigation Mode
- Full-Viewport Underlay Map: The Leaflet map spans the entire browser viewport behind floating glassmorphic interface panels.
- Resizable Glassmorphic Sidebar: Operators can drag the sidebar border to expand or contract the order list between 250px and 850px, with typography and UI elements scaling proportionally.
- Driver Navigation HUD & Floating Windows: When routes are generated (or opened via **"Yolculuk Kartını Aç"**), the left main sidebar and `StatsBar` remain visible and interactive while a draggable, resizable floating HUD (`FloatingWindow`) opens first in the expanded **"Optimum Dağıtım Rotası"** route overview mode (total/remaining distance, duration, remaining stop count and load vs 1000 kg capacity, GA convergence summary, and **"Teslimat Sırası"** list keeping completed stops tagged **"Teslim Edildi"**) with **"Yolculuğa Başla"** (or **"Yolculuğa Devam Et"** on partial drives). `NewOrderModal` and `ResolveModal` also share `FloatingWindow` for drag-to-move, edge/corner resizing, and expand/restore toggling. Clicking **"Yolculuğa Başla"** slides out the left sidebar and enters active step-by-step navigation for the remaining undelivered stops, displaying the current stop index, target customer details, Haversine distance, estimated arrival time, and **"Teslim Edildi"** to mark the order `DELIVERED` and advance. Clicking **"Sürüşten Çık"** brings the left sidebar back and returns to the **Optimum Dağıtım Rotası** overview (and **"Normal Görünüme Dön"** returns cleanly to the main view).
- Route Visualizer: Highlights the active travel leg in blue while fading completed legs and displaying a dedicated depot marker and an active vehicle marker during navigation.
- Unified Modal & Card UI Language (Arayüz İyileştirmesi): Synchronized `OrderCard`, `ResolveModal`, `NewOrderModal`, `RoutePanel`, and `NavigationHUD` with `rounded-3xl` surfaces, layered `shadow-xl shadow-green-900/10` depth shadows, light `bg-gray-50` `rounded-xl` inputs featuring `focus:ring-2 focus:ring-green-500` focus highlights, and unified `bg-green-700` `rounded-2xl` primary action buttons.
- Conditional Route Panel State Flow & GeoJSON Export: `RoutePanel` triggers single-vehicle optimization (`1` vehicle, `1000 kg`) and, once routes are generated, displays total distance/duration summary metrics, **"Yolculuk Kartını Aç"**, **"Rotaları Yeniden Hesapla"**, and **"GeoJSON İndir"** (`GET /routes/export`) to download the route and stops as a QGIS-ready GeoJSON `FeatureCollection`. The sidebar **"Temizle"** button invokes `DELETE /orders` to clear all orders and any stored route plan (while `POST /routes/reset` remains available via API to clear routes and revert `ROUTED` orders without deleting orders).
- Render & Asset Optimization: Shared geospatial/palette constants across `App.jsx` and `MapView.jsx`, `React.memo` wrapping across `MapView`, `StatsBar`, `RoutePanel`, `OrderCard`, and `NavigationHUD` to reduce unnecessary re-renders during sidebar resizing, and memoized route callbacks.

---

## Project Structure

```
smart-fleet-dashboard/
|-- main.py                  # Root application entrypoint (forwards to backend)
|-- requirements.txt         # Python runtime dependencies
|-- start_all.bat            # Zero-window background launcher (FastAPI + Vite + browser)
|-- stop_all.bat             # One-click stopper for background backend/frontend servers
|-- scripts/
|   |-- dev_servers.ps1      # Hidden background process & port lifecycle helper
|   `-- seed_demo.py         # Demo dataset loader (38 Denizli orders incl. 4 anomalies)
|-- backend/
|   |-- main.py              # FastAPI application bootstrap, CORS, router registrations
|   |-- database.py          # SQLAlchemy 2.0 engine, session factory, WAL mode
|   |-- models.py            # SQLAlchemy ORM models (Order, OrderStatus enum, RoutePlan)
|   |-- schemas.py           # Pydantic v2 validation and response schemas
|   |-- routing.py           # Evolutionary Genetic Algorithm (GA) CVRP solver
|   |-- utils.py             # OSRM road matrix, Haversine fallback, turn-by-turn geometry
|   |-- data/
|   |   `-- denizli_districts.geojson # Simplified OSM admin_level=6 district boundaries (19 districts)
|   |-- routers/
|   |   |-- system.py        # Health check and aggregate order statistics endpoints
|   |   |-- orders.py        # Ingestion, CRUD, re-geocoding, and anomaly resolution
|   |   `-- routes.py        # CVRP route generation, route reset, and GeoJSON export endpoints
|   `-- services/
|       `-- geocoding.py     # Asynchronous Nominatim worker and address fallback parser
`-- frontend/
    |-- index.html           # HTML shell
    |-- package.json         # Frontend package configuration and scripts
    |-- tailwind.config.js   # Tailwind CSS design system configuration
    |-- vite.config.js       # Vite development and bundle configuration
    `-- src/
        |-- App.jsx          # Main application layout and state coordinator
        |-- api.js           # Centralized Axios API communication client
        |-- constants.js     # Shared frontend constants and color tokens
        |-- index.css        # Global CSS, scrollbar styling, glassmorphism utilities
        |-- main.jsx         # React application bootstrap
        |-- utils/
        |   `-- geo.js       # Haversine distance and geospatial utility helpers
        `-- components/
            |-- FloatingWindow.jsx # Draggable, edge/corner resizable floating card wrapper
            |-- MapView.jsx       # Leaflet map, depot pin, route polylines, navigation zoom
            |-- NavigationHUD.jsx # Driver navigation HUD overlay, route preview, and stop delivery cards
            |-- NewOrderModal.jsx # Order creation modal with input validation
            |-- OrderCard.jsx     # Individual order card with status badges and quick actions
            |-- ResolveModal.jsx  # Support agent open-address anomaly geocoding & resolution modal
            |-- RoutePanel.jsx    # Route solver trigger (fixed 1 vehicle / 1000 kg), summary, preview & GeoJSON export
            `-- StatsBar.jsx      # Floating header metrics bar with click-to-filter cards
```

---

## API Reference

| HTTP Method | Path | Summary | Description |
|---|---|---|---|
| GET | /health | Health Check | System liveness probe returning operational status. |
| GET | /orders/stats | Order Statistics | Returns order counts aggregated by lifecycle status. |
| GET | /orders | List Orders | Retrieves all orders with optional ?status= filter. |
| POST | /orders | Create Order | Ingests a single order and dispatches background geocoding. |
| POST | /orders/batch | Batch Ingestion | Ingests multiple orders and dispatches background geocoding. |
| GET | /orders/{order_id} | Get Order | Retrieves full details of a specific order by primary key. |
| PATCH | /orders/{order_id} | Update Order | Updates customer details or address. Address changes trigger re-geocoding; invalid status transitions return `400`. |
| DELETE | /orders/{order_id} | Delete Order | Permanently removes an order from the database. |
| DELETE | /orders | Clear All Orders | Truncates all orders and stored route plans from the database. |
| GET | /orders/anomalies/ | List Anomalies | Lists orders currently in ANOMALY status requiring review. |
| GET | /orders/geocode | Geocode Open Address | Resolves an open address string using Nominatim and Turkish campus/street fallbacks. |
| PATCH | /orders/{order_id}/resolve | Resolve Anomaly | Allows support agents to manually correct coordinates for an anomalous order. |
| POST | /orders/{order_id}/regeocode | Re-geocode Order | Clears stale coordinates, resets order to PENDING, and re-runs Nominatim geocoding. |
| POST | /routes/generate | Generate Routes | Executes GA-CVRP optimization, persists the plan in `route_plans`, and returns routes, OSRM geometry, and `history`. |
| POST | /routes/reset | Reset Routes | Clears the stored route plan and reverts `ROUTED` orders to `RESOLVED_MANUALLY` or `PENDING`. |
| GET | /routes/export | Export Route GeoJSON | Exports the latest stored route plan and stops as a QGIS-compatible GeoJSON `FeatureCollection`. |

### Route Generation Parameters (`POST /routes/generate`)

| Field | Type | Default | Description |
|---|---|---|---|
| `num_vehicles` | `int` (required, `>= 1`) | — | Number of vehicles (fixed to `1` in the driver-centric UI). |
| `vehicle_capacity` | `float` (required, `> 0`) | — | Uniform capacity per vehicle in kg (fixed to `1000` in the UI). |
| `population_size` | `int \| null` (`10..2000`) | `80` | GA population size. |
| `generations` | `int \| null` (`1..5000`) | `250` | Maximum GA generations. |
| `mutation_rate` | `float \| null` (`0.0..1.0`) | `0.25` | Per-offspring mutation probability. |
| `seed` | `int \| null` | `null` | Optional random seed. When provided, disables the `3.0s` time limit and runs exact `generations` for reproducible results. |

The response includes `history`: a list of per-generation convergence metrics (`{ "generation", "best_fitness", "avg_fitness" }`) alongside `routes` and `unassigned_orders`.

---

## Order Lifecycle State Machine

```
              [ Order Submission ]
                       |
                       v
                   [ PENDING ]
                       |
          +------------+------------+
          |                         |
(Geocoding Success)        (Geocoding Failure)
(place_rank >= 26)         (place_rank < 26 / Empty)
          |                         |
          v                         v
      [ PENDING ]              [ ANOMALY ]
   (Coordinates set)                |
          |               (Manual Coordinate Fix)
          |                         |
          |                         v
          |               [ RESOLVED_MANUALLY ]
          |                         |
          +------------+------------+
                       |
             (Run CVRP Optimizer)
                       |
                       v
                   [ ROUTED ]
                       |
            (Driver Mark Delivered)
                       |
                       v
                  [ DELIVERED ]
```

> **Note on `PENDING`:** `PENDING` intentionally represents two sub-stages distinguished by coordinate presence: orders with `latitude = null` are awaiting background geocoding, whereas orders with valid coordinates (`latitude != null`) are geocoded and ready for `/routes/generate` (and non-manually-resolved `ROUTED` orders return to this state when routes are reset).

---

## Installation and Execution

### Prerequisites
- Python 3.11 or higher
- Node.js 20.19+ (or 22.12+) with npm

### Quick Start (Windows)
Double-click `start_all.bat` in the root directory. It stops any stale listeners on ports `8000`/`5173`, starts FastAPI (using `.venv\Scripts\python.exe` when present) and Vite silently in the background with zero console windows (writing logs under `logs/`), and opens `http://localhost:5173` once ready. Double-click `stop_all.bat` to terminate both background servers.

- Web Application: http://localhost:5173
- Interactive API Documentation (Swagger UI): http://127.0.0.1:8000/docs
- Alternative API Documentation (ReDoc): http://127.0.0.1:8000/redoc

### Manual Setup

#### 1. Backend Setup
```bash
# Create and activate Python virtual environment
python -m venv .venv
source .venv/Scripts/activate  # On Windows (bash) or .\.venv\Scripts\activate in PowerShell
# source .venv/bin/activate    # On Linux / macOS

# Install Python dependencies
pip install -r requirements.txt

# Start FastAPI development server
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

#### 2. Frontend Setup
```bash
# Navigate to frontend directory
cd frontend

# Install npm dependencies
npm install

# Start Vite development server
npm run dev
```

#### 3. Demo Data Seeding
With the backend running, load 38 Denizli delivery orders (34 street-level addresses and 4 intentional anomaly addresses) via `POST /orders/batch`:
```bash
python scripts/seed_demo.py
# Optional: clear existing orders first or point to a custom backend URL
python scripts/seed_demo.py --clear --url http://127.0.0.1:8000
```

---

## Data Attribution & License

- Map tiles, Nominatim geocoding, OSRM road network data, and Denizli administrative district boundary polygons (`backend/data/denizli_districts.geojson`, `admin_level=6`) are derived from OpenStreetMap data © OpenStreetMap contributors (ODbL).
- This project was developed for evolutionary computation and GIS coursework. All rights reserved.
