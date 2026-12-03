# Smart Fleet — Yenilenmiş Sunum Özeti (CBS × Evrimsel Hesaplama)

- **PPTX Dosyası:** `sunum/Smart_Fleet_Sunum_Yeni.pptx` (11 slayt, 16:9 widescreen, tüm konuşma notları gömülü)
- **Konuşma Metni:** `sunum/konusma_notlari.md` (~9 dk 45 sn)
- **Gerçek GA Deney Çıktısı (`solve_cvrp`):** 34 Denizli durağı (221.8 kg, 1 araç × 1000 kg, Pop=80, Nesil=250, Seed=42)
  - Nesil 0 Ortalama: **173.7 km** | Açgözlü Tohum: **61.1 km**
  - Nesil 250 En İyi Rota: **52.0 km** (Başlangıç ortalamasına göre **-%70.0**)

## Slayt Akışı ve Süre Dağılımı

| # | Slayt Başlığı | Ana Tema / Ders | Görsel / Diyagram | Süre |
| :-: | :--- | :--- | :--- | :-: |
| 1 | Smart Fleet: Akıllı Şehir İçi Dağıtım ve Rota Optimizasyonu | CBS  ×  EVRİMSEL HESAPLAMA | `Özel Kapak` | 40 sn |
| 2 | Kargo Şirketinin İki Büyük Derdi | PROBLEM VE AMAÇ | `Özel Kart Tasarımı` | 50 sn |
| 3 | Sistem Nasıl İşliyor? (4 Adımda Büyük Resim) | GENEL MİMARİ | `01_architecture.png` | 55 sn |
| 4 | Adresten Haritaya: Geocoding ve Denizli Sınır Kalkanı | CBS BÖLÜMÜ  ·  1 / 2 | `02_geocoding_shield.png` | 55 sn |
| 5 | Kuş Uçuşu Değil, Gerçek Sokaklar (OSRM Yol Ağı) | CBS BÖLÜMÜ  ·  2 / 2 | `03_osrm_vs_haversine.png` | 55 sn |
| 6 | CVRP Problemi ve 'Büyük Tur' Kromozomu | EVRİMSEL HESAPLAMA  ·  1 / 2 | `04_chromosome_cvrp.png` | 55 sn |
| 7 | Evrim Nasıl İlerliyor? Seçilim, OX1 Çaprazlama ve 2-Opt | EVRİMSEL HESAPLAMA  ·  2 / 2 | `05_ga_operators.png` | 65 sn |
| 8 | 250 Nesilde Evrimsel İyileşme (Gerçek Çalıştırma) | DENEYSEL SONUÇLAR | `06_convergence_real.png` | 55 sn |
| 9 | CBS ↔ Evrimsel Hesaplama Köprüsü | İKİ DERSİN KESİŞİMİ | `07_intersection_bridge.png` | 50 sn |
| 10 | Arayüzde Canlı Demo: Siparişten GeoJSON'a 5 Adım | CANLI DEMO AKIŞI | `08_demo_workflow.png` | 75 sn |
| 11 | Neler Kazandık? Özet ve Teşekkürler | ÖZET VE SONUÇ | `Özel Kart Tasarımı` | 30 sn |
| **Toplam** | **11 Slayt** | **Dengeli CBS × Evrimsel Hesaplama** | **8 Özel Üretilmiş PNG** | **585 sn (~10 dk)** |

## İki Dersin Kesişim Mimarisi

```mermaid
flowchart LR
    A["Sipariş Metni & kg"] --> B["CBS: Nominatim + Türkçe Fallback"]
    B --> C{"Denizli 19 İlçe Poligonu?"}
    C -- "Hayır" --> D["ANOMALY -> ResolveModal"]
    D --> E["OSRM N×N Yol Matrisi"]
    C -- "Evet" --> E
    E --> F["Evrimsel Hesaplama: GA-CVRP (80×250)"]
    F --> G["En Kısa Tur Sırası"]
    G --> H["OSRM Sokak Geometrisi"]
    H --> I["Leaflet Harita + NavigationHUD + QGIS GeoJSON"]
```
