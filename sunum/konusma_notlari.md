# Smart Fleet — 10 Dakikalık Canlı Sunum Konuşma Metni

> **Proje:** Smart Fleet (Coğrafi Bilgi Sistemleri × Evrimsel Hesaplama Ortak Projesi)  
> **Sunan:** Muzaffer Sarıarslan (25253903)  
> **Toplam Slayt:** 11  |  **Tahmini Süre:** 9 dk 45 sn (585 sn)  |  **Toplam Kelime:** 1196

---

## Slayt 1: Smart Fleet: Akıllı Şehir İçi Dağıtım ve Rota Optimizasyonu  `[00:00 – 00:40 | 40 sn]`
**Kategori:** CBS  ×  EVRİMSEL HESAPLAMA

Merhabalar arkadaşlar ben sizlere iki dersimin ortak projesi olan Smart Fleet uygulamasını anlatacağım. 

Bir kargo şoförünün sabah eline geçen onlarca karışık adresi önce harita bilimiyle temizleyip gerçek sokak mesafelerini ölçtük; ardından doğadaki evrim mantığını kullanan bir Genetik Algoritma ile kamyonun kapasitesini aşmadan gidebileceği en kısa teslimat sırasını bulduk.

---

## Slayt 2: Kargo Şirketinin İki Büyük Derdi  `[00:40 – 01:30 | 50 sn]`
**Kategori:** PROBLEM VE AMAÇ

Denizli'de sabah gelen 34–40 siparişte iki büyük sorun var: 'Denizli Otogar Arkası' gibi belirsiz adresler zaman kaybettirir, 34 durağın olası sıraları (34!) ise 1000 kg kapasite sınırıyla birleşince tek tek denenecek kadar fazladır; Smart Fleet ilkini CBS ile, ikincisini Evrimsel Hesaplama ile çözer.

---

## Slayt 3: Sistem Nasıl İşliyor? (4 Adımda Büyük Resim)  `[01:30 – 02:25 | 55 sn]`
**Kategori:** GENEL MİMARİ

Bu slaytta sistemin baştan sona 4 adımlı akışını görüyorsunuz. Önce siparişler sisteme giriliyor ve beklemeden kaydediliyor. İkinci adımda CBS tarafı devreye girip adresleri harita noktasına çeviriyor, Denizli sınırını kontrol ediyor ve yol mesafelerini çıkarıyor. Üçüncü adımda Evrimsel Hesaplama motorumuz 1000 kiloluk sınırı aşmadan en kısa teslimat sırasını buluyor. Son adımda ise sonuç hem haritada ve şoförün Yolculuk Kartı'nda görünüyor hem de GeoJSON olarak dışa aktarılabiliyor. Kısaca; önce veriyi topluyoruz, haritada temizliyoruz, en iyi sırayı buluyoruz ve sahaya aktarıyoruz.

---

## Slayt 4: Adresten Haritaya: Geocoding ve Denizli Sınır Kalkanı  `[02:25 – 03:20 | 55 sn]`
**Kategori:** CBS BÖLÜMÜ  ·  1 / 2

CBS tarafının ilk işi yazılı adresi haritada bir noktaya çevirmek. Bunu OpenStreetMap Nominatim ile yapıyoruz; eğer tam adres bulunamazsa sistem metinden Cadde, Bulvar veya Sokak adını ayıklayıp tekrar arıyor. Ardından sağdaki haritada gördüğünüz Denizli'nin 19 ilçelik sınırına bakıyoruz, sınırlara 750 metrelik bir pay da ekliyoruz. Tıpkı yemek uygulamalarının bölge dışı adresi elemesi gibi, sınır dışı veya fazla genel kalan adresleri kırmızı çarpı ile Anomali diye ayırıyoruz ve operatör harita üzerinden tek tıkla düzeltiyor.

---

## Slayt 5: Kuş Uçuşu Değil, Gerçek Sokaklar (OSRM Yol Ağı)  `[03:20 – 04:15 | 55 sn]`
**Kategori:** CBS BÖLÜMÜ  ·  2 / 2

Adreslerin koordinatlarını bulduk, peki iki müşteri arası ne kadar uzak? Soldaki kutuda klasik kuş uçuşu hatasını görüyorsunuz: Harita üzerinde cetvelle düz bir çizgi çekmek kolaydır ama gerçek hayatta arada bina blokları, tek yönlü caddeler ve kavşaklar vardır. Bu yüzden CBS katmanımızda OSRM yani Open Source Routing Machine kullandık. Önce OSRM Table API'ye tüm koordinatları gönderip her durağın diğer her durağa olan gerçek sürüş mesafesini bir N×N matris halinde alıyoruz. Bu matris birazdan anlatacağım Genetik Algoritmanın ana hammaddesi olacak. Ayrıca sistem internet kesintisine karşı da dayanıklıdır: OSRM cevap vermezse otomatik olarak Haversine küresel mesafesini 1.3 şehir içi dolambaç katsayısıyla çarpıp yedek matrisi kendisi üretir.

---

## Slayt 6: CVRP Problemi ve 'Büyük Tur' Kromozomu  `[04:15 – 05:10 | 55 sn]`
**Kategori:** EVRİMSEL HESAPLAMA  ·  1 / 2

Şimdi Evrimsel Hesaplama dersimizin kalbine geçelim. Çözmek istediğimiz problem literatürde CVRP, yani Kapasite Kısıtlı Araç Rotalama Problemi olarak bilinir. Kamyonumuz Denizli Merkez Depodan çıkar, 1000 kilogram kapasitesi vardır ve tüm duraklara uğrayıp depoya geri döner. Peki bunu Genetik Algoritmaya nasıl anlattık? Sağdaki üst şeritte gördüğünüz 'Büyük Tur' yani Giant-Tour kromozomuyla. Her bir kromozom sadece müşteri numaralarının yan yana dizilmiş bir listesidir: Önce 4, sonra 1, sonra 7 gibi. Başlangıçta 80 aday rota oluşturuyoruz: Biri akıllı bir başlangıç olsun diye En Yakın Komşu algoritmasından gelir, diğer 79'u ise keşif alanı daralmasın diye tamamen rastgele karıştırılır. Aşağıdaki kutuda ise fitness yani uygunluk formülümüz var: Maliyetimiz sadece toplam yol değil; eğer araç kapasitesi yüzünden tek bir sipariş bile dışarıda kalırsa 100 kilometrelik dev bir ceza ekliyoruz ki algoritma önce tüm paketleri taşımayı öğrensin.

---

## Slayt 7: Evrim Nasıl İlerliyor? Seçilim, OX1 Çaprazlama ve 2-Opt  `[05:10 – 06:15 | 65 sn]`
**Kategori:** EVRİMSEL HESAPLAMA  ·  2 / 2

Peki bu 80 rota nasıl nesilden nesile iyileşiyor? Dört temel evrimsel operatörümüz var. İlk olarak Turnuva Seçilimi yapıyoruz: Popülasyondan rastgele 3 rota çekip en kısa olanını anne ve baba olarak seçiyoruz. Neden sadece en iyiyi değil? Çünkü bazen ortalama bir rotanın içinde çok iyi bir sokak grubu gizli olabilir. İkinci adım sağ üstteki OX1 Çaprazlama. Klasik kes-yapıştır yaparsak aynı müşteri iki kez yazılır, bazısı silinir. OX1 anneden ortadaki bir durak bloğunu kopyalar, kalan boşlukları ise babanın ziyaret sırasıyla tekrarsız doldurur. Üçüncü adım mutasyon — yüzde 25 ihtimalle devreye girer ve bunun yüzde 70'i sağ altta gördüğünüz 2-Opt hamlesidir. Haritada kendi kendini kesen bir X şekli gördüğünüzde aradaki parçayı ters çevirirsiniz; düğüm açılır ve kilometre bir anda düşer! Son olarak Elitizm ile her neslin şampiyon 6 rotasını hiç dokunmadan bir sonraki nesle koruyarak iyi çözümü asla kaybetmeyiz.

---

## Slayt 8: 250 Nesilde Evrimsel İyileşme (Gerçek Çalıştırma)  `[06:15 – 07:10 | 55 sn]`
**Kategori:** DENEYSEL SONUÇLAR

Şimdi teorinin gerçekte ne ürettiğine bakalım. Sağdaki grafik tamamen bizim backend/routing.py içindeki solve_cvrp fonksiyonunun 34 Denizli durağı üzerinde yaptığı gerçek çalıştırmadan üretildi. Kesikli mavi çizgi popülasyon ortalamasını gösteriyor: Nesil 0'da rastgele rotalar ortalama 173.7 kilometre tutuyor. Yeşil çizgi ise elimizdeki en iyi rotayı takip ediyor: İlk tohum 61.1 kilometreden başlıyor, ancak ilk 50-60 nesilde OX1 çaprazlama ve 2-Opt düğüm açma hamleleri devreye girdikçe eğri hızla aşağı iniyor. 250. neslin sonunda tüm 34 siparişi hiç fire vermeden 52.0 kilometrede tamamlayan temiz bir tur elde ediyoruz. Yani rastgele başlangıca göre yaklaşık yüzde 70 daha kısa yol, ve bunu tekrarlanabilir şekilde 3 saniyenin altında çözüyoruz.

---

## Slayt 9: CBS ↔ Evrimsel Hesaplama Köprüsü  `[07:10 – 08:00 | 50 sn]`
**Kategori:** İKİ DERSİN KESİŞİMİ

Bu slayt projemizin en önemli özeti: İki dersimiz tam olarak nerede buluşuyor? Sağdaki köprü diyagramına baktığınızda akış iki yönlüdür. Önce CBS katmanı çalışır: Adresleri temizler ve OSRM ile her durak çiftinin gerçek sürüş mesafesini ölçüp bir N×N sayısal maliyet matrisi oluşturur. Bu matris Evrimsel Hesaplama motorunun yakıtıdır. Ardından Genetik Algoritma bu matris üzerinde evrimi çalıştırır ve tek bir şey üretir: Durakların en iyi ziyaret sırası. İş burada bitmez; bu sırayı tekrar CBS tarafına geri veririz! OSRM Route API bu sıraya göre dönüşlü sokak geometrisini çıkarır, React Leaflet haritasında çizdirir ve QGIS'e hazır GeoJSON dosyasına dönüştürür. Özetle; CBS olmadan algoritma hayali uçuş mesafesiyle yanılırdı, Evrimsel Hesaplama olmadan da harita sadece dağınık iğnelerden ibaret kalırdı.

---

## Slayt 10: Arayüzde Canlı Demo: Siparişten GeoJSON'a 5 Adım  `[08:00 – 09:15 | 75 sn]`
**Kategori:** CANLI DEMO AKIŞI

Şimdi bu teorinin canlı arayüzde nasıl aktığına bakalım; dilerseniz hemen ardından canlı ekranda da birebir göstereceğim. Birinci adımda scripts/seed_demo.py ile Denizli'den 38 gerçekçi sipariş yüklüyoruz. Bunların 34'ü Pamukkale ve Merkezefendi caddeleri, 4'ü ise özellikle bozuk bırakılmış test adresleri ('Denizli Otogar Arkası' gibi). Üstteki StatsBar panelinde canlı sayaçlar hemen güncellenir: Toplam Sipariş, Beklemede ve kırmızıyla parlayan Anomali sayısı. İkinci adımda kırmızı anomaliye tıklayıp ResolveModal'ı açıyoruz ve adresi haritada doğrulayarak sarı 'Düzeltildi' statüsüne alıyoruz. Üçüncü adımda alttaki yeşil 'Rotaları Hesapla' butonuna basıyoruz; 3 saniye içinde yeşil sokak çizgisi haritaya oturuyor ve toplam kilometre ile tahmini sürüş süresi görünüyor. Dördüncü adımda 'Yolculuk Kartını Aç' dediğimizde şoför odaklı NavigationHUD açılıyor: Hedef müşteri, mesafe, ağırlık ve 'Durak X / 38' takibi. Beşinci adımda ise 'GeoJSON İndir' butonuyla smart_fleet_route.geojson dosyasını alıp QGIS'te açabiliyoruz.

> **Canlı Demo Tıklama Sırası (Arayüz Açıkken):**
> 1. `python scripts/seed_demo.py --clear` ile 38 siparişi yükle → `StatsBar`'da **Anomali: 4** rozetini göster.
> 2. Kırmızı anomali kartına tıkla → `ResolveModal` ile düzelt → **Düzeltildi** rengine dönüşünü göster.
> 3. Yeşil **Rotaları Hesapla** butonuna bas → haritada OSRM sokak rotasını ve toplam **km / dk** değerini göster.
> 4. **Yolculuk Kartını Aç** → `NavigationHUD` içinde **Yolculuğa Başla** ve **Durak 1 / N** ilerlemesini göster.
> 5. **GeoJSON İndir** butonuna tıkla → indirilen `smart_fleet_route.geojson` dosyasının QGIS uyumlu olduğunu vurgula.

---

## Slayt 11: Neler Kazandık? Özet ve Teşekkürler  `[09:15 – 09:45 | 30 sn]`
**Kategori:** ÖZET VE SONUÇ

Toparlamak gerekirse Smart Fleet projesiyle iki bambaşka konunun nasıl ortak noktada buluşabileceğinden bahsettik. Coğrafi Bilgi Sistemleri tarafında; 19 ilçeli Denizli sınır doğrulaması, Türkçe sokak yedeklemeli geocoding, OSRM gerçek yol matrisi ve QGIS uyumlu GeoJSON çıktısı ürettik. Evrimsel Hesaplama tarafında ise; sıfırdan yazdığımız Giant-Tour kromozomlu, OX1 çaprazlamalı ve 2-Opt mutasyonlu Genetik Algoritma ile kapasite kısıtı altında yüksek kaliteli rotaları 3 saniyede bulduk. Dinlediğiniz için çok teşekkür ederim; şimdi sorularınızı alabilirim veya canlı demo ekranına geçebiliriz.

---

## Olası Sorular ve Kısa Cevaplar

- **Soru 1 — Demo verisinde toplam yük 221.8 kg, araç kapasitesi ise 1000 kg; kapasite kısıtı burada nasıl test ediliyor?**
  Demo setindeki 34 geçerli paket toplam **221.8 kg** olduğu için tek tura sığdı; ancak araç kapasitesi düşürüldüğünde (örneğin **150 kg** yapıldığında) kapasite dekoderi sığmayan paketleri `dropped` listesine ayırır ve her dışarıda kalan sipariş için uygunluk maliyetine **+100 km (`100.000 m`)** ceza ekleyerek algoritmayı önce mümkün olan maksimum paketi sığdırmaya zorlar.

- **Soru 2 — En Yakın Komşu tohumu zaten 61.1 km buluyor; Genetik Algoritma ile 52.0 km'ye düşmek ne kazandırıyor?**
  Rastgele başlangıç ortalamasına (`173.7 km`) göre **%70**, açgözlü En Yakın Komşu tohumuna (`61.1 km`) göre bile ek **~%15 (`9.1 km`)** tasarruf sağlanıyor. Durak sayısı ve kapasite kısıtları arttıkça açgözlü algoritmalar yerel minimuma takılırken, GA özellikle OX1 çaprazlama ve 2-Opt düğüm açma hamleleriyle bu tuzaktan kurtulur.

- **Soru 3 — Sunum veya saha sırasında internet kesilirse / OSRM yanıt vermezse ne olur?**
  Sistem çökmez; OSRM Table API yanıt vermezse arka plan otomatik olarak **Haversine** küresel mesafesini **1.3 şehir içi dolambaç katsayısı** ile çarparak yedek mesafe matrisini üretir ve rota optimizasyonunu kesintisiz tamamlar.
