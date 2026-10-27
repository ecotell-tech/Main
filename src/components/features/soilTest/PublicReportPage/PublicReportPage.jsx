import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { buildReportHtml, loadLogoDataUrl, loadCropImageDataUrl } from '@features/soilTest/SoilTestPage/reportDocument';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

/**
 * Public, unauthenticated page a farmer opens from the WhatsApp report-share link.
 * No login, no apiFetch (no session exists here) — a plain fetch against the one
 * public backend endpoint. Renders the same report HTML the authenticated
 * "View result" flow builds, via the shared reportDocument.js helpers.
 */
export default function PublicReportPage() {
  const { token } = useParams();
  const [state, setState] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [html, setHtml] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/public/soil-test-report/${encodeURIComponent(token)}`);
        if (!res.ok) {
          throw new Error(res.status === 404 ? 'expired' : `Request failed (${res.status})`);
        }
        const { report, meta } = await res.json();
        const [logo, cropImage] = await Promise.all([
          loadLogoDataUrl(),
          loadCropImageDataUrl(report.request?.crop ?? meta?.crop),
        ]);
        if (cancelled) return;
        setHtml(buildReportHtml(report, meta, { logo, cropImage }));
        setState('ready');
      } catch (err) {
        if (cancelled) return;
        setError(err.message === 'expired' ? '' : (err.message || 'Could not load this report.'));
        setState('error');
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  if (state === 'loading') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', fontFamily: 'sans-serif', color: '#5b6b66' }}>
        <i className="fas fa-spinner fa-spin" style={{ marginRight: 10 }} aria-hidden="true" />Loading your soil test report…
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', fontFamily: 'sans-serif', textAlign: 'center', padding: 24 }}>
        <i className="fas fa-link-slash" style={{ fontSize: 40, color: '#c77700', marginBottom: 16 }} aria-hidden="true" />
        <h1 style={{ fontSize: 18, fontWeight: 700, color: '#0f1f1a', margin: 0 }}>This link has expired</h1>
        <p style={{ fontSize: 14, color: '#5b6b66', marginTop: 8, maxWidth: 360 }}>
          {error || 'Ask your field representative to share the report again.'}
        </p>
      </div>
    );
  }

  return (
    <iframe
      title="Soil Health Report"
      srcDoc={html}
      style={{ border: 'none', width: '100vw', height: '100vh', display: 'block' }}
    />
  );
}
