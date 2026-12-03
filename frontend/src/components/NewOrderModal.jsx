import { useState, useRef, useEffect } from 'react';
import { createOrder } from '../api';

const REAL_ORDERS_POOL = [
  { customer_name: 'Burak Şen', raw_address: 'Çamlık Bulvarı, Pamukkale, Denizli', weight: 4.5 },
  { customer_name: 'Selin Aksoy', raw_address: 'Fatih Sultan Mehmet Caddesi, Merkezefendi, Denizli', weight: 5.2 },
  { customer_name: 'Hakan Öztürk', raw_address: 'Hüseyin Yılmaz Caddesi, Pamukkale, Denizli', weight: 8.0 },
  { customer_name: 'Zeynep Korkmaz', raw_address: 'Gazi Mustafa Kemal Bulvarı, Denizli', weight: 3.0 },
  { customer_name: 'Murat Çelik', raw_address: 'Lise Caddesi, Pamukkale, Denizli', weight: 12.0 },
  { customer_name: 'Ece Yıldırım', raw_address: 'Hasan Gönüllü Bulvarı, Merkezefendi, Denizli', weight: 6.5 },
  { customer_name: 'Onur Demirtaş', raw_address: 'İstiklal Caddesi, Pamukkale, Denizli', weight: 7.0 },
  { customer_name: 'Gizem Koç', raw_address: 'Kıbrıs Şehitleri Caddesi, Denizli', weight: 9.3 },
  { customer_name: 'Tolga Arslan', raw_address: 'İnönü Caddesi, Pamukkale, Denizli', weight: 4.0 },
  { customer_name: 'Aslıhan Kara', raw_address: 'Atatürk Caddesi, Pamukkale, Denizli', weight: 5.8 },
  { customer_name: 'Cem Kaya', raw_address: 'Zübeyde Hanım Caddesi, Denizli', weight: 6.2 },
  { customer_name: 'Duygu Demir', raw_address: 'Çamlık Caddesi, Pamukkale, Denizli', weight: 3.8 },
];

const ANOMALY_ORDERS_POOL = [
  { customer_name: 'Ahmet Karabulut', raw_address: 'Denizli Türkiye', weight: 3.0 },
  { customer_name: 'Kemal Vural', raw_address: 'Ege Bölgesi Dağıtım', weight: 4.0 },
  { customer_name: 'Derya Güneş', raw_address: 'Merkezefendi Denizli', weight: 7.5 },
  { customer_name: 'Barış Aslan', raw_address: 'Pamukkale Türkiye', weight: 2.5 },
  { customer_name: 'Fatma Erdem', raw_address: 'Denizli Otogar Arkası', weight: 5.0 },
  { customer_name: 'Volkan Şimşek', raw_address: 'Honaz Denizli', weight: 6.0 },
  { customer_name: 'Seda Yücel', raw_address: 'Denizli Sanayi Sitesi', weight: 11.0 },
  { customer_name: 'Ali Çetin', raw_address: 'Güney Ege Dağıtım', weight: 3.5 },
];

let lastRealIndex = -1;
let lastAnomalyIndex = -1;

function pickRandomDistinct(pool, lastIndex) {
  let nextIndex;
  do {
    nextIndex = Math.floor(Math.random() * pool.length);
  } while (pool.length > 1 && nextIndex === lastIndex);
  return { item: pool[nextIndex], index: nextIndex };
}

export default function NewOrderModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    customer_name: '',
    raw_address: '',
    weight: 1.0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notification, setNotification] = useState(null);
  const notifTimerRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
    };
  }, [onClose]);

  const showNotification = (notif) => {
    if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
    setNotification(notif);
    notifTimerRef.current = setTimeout(() => {
      setNotification(null);
    }, 4500);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.customer_name.trim() || !form.raw_address.trim()) {
      setError('Lütfen tüm zorunlu alanları doldurun.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await createOrder({
        customer_name: form.customer_name.trim(),
        raw_address: form.raw_address.trim(),
        weight: parseFloat(form.weight) || 1.0,
      });
      onCreated(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Sipariş oluşturulamadı.');
    } finally {
      setLoading(false);
    }
  };

  const handleAutoCreateReal = async () => {
    setLoading(true);
    setError(null);
    const { item, index } = pickRandomDistinct(REAL_ORDERS_POOL, lastRealIndex);
    lastRealIndex = index;
    try {
      await createOrder({
        customer_name: item.customer_name,
        raw_address: item.raw_address,
        weight: item.weight,
      });
      showNotification({
        type: 'success',
        text: `Gerçek sipariş eklendi: ${item.customer_name} (${item.raw_address})`,
      });
      onCreated(true);
    } catch (err) {
      setError(err.response?.data?.detail || 'Sipariş oluşturulamadı.');
    } finally {
      setLoading(false);
    }
  };

  const handleAutoCreateAnomaly = async () => {
    setLoading(true);
    setError(null);
    const { item, index } = pickRandomDistinct(ANOMALY_ORDERS_POOL, lastAnomalyIndex);
    lastAnomalyIndex = index;
    try {
      await createOrder({
        customer_name: item.customer_name,
        raw_address: item.raw_address,
        weight: item.weight,
      });
      showNotification({
        type: 'warning',
        text: `Anomali siparişi eklendi: ${item.customer_name} (${item.raw_address})`,
      });
      onCreated(true);
    } catch (err) {
      setError(err.response?.data?.detail || 'Anomali siparişi oluşturulamadı.');
    } finally {
      setLoading(false);
    }
  };

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-order-modal-title"
      className="sf-modal-backdrop"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="sf-modal sf-ticks"
      >
        <div className="sf-modal-head">
          <div>
            <h2 id="new-order-modal-title" className="sf-modal-title">Sipariş girişi</h2>
            <p className="sf-modal-sub">Otomatik Nominatim koordinat ve Denizli sınır kontrolü</p>
          </div>

          <button type="button" onClick={onClose} className="sf-btn sf-btn--sm">
            Kapat
          </button>
        </div>

        <div className="sf-modal-quick-grid">
          <button
            type="button"
            disabled={loading}
            onClick={handleAutoCreateReal}
            className="sf-btn sf-btn--sm"
          >
            + Hızlı gerçek sipariş
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleAutoCreateAnomaly}
            className="sf-btn sf-btn--sm sf-btn--danger"
          >
            + Anomali siparişi ekle
          </button>
        </div>

        {error ? (
          <div role="alert" className="sf-banner sf-banner--error">
            {error}
          </div>
        ) : notification ? (
          <div
            className={`sf-banner ${
              notification.type === 'success' ? 'sf-banner--success' : 'sf-banner--warn'
            }`}
          >
            {notification.text}
          </div>
        ) : (
          <div className="sf-banner">
            Hızlı test için örnek sipariş butonlarını kullanabilirsiniz.
          </div>
        )}

        <div className="sf-modal-body">
          <div className="sf-field">
            <label htmlFor="order-customer-name" className="sf-field-label">
              Müşteri adı soyadı
            </label>
            <input
              id="order-customer-name"
              name="customer_name"
              type="text"
              required
              value={form.customer_name}
              onChange={set('customer_name')}
              placeholder="Örn: Ahmet Yılmaz"
              className="sf-input"
            />
          </div>

          <div className="sf-field">
            <label htmlFor="order-raw-address" className="sf-field-label">
              Teslimat adresi
            </label>
            <textarea
              id="order-raw-address"
              name="raw_address"
              rows={2}
              required
              value={form.raw_address}
              onChange={set('raw_address')}
              placeholder="Örn: Çamlaraltı Mahallesi, Çamlık Caddesi, Pamukkale, Denizli"
              className="sf-input sf-textarea"
            />
          </div>

          <div className="sf-field">
            <label htmlFor="order-weight" className="sf-field-label">
              Paket ağırlığı (kg)
            </label>
            <input
              id="order-weight"
              name="weight"
              type="number"
              step="0.1"
              min="0.1"
              required
              value={form.weight}
              onChange={set('weight')}
              className="sf-input sf-input--mono"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="sf-btn sf-btn--primary sf-btn--full"
        >
          {loading ? 'Kaydediliyor…' : 'Siparişi sisteme ekle'}
        </button>
      </form>
    </div>
  );
}
