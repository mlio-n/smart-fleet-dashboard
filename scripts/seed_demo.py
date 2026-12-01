"""
scripts/seed_demo.py
--------------------
Seeds the Smart Fleet backend with 38 realistic Denizli delivery orders
(34 street-level addresses + 4 intentionally ambiguous anomaly addresses)
via POST /orders/batch.

Usage:
    python scripts/seed_demo.py
    python scripts/seed_demo.py --url http://127.0.0.1:8000 --clear
"""

import argparse
import sys
import requests

DEMO_ORDERS = [
    # 34 realistic street-level addresses across Pamukkale and Merkezefendi, Denizli
    {"customer_name": "Burak Şen", "raw_address": "Çamlık Bulvarı, Pamukkale, Denizli", "weight": 4.5},
    {"customer_name": "Selin Aksoy", "raw_address": "Fatih Sultan Mehmet Caddesi, Merkezefendi, Denizli", "weight": 5.2},
    {"customer_name": "Hakan Öztürk", "raw_address": "Hüseyin Yılmaz Caddesi, Pamukkale, Denizli", "weight": 8.0},
    {"customer_name": "Zeynep Korkmaz", "raw_address": "Gazi Mustafa Kemal Bulvarı, Denizli", "weight": 3.0},
    {"customer_name": "Murat Çelik", "raw_address": "Lise Caddesi, Pamukkale, Denizli", "weight": 12.0},
    {"customer_name": "Ece Yıldırım", "raw_address": "Hasan Gönüllü Bulvarı, Merkezefendi, Denizli", "weight": 6.5},
    {"customer_name": "Onur Demirtaş", "raw_address": "İstiklal Caddesi, Pamukkale, Denizli", "weight": 7.0},
    {"customer_name": "Gizem Koç", "raw_address": "Kıbrıs Şehitleri Caddesi, Denizli", "weight": 9.3},
    {"customer_name": "Tolga Arslan", "raw_address": "İnönü Caddesi, Pamukkale, Denizli", "weight": 4.0},
    {"customer_name": "Aslıhan Kara", "raw_address": "Atatürk Caddesi, Pamukkale, Denizli", "weight": 5.8},
    {"customer_name": "Cem Kaya", "raw_address": "Zübeyde Hanım Caddesi, Denizli", "weight": 6.2},
    {"customer_name": "Duygu Demir", "raw_address": "Çamlık Caddesi, Pamukkale, Denizli", "weight": 3.8},
    {"customer_name": "Emre Aydın", "raw_address": "Bursa Caddesi, Merkezefendi, Denizli", "weight": 7.5},
    {"customer_name": "Merve Yılmaz", "raw_address": "29 Ekim Bulvarı, Merkezefendi, Denizli", "weight": 4.8},
    {"customer_name": "Kaan Özdemir", "raw_address": "Adnan Menderes Bulvarı, Merkezefendi, Denizli", "weight": 11.2},
    {"customer_name": "İrem Doğan", "raw_address": "Albayrak Bulvarı, Merkezefendi, Denizli", "weight": 3.4},
    {"customer_name": "Furkan Şahin", "raw_address": "Süleyman Demirel Bulvarı, Merkezefendi, Denizli", "weight": 8.6},
    {"customer_name": "Deniz Acar", "raw_address": "Mimar Sinan Caddesi, Pamukkale, Denizli", "weight": 5.0},
    {"customer_name": "Berkay Polat", "raw_address": "Ulus Caddesi, Pamukkale, Denizli", "weight": 6.0},
    {"customer_name": "Nisa Yüksel", "raw_address": "Yunus Emre Caddesi, Pamukkale, Denizli", "weight": 2.8},
    {"customer_name": "Serkan Tekin", "raw_address": "Ahmet Nuri Erikoğlu Caddesi, Merkezefendi, Denizli", "weight": 10.5},
    {"customer_name": "Melis Kurt", "raw_address": "Cengiz Topel Caddesi, Pamukkale, Denizli", "weight": 4.2},
    {"customer_name": "Umut Güler", "raw_address": "Saltak Caddesi, Merkezefendi, Denizli", "weight": 6.8},
    {"customer_name": "Tuğba Aslan", "raw_address": "Halk Caddesi, Merkezefendi, Denizli", "weight": 5.5},
    {"customer_name": "Oğuzhan Bulut", "raw_address": "15 Mayıs Mahallesi, Gazi Mustafa Kemal Bulvarı, Pamukkale, Denizli", "weight": 9.0},
    {"customer_name": "Büşra Yalçın", "raw_address": "Kınıklı Caddesi, Pamukkale, Denizli", "weight": 3.5},
    {"customer_name": "Yusuf Erdoğan", "raw_address": "Doğan Demircioğlu Caddesi, Merkezefendi, Denizli", "weight": 13.5},
    {"customer_name": "Ceren Özkan", "raw_address": "Şehit Albay Karaoğlanoğlu Caddesi, Pamukkale, Denizli", "weight": 4.1},
    {"customer_name": "Sinan Taş", "raw_address": "Menderes Bulvarı, Pamukkale, Denizli", "weight": 7.2},
    {"customer_name": "Elif Kılıç", "raw_address": "İzmir Bulvarı, Merkezefendi, Denizli", "weight": 8.4},
    {"customer_name": "Volkan Akın", "raw_address": "Ankara Bulvarı, Pamukkale, Denizli", "weight": 10.0},
    {"customer_name": "Gamze Yavuz", "raw_address": "Fevzi Çakmak Bulvarı, Pamukkale, Denizli", "weight": 5.6},
    {"customer_name": "Caner Başar", "raw_address": "Vatan Caddesi, Merkezefendi, Denizli", "weight": 6.4},
    {"customer_name": "Sinem Özcan", "raw_address": "Çınar Caddesi, Pamukkale, Denizli", "weight": 2.5},

    # 4 intentionally vague/broken addresses to trigger ANOMALY workflow
    {"customer_name": "Ahmet Karabulut", "raw_address": "Denizli Türkiye", "weight": 3.0},
    {"customer_name": "Kemal Vural", "raw_address": "Ege Bölgesi Dağıtım", "weight": 4.0},
    {"customer_name": "Derya Güneş", "raw_address": "Merkezefendi Denizli", "weight": 7.5},
    {"customer_name": "Fatma Erdem", "raw_address": "Denizli Otogar Arkası", "weight": 5.0},
]


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Seed Smart Fleet backend with 38 Denizli demo orders via POST /orders/batch."
    )
    parser.add_argument(
        "--url",
        default="http://127.0.0.1:8000",
        help="Backend base URL (default: http://127.0.0.1:8000)",
    )
    parser.add_argument(
        "--clear",
        action="store_true",
        help="Delete existing orders via DELETE /orders before seeding.",
    )
    args = parser.parse_args()
    base_url = args.url.rstrip("/")

    try:
        if args.clear:
            clear_resp = requests.delete(f"{base_url}/orders", timeout=15)
            clear_resp.raise_for_status()
            print("Cleared existing orders.")

        resp = requests.post(f"{base_url}/orders/batch", json=DEMO_ORDERS, timeout=15)
        if resp.status_code != 202:
            print(f"Error: POST /orders/batch returned HTTP {resp.status_code}: {resp.text}", file=sys.stderr)
            return 1

        data = resp.json()
        order_ids = data.get("order_ids", [])
        count = data.get("count", len(order_ids))
        id_range = f"{order_ids[0]}..{order_ids[-1]}" if order_ids else "none"
        print(f"Seeded {count} demo orders (ids={id_range}). Background geocoding started.")
        return 0
    except requests.RequestException as exc:
        print(f"Network error contacting {base_url}: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
