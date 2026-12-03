import { useState, useEffect } from 'react';
import { resolveAnomaly } from '../api';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

function extractStreetFallback(rawAddress) {
  if (!rawAddress) return null;
  const match = rawAddress.match(
    /([A-Za-z\u00C0-\u017F\s]+(?:Caddesi|Bulvarı|Cad\.|Bulv\.|Sokak|Sokağı|Sok\.))/i
  );
  if (!match) return null;

  let street = match[1].trim();
  if (street.includes(',')) {
    street = street.split(',').pop().trim();
  } else if (street.includes('Mahallesi')) {
    street = street.split('Mahallesi').pop().trim();
  } else if (street.includes('Mah.')) {
    street = street.split('Mah.').pop().trim();
  }

  let city = 'Denizli';
  for (const district of ['Pamukkale', 'Merkezefendi']) {
    if (rawAddress.toLowerCase().includes(district.toLowerCase())) {
      city = `${district}, Denizli`;
      break;
    }
  }
  return `${street}, ${city}`;
}

async function queryNominatim(query) {
  const url = `${NOMINATIM_URL}?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: { 'Accept-Language': 'tr' },
  });
  if (!response.ok) {
    throw new Error(`Nominatim HTTP ${response.status}`);
  }
  return response.json();
}

export default function ResolveModal({ order, onClose, onResolved }) {
  const [form, setForm] = useState({
    correct_address: order.raw_address ?? '',
    resolved_by: '',
    support_note: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const addressQuery = form.correct_address.trim();
    if (!addressQuery) {
      setError('Adres bulunamadı, lütfen daha açık yazın.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      let results = await queryNominatim(addressQuery);

      if (!Array.isArray(results) || results.length === 0) {
        const fallbackQuery = extractStreetFallback(addressQuery);
        if (fallbackQuery && fallbackQuery.toLowerCase() !== addressQuery.toLowerCase()) {
          results = await queryNominatim(fallbackQuery);
        }
      }

      if (!Array.isArray(results) || results.length === 0) {
        setError('Adres bulunamadı, lütfen daha açık yazın.');
        setLoading(false);
        return;
      }

      const new_latitude = parseFloat(results[0].lat);
      const new_longitude = parseFloat(results[0].lon);

      if (Number.isNaN(new_latitude) || Number.isNaN(new_longitude)) {
        setError('Adres bulunamadı, lütfen daha açık yazın.');
        setLoading(false);
        return;
      }

      await resolveAnomaly(order.id, {
        new_latitude,
        new_longitude,
        resolved_by: form.resolved_by,
        support_note: form.support_note || null,
      });
      onResolved();
    } catch (err) {
      setError(err.response?.data?.detail || 'Anomali düzeltilemedi.');
    } finally {
      setLoading(false);
    }
  };

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="resolve-modal-title"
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
            <h2 id="resolve-modal-title" className="sf-modal-title">Anomali çözümü</h2>
            <p className="sf-modal-sub">
              Sipariş #{order.id}, {order.customer_name}
            </p>
          </div>
          <button type="button" onClick={onClose} className="sf-btn sf-btn--sm">
            Kapat
          </button>
        </div>

        {error && (
          <div role="alert" className="sf-banner sf-banner--error">
            {error}
          </div>
        )}

        <div className="sf-modal-body">
          <div className="sf-field">
            <label htmlFor="resolve-address" className="sf-field-label">
              Doğru açık adres
            </label>
            <input
              id="resolve-address"
              name="correct_address"
              type="text"
              required
              value={form.correct_address}
              onChange={set('correct_address')}
              placeholder="Örn: Çamlaraltı Mah., Çamlık Caddesi, Pamukkale, Denizli"
              className="sf-input"
            />
          </div>

          <div className="sf-field">
            <label htmlFor="resolve-agent" className="sf-field-label">
              Destek temsilcisi adı
            </label>
            <input
              id="resolve-agent"
              name="resolved_by"
              type="text"
              required
              value={form.resolved_by}
              onChange={set('resolved_by')}
              placeholder="Örn: ahmet.destek"
              className="sf-input"
            />
          </div>

          <div className="sf-field">
            <label htmlFor="resolve-note" className="sf-field-label">
              Açıklama / not (opsiyonel)
            </label>
            <textarea
              id="resolve-note"
              name="support_note"
              rows={2}
              value={form.support_note}
              onChange={set('support_note')}
              placeholder="Örn: Müşteri adresi telefonla teyit edilerek düzeltildi."
              className="sf-input sf-textarea"
            />
          </div>
        </div>

        <div className="sf-modal-foot">
          <button type="button" onClick={onClose} className="sf-btn">
            İptal
          </button>
          <button type="submit" disabled={loading} className="sf-btn sf-btn--primary">
            {loading ? 'Adres çözümleniyor…' : 'Anomaliyi çöz'}
          </button>
        </div>
      </form>
    </div>
  );
}
