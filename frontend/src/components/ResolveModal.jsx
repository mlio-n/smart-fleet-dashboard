import { useState, useEffect } from 'react';
import { resolveAnomaly } from '../api';
import FloatingWindow from './FloatingWindow';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

const INPUT_CLASS =
  'mt-1.5 block w-full bg-zinc-50 rounded-xl border border-zinc-200/80 px-4 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:bg-white focus:border-green-600 focus:ring-2 focus:ring-green-600 outline-none transition';

/**
 * Extract street/avenue name and district for Nominatim fallback when an exact
 * Turkish address returns zero matches.
 */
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

export default function ResolveModal({ order, onClose, onResolved, sidebarWidth = 380 }) {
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
      setError('Adres bulunamadı, lütfen daha açık yazın');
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
        setError('Adres bulunamadı, lütfen daha açık yazın');
        return;
      }

      const new_latitude = parseFloat(results[0].lat);
      const new_longitude = parseFloat(results[0].lon);

      if (Number.isNaN(new_latitude) || Number.isNaN(new_longitude)) {
        setError('Adres bulunamadı, lütfen daha açık yazın');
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
    <FloatingWindow
      defaultWidth={500}
      minWidth={340}
      minHeight={380}
      anchorOffsetLeft={sidebarWidth + 28}
      defaultTop={84}
      zIndex={2500}
      role="dialog"
      ariaModal={false}
      ariaLabelledBy="resolve-modal-title"
      className="animate-fade-backdrop"
    >
      {({ isExpanded, toggleExpand }) => (
        <form onSubmit={handleSubmit} className="relative flex flex-col flex-1 min-h-0 gap-4">
          <div
            data-drag-handle
            className="flex items-center justify-between pb-3.5 border-b border-zinc-200/70 cursor-grab active:cursor-grabbing select-none shrink-0"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="flex h-2.5 w-2.5 relative mt-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-600"></span>
              </span>
              <div className="min-w-0">
                <h3 id="resolve-modal-title" className="text-lg font-medium text-zinc-900 tracking-tight truncate">Anomali Çözümü</h3>
                <p className="text-xs text-zinc-600 font-normal mt-0.5 truncate">Sipariş #{order.id} — {order.customer_name}</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={toggleExpand}
                title={isExpanded ? 'Küçült' : 'Büyüt'}
                aria-label={isExpanded ? 'Pencereyi küçült' : 'Pencereyi büyüt'}
                className="text-xs font-medium text-zinc-600 hover:text-zinc-900 px-2 py-1 rounded-lg hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 transition cursor-pointer"
              >
                {isExpanded ? '⤡' : '⤢'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="text-xs font-medium text-zinc-600 hover:text-zinc-900 px-3 py-1.5 rounded-xl hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 transition cursor-pointer"
              >
                ✕ Kapat
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50/85 border border-rose-200/70 p-3 text-xs text-rose-700 font-medium shrink-0">
              {error}
            </div>
          )}

          <div className="glass-card rounded-2xl p-4 sm:p-6 border border-white/60 flex flex-col gap-4">
            <label className="block">
              <span className="text-[11px] font-semibold text-zinc-600 uppercase tracking-wider">Doğru Açık Adres</span>
              <input
                type="text"
                required
                value={form.correct_address}
                onChange={set('correct_address')}
                placeholder="Örn: Çamlaraltı Mah., Çamlık Caddesi, Pamukkale, Denizli"
                className={INPUT_CLASS}
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-zinc-600 uppercase tracking-wider">Destek Temsilcisi Adı</span>
              <input
                type="text"
                required
                value={form.resolved_by}
                onChange={set('resolved_by')}
                placeholder="Örn: ahmet.destek"
                className={INPUT_CLASS}
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-zinc-600 uppercase tracking-wider">Açıklama / Not (Opsiyonel)</span>
              <textarea
                rows={2}
                value={form.support_note}
                onChange={set('support_note')}
                placeholder="Örn: Müşteri adresi telefonla teyit edilerek düzeltildi."
                className={`${INPUT_CLASS} resize-none`}
              />
            </label>
          </div>

          <div className="mt-auto flex items-center justify-end gap-3 pt-4 border-t border-zinc-200/70 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="text-zinc-700 hover:bg-zinc-100 rounded-2xl px-5 py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 transition cursor-pointer"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="bg-green-700 hover:bg-green-800 text-white rounded-2xl py-3.5 px-6 text-sm font-medium shadow-lg shadow-green-900/15 transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-1 cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Adres Çözümleniyor...' : 'Anomaliyi Çöz'}
            </button>
          </div>
        </form>
      )}
    </FloatingWindow>
  );
}
