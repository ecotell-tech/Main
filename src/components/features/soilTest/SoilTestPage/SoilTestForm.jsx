import { useState, useEffect } from 'react';
import QRCode       from 'qrcode';
import Button        from '@common/Button/Button';
import { useToast }  from '@hooks/useToast';
import FORM_OPTIONS  from '@data/config/formOptions.json';
import { orderSoilTest, getSoilTestConfig } from '@services/soilTestService';

// Marathi is the default report language; English and Hindi are the alternatives.
const LANGUAGES  = [
  { value: 'mr', label: 'मराठी' },
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
];
const AREA_UNITS = [
  { value: 'acre',    label: 'Acre' },
  { value: 'hectare', label: 'Hectare' },
  { value: 'guntha',  label: 'Guntha' },
];

/* India bounding box from the MySoil Partner API spec */
const LAT_RANGE = [6, 38];
const LNG_RANGE = [68, 98];

// TEMPORARY: sample values (from the MySoil spec's example order) so the form
// can be tried quickly. Replace with empty strings before going live.
const INITIAL = {
  farmerName: 'Suresh Jadhav', mobile: '9876543210',
  district: 'Pune', taluka: 'Baramati', village: 'Malegaon Bk.', surveyNumber: '142/2',
  latitude: '18.151648', longitude: '74.577042',
  areaValue: '2.5', areaUnit: 'acre',
  crop: 'Soybean', language: 'mr',
  consent: false,
};

/* Payment config — set in .env.local. The defaults are PLACEHOLDERS: replace the UPI id / payee
   with the real ones before taking money. The amount is NOT here: it comes from the server
   (Settings > API Configuration > Soil test base amount). */
const UPI_ID    = import.meta.env.VITE_UPI_ID         || 'profitportal@upi';
const UPI_PAYEE = import.meta.env.VITE_UPI_PAYEE_NAME || 'Pruthashakti Kisan Kalyan Mission';

const money = (n) => (n == null ? '—' : `₹${Number(n).toFixed(2)}`);

/** Unique per order, matches MySoil's partnerOrderId pattern, carries no personal data. */
function newOrderId() {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PP-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

/** Build MySoil's ReportRequest — empty optional fields are left out (null is rejected). */
function buildOrder(f, orderId, paymentReference) {
  const loc = { latitude: Number(f.latitude), longitude: Number(f.longitude) };
  if (f.district.trim())     loc.district     = f.district.trim();
  if (f.taluka.trim())       loc.taluka       = f.taluka.trim();
  if (f.village.trim())      loc.village      = f.village.trim();
  if (f.surveyNumber.trim()) loc.surveyNumber = f.surveyNumber.trim();

  const order = { partnerOrderId: orderId, language: f.language, location: loc, consent: { farmerConsent: true } };
  if (paymentReference)   order.paymentReference = paymentReference;
  if (f.crop)             order.crop = f.crop;
  if (f.areaValue !== '') order.area = { value: Number(f.areaValue), unit: f.areaUnit };
  const farmer = {};
  if (f.farmerName.trim()) farmer.name   = f.farmerName.trim();
  if (f.mobile)            farmer.mobile = f.mobile;
  if (Object.keys(farmer).length) order.farmer = farmer;
  return order;
}

function validate(f) {
  const e = {};
  if (!f.farmerName.trim()) e.farmerName = 'Farmer name is required.';
  if (!/^\d{10}$/.test(f.mobile)) e.mobile = 'Enter a 10-digit mobile number (no country code).';

  const lat = Number(f.latitude);
  const lng = Number(f.longitude);
  const swapped =
    lat >= LNG_RANGE[0] && lat <= LNG_RANGE[1] && lng >= LAT_RANGE[0] && lng <= LAT_RANGE[1];
  if (f.latitude === '' || Number.isNaN(lat)) e.latitude = 'Latitude is required.';
  else if (swapped) e.latitude = 'Latitude and longitude look swapped.';
  else if (lat < LAT_RANGE[0] || lat > LAT_RANGE[1]) e.latitude = `Latitude must be between ${LAT_RANGE[0]} and ${LAT_RANGE[1]}.`;
  if (f.longitude === '' || Number.isNaN(lng)) e.longitude = 'Longitude is required.';
  else if (!swapped && (lng < LNG_RANGE[0] || lng > LNG_RANGE[1])) e.longitude = `Longitude must be between ${LNG_RANGE[0]} and ${LNG_RANGE[1]}.`;

  if (f.areaValue !== '' && !(Number(f.areaValue) > 0 && Number(f.areaValue) <= 1000000)) {
    e.areaValue = 'Area must be greater than 0.';
  }
  if (!f.consent) e.consent = 'Farmer consent is required to continue.';
  return e;
}

/* ─────────────────────────── UI building blocks ─────────────────────────── */

const STEPS = [
  { id: 'form',    label: 'Details',      icon: 'fa-clipboard-list' },
  { id: 'payment', label: 'Payment',      icon: 'fa-credit-card' },
  { id: 'done',    label: 'Confirmation', icon: 'fa-circle-check' },
];

function Stepper({ step }) {
  const cur = STEPS.findIndex((s) => s.id === step);
  return (
    <ol className="flex items-center w-full max-w-xl" aria-label="Progress">
      {STEPS.map((s, i) => {
        const state = i < cur || (i === cur && step === 'done') ? 'done' : i === cur ? 'current' : 'todo';
        return (
          <li key={s.id} className={`flex items-center ${i < STEPS.length - 1 ? 'flex-1' : ''}`} aria-current={state === 'current' ? 'step' : undefined}>
            <div className="flex items-center gap-2.5">
              <span className={`w-8 h-8 rounded-full flex items-center justify-center text-xs shrink-0 transition-colors
                ${state === 'done' ? 'bg-primary text-primary-foreground'
                : state === 'current' ? 'border-2 border-primary text-primary bg-primary/10'
                : 'border border-border text-muted-foreground bg-card'}`}>
                <i className={`fas ${state === 'done' ? 'fa-check' : s.icon}`} aria-hidden="true" />
              </span>
              <span className={`text-sm font-semibold hidden sm:block ${state === 'todo' ? 'text-muted-foreground' : 'text-foreground'}`}>{s.label}</span>
            </div>
            {i < STEPS.length - 1 && <span className={`flex-1 h-px mx-3 sm:mx-4 ${i < cur ? 'bg-primary' : 'bg-border'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

function Section({ n, title, desc, children }) {
  return (
    <section className="p-5 sm:p-6">
      <div className="flex items-start gap-3 mb-5">
        <span className="w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">{n}</span>
        <div>
          <h2 className="text-sm font-bold text-foreground font-heading leading-tight">{title}</h2>
          {desc && <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({ label, required, hint, error, id, className = '', children }) {
  return (
    <div className={className}>
      <label className="block text-xs font-semibold mb-1.5 text-foreground" htmlFor={id}>
        {label}{required && <span className="text-destructive ml-0.5">*</span>}
      </label>
      {children}
      {error ? <p className="text-destructive text-xs mt-1.5" role="alert">{error}</p>
             : hint && <p className="text-xs text-muted-foreground mt-1.5">{hint}</p>}
    </div>
  );
}

const addonCls = 'px-3 flex items-center text-xs font-medium text-muted-foreground bg-muted/50 select-none';

/** Text input with optional prefix / suffix addons — one consistent control for the whole form. */
function TextInput({ invalid, prefix, suffix, ...props }) {
  return (
    <div className={`flex items-stretch rounded-lg border bg-card overflow-hidden transition-shadow focus-within:ring-2
      ${invalid ? 'border-destructive focus-within:ring-destructive/30' : 'border-input focus-within:ring-ring'}`}>
      {prefix && <span className={`${addonCls} border-r border-input`}>{prefix}</span>}
      <input {...props} aria-invalid={invalid || undefined}
        className="flex-1 min-w-0 h-10 px-3 text-sm bg-transparent outline-none placeholder:text-muted-foreground/60" />
      {suffix && <span className={`${addonCls} border-l border-input`}>{suffix}</span>}
    </div>
  );
}

function SelectInput({ children, ...props }) {
  return (
    <div className="relative">
      <select {...props}
        className="w-full h-10 pl-3 pr-9 text-sm rounded-lg border border-input bg-card appearance-none outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {children}
      </select>
      <i className="fas fa-chevron-down text-[0.6rem] text-muted-foreground absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
    </div>
  );
}

function Segmented({ options, value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg border border-input bg-muted/40 p-1 gap-1 h-10">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={active} onClick={() => onChange(o.value)}
            className={`flex-1 rounded-md text-xs font-semibold transition-colors
              ${active ? 'bg-card text-primary shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:text-foreground'}`}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Live summary of the order — stays visible on every step. */
function OrderSummary({ form, orderId, amount }) {
  const place = [form.village, form.taluka, form.district].filter(Boolean).join(', ');
  const lang = LANGUAGES.find((l) => l.value === form.language)?.label;
  const rows = [
    ['Farmer',   form.farmerName && `${form.farmerName}${form.mobile ? ` · ${form.mobile}` : ''}`],
    ['Location', place],
    ['GPS',      form.latitude && form.longitude && `${form.latitude}, ${form.longitude}`],
    ['Crop',     form.crop || 'General advice'],
    ['Area',     form.areaValue && `${form.areaValue} ${form.areaUnit}`],
    ['Language', lang],
  ].filter(([, v]) => v);

  return (
    <aside className="rounded-xl border border-border bg-card shadow-sm overflow-hidden lg:sticky lg:top-4 self-start">
      <div className="px-5 py-3.5 bg-muted/40 border-b border-border flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-foreground font-heading">Order summary</h2>
        <span className="text-[0.65rem] font-mono text-muted-foreground truncate" title={orderId}>{orderId}</span>
      </div>
      <dl className="px-5 py-4 space-y-2.5 text-sm">
        {rows.length === 0 && <p className="text-xs text-muted-foreground">Details appear here as you fill the form.</p>}
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[5.5rem_1fr] gap-3">
            <dt className="text-xs text-muted-foreground pt-0.5">{k}</dt>
            <dd className="font-medium text-foreground break-words min-w-0">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="px-5 py-4 border-t border-border flex items-baseline justify-between">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Amount</span>
        <span className="text-2xl font-extrabold text-foreground font-heading">{money(amount)}</span>
      </div>
      <ul className="px-5 py-4 border-t border-border bg-muted/20 space-y-2 text-xs text-muted-foreground">
        {['12 soil parameters with ICAR bands', 'Fertiliser recommendation in your language', 'Printable soil health card (PDF)'].map((t) => (
          <li key={t} className="flex gap-2"><i className="fas fa-check text-primary mt-0.5" aria-hidden="true" />{t}</li>
        ))}
        <li className="flex gap-2 pt-1 text-[0.7rem]"><i className="fas fa-satellite text-primary mt-0.5" aria-hidden="true" />Satellite-based estimates · usually ready in about 20 minutes</li>
      </ul>
    </aside>
  );
}

function PageShell({ onClose, step, title, subtitle, children, aside }) {
  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <nav className="text-xs text-muted-foreground mb-2 flex items-center gap-2" aria-label="Breadcrumb">
          <button type="button" onClick={onClose} className="hover:text-foreground">My Soil Test</button>
          <i className="fas fa-chevron-right text-[0.5rem]" aria-hidden="true" />
          <span className="text-foreground font-medium">New soil test</span>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-extrabold text-foreground font-heading">{title}</h1>
            <p className="text-sm text-muted-foreground mt-0.5">{subtitle}</p>
          </div>
          <Stepper step={step} />
        </div>
      </div>
      <div className={aside ? 'grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] items-start' : ''}>
        <div className="min-w-0">{children}</div>
        {aside}
      </div>
    </div>
  );
}

/** Shown after MySoil acknowledges the order. One button only — closing it returns to the list. */
function OrderPlacedDialog({ rows, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog" aria-modal="true" aria-labelledby="order-placed-title">
      <div className="w-full max-w-md rounded-2xl bg-card shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="px-6 pt-7 pb-5 text-center bg-primary/5 border-b border-border">
          <span className="w-14 h-14 rounded-full bg-primary text-primary-foreground flex items-center justify-center mx-auto mb-3">
            <i className="fas fa-check text-xl" aria-hidden="true" />
          </span>
          <h2 id="order-placed-title" className="text-lg font-extrabold text-foreground font-heading">Order placed</h2>
          <p className="text-sm text-muted-foreground mt-1">MySoil has acknowledged your soil test request. The details will be shared soon.</p>
        </div>
        <dl className="divide-y divide-border max-h-[40vh] overflow-y-auto">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-6 px-6 py-2.5 text-sm">
              <dt className="text-muted-foreground shrink-0">{k}</dt>
              <dd className="font-semibold text-foreground text-right break-all">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="px-6 py-4 bg-muted/30 border-t border-border">
          <Button type="button" variant="primary" className="w-full" onClick={onClose} autoFocus>Close</Button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────── The form ─────────────────────────────── */

export default function SoilTestForm({ onClose }) {
  const { showToast } = useToast();
  const [form, setForm]       = useState(INITIAL);
  const [errors, setErrors]   = useState({});
  const [locating, setLocating] = useState(false);
  const [locStatus, setLocStatus] = useState(null); // 'captured' | null
  const [step, setStep]       = useState('form');     // 'form' | 'payment'
  const [orderId, setOrderId] = useState(newOrderId);
  const [utr, setUtr]         = useState('');
  const [utrError, setUtrError] = useState('');
  const [submitting, setSubmitting] = useState(null);   // 'skip' | 'next' | null
  const [submitError, setSubmitError] = useState('');
  const [ack, setAck]         = useState(null);         // MySoil's accepted response — set => dialog is open
  const [placedAt, setPlacedAt] = useState(null);
  const [qrUrl, setQrUrl]     = useState('');
  const [copied, setCopied]   = useState(false);
  const [amount, setAmount]   = useState(null);         // INR, from Settings > API Configuration
  const [amountError, setAmountError] = useState('');

  // Read the current price every time the form opens, so a change in Settings shows up immediately.
  useEffect(() => {
    let cancelled = false;
    getSoilTestConfig()
      .then((cfg) => { if (!cancelled) setAmount(Number(cfg.amount)); })
      .catch((err) => { if (!cancelled) setAmountError(err.message || 'Could not load the soil test price.'); });
    return () => { cancelled = true; };
  }, []);

  // Standard UPI deep link — any UPI app can scan it.
  const upiLink = amount == null ? '' : `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent(UPI_PAYEE)}`
    + `&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Soil test ${orderId}`)}`;

  useEffect(() => {
    if (step !== 'payment' || !upiLink) return;
    QRCode.toDataURL(upiLink, { width: 224, margin: 1 }).then(setQrUrl).catch(() => setQrUrl(''));
  }, [step, upiLink]);

  function set(name, value) {
    setForm((p) => ({ ...p, [name]: value }));
    if (errors[name]) setErrors((p) => ({ ...p, [name]: undefined }));
  }
  const bind = (name) => ({ id: `soil-${name}`, value: form[name], onChange: (e) => set(name, e.target.value) });

  function captureLocation() {
    if (!navigator.geolocation) {
      showToast('Location is not supported on this device. Type the coordinates instead.', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // Send exactly as captured — no rounding.
        setForm((p) => ({ ...p, latitude: String(coords.latitude), longitude: String(coords.longitude) }));
        setErrors((p) => ({ ...p, latitude: undefined, longitude: undefined }));
        setLocStatus('captured');
        setLocating(false);
      },
      () => {
        setLocating(false);
        showToast('Could not get your location. Turn GPS on or type the coordinates.', 'error');
      },
      { enableHighAccuracy: true, timeout: 20000 },
    );
  }

  function handleSubmit(e) {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) {
      showToast('Please fix the highlighted fields.', 'error');
      return;
    }
    if (amount == null) {
      showToast(amountError || 'Still loading the soil test price — please try again in a moment.', 'error');
      return;
    }
    setStep('payment');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleReset() {
    setForm(INITIAL);
    setErrors({});
    setLocStatus(null);
  }

  async function submitOrder(mode) {
    let paymentReference;
    if (mode === 'next') {
      const ref = utr.trim();
      if (!ref) { setUtrError('Enter the UPI transaction / UTR number, or use Skip.'); return; }
      paymentReference = ref;
    }
    setUtrError('');
    setSubmitError('');
    setSubmitting(mode);
    try {
      const res = await orderSoilTest(buildOrder(form, orderId, paymentReference));
      if (res.ok) {
        setAck(res.data);                // opens the "Order placed" dialog
        setPlacedAt(new Date());
      } else {
        const msg = res.data?.error?.message || res.raw || `MySoil rejected the request (${res.statusCode}).`;
        const details = (res.data?.error?.details ?? []).map((d) => `${d.field}: ${d.issue}`).join(', ');
        setSubmitError(details ? `${msg} (${details})` : msg);
      }
    } catch (err) {
      setSubmitError(err.message || 'Could not submit the request. Please try again.');
    } finally {
      setSubmitting(null);
    }
  }

  async function copyUpi() {
    try {
      await navigator.clipboard.writeText(UPI_ID);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { showToast('Could not copy. Select the UPI ID and copy it manually.', 'error'); }
  }

  /* ───── Step 2 — payment ───── */
  if (step === 'payment') {
    const busy = !!submitting || !!ack;
    const dialogRows = [
      ['Order number', orderId],
      ['Report ID', ack?.reportId],
      ['Status', ack?.status],
      ['Farmer', form.farmerName],
      ['Crop', form.crop || 'General advice'],
      ['Location', [form.village, form.taluka, form.district].filter(Boolean).join(', ')],
      ['Amount', money(amount)],
      ['Placed at', placedAt && placedAt.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })],
    ].filter(([, v]) => v);
    return (
      <PageShell onClose={onClose} step={ack ? 'done' : 'payment'} title="Payment" subtitle="Pay by UPI, enter the transaction number, then continue."
        aside={<OrderSummary form={form} orderId={orderId} amount={amount} />}>
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-[auto_1fr] items-start">
            <div className="mx-auto md:mx-0">
              <div className="w-52 h-52 rounded-xl border border-border bg-white flex items-center justify-center p-2">
                {qrUrl
                  ? <img src={qrUrl} alt={`UPI QR code to pay ${money(amount)}`} className="w-full h-full" />
                  : <i className="fas fa-spinner fa-spin text-muted-foreground" aria-hidden="true" />}
              </div>
              <p className="text-[0.7rem] text-muted-foreground text-center mt-2">Scan with GPay, PhonePe, Paytm…</p>
            </div>

            <div className="space-y-5 min-w-0">
              <div>
                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Amount to pay</div>
                <div className="text-3xl font-extrabold text-foreground font-heading mt-0.5">{money(amount)}</div>
              </div>

              <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[0.65rem] font-semibold text-muted-foreground uppercase tracking-wide">UPI ID</div>
                  <div className="text-sm font-semibold text-foreground truncate">{UPI_ID}</div>
                </div>
                <button type="button" onClick={copyUpi} className="text-xs font-semibold text-primary hover:underline shrink-0">
                  <i className={`fas ${copied ? 'fa-check' : 'fa-copy'} mr-1.5`} aria-hidden="true" />{copied ? 'Copied' : 'Copy'}
                </button>
              </div>

              <Field label="UPI transaction / UTR number" id="soil-utr" error={utrError} hint="Enter it after paying, then press Place order.">
                <TextInput id="soil-utr" type="text" maxLength={64} value={utr} invalid={!!utrError}
                  onChange={(e) => { setUtr(e.target.value); setUtrError(''); }} placeholder="e.g. 412345678901" />
              </Field>
            </div>
          </div>

          {submitError && (
            <div role="alert" className="mx-5 sm:mx-6 mb-5 rounded-lg bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
              <i className="fas fa-circle-exclamation mr-2" aria-hidden="true" />{submitError}
              <button type="button" onClick={onClose} className="block mt-1.5 text-xs font-semibold underline">View this order in the list</button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-muted/30 border-t border-border">
            <Button type="button" variant="ghost" onClick={() => setStep('form')} disabled={busy}>
              <i className="fas fa-arrow-left mr-2" aria-hidden="true" />Edit details
            </Button>
            <div className="flex gap-3">
              <Button type="button" variant="outline" onClick={() => submitOrder('skip')} disabled={busy}>
                {submitting === 'skip' && <i className="fas fa-spinner fa-spin mr-2" aria-hidden="true" />}Skip
              </Button>
              <Button type="button" variant="primary" onClick={() => submitOrder('next')} disabled={busy}>
                {submitting === 'next' ? <i className="fas fa-spinner fa-spin mr-2" aria-hidden="true" /> : <i className="fas fa-circle-check mr-2" aria-hidden="true" />}
                Place order
              </Button>
            </div>
          </div>
        </div>
        {ack && <OrderPlacedDialog rows={dialogRows} onClose={onClose} />}
      </PageShell>
    );
  }

  /* ───── Step 1 — details ───── */
  return (
    <PageShell onClose={onClose} step="form" title="New soil test"
      subtitle="Satellite-based soil health card and fertiliser advice for a farmer's field — no digging, no lab."
      aside={<OrderSummary form={form} orderId={orderId} amount={amount} />}>
      <form onSubmit={handleSubmit} noValidate className="rounded-xl border border-border bg-card shadow-sm divide-y divide-border overflow-hidden">

        <Section n={1} title="Farmer" desc="The person the soil health card is issued for.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" required id="soil-farmerName" error={errors.farmerName}>
              <TextInput type="text" maxLength={160} placeholder="e.g. Suresh Jadhav" invalid={!!errors.farmerName} {...bind('farmerName')} />
            </Field>
            <Field label="Mobile number" required id="soil-mobile" error={errors.mobile}>
              <TextInput type="tel" inputMode="numeric" maxLength={10} placeholder="10-digit number" prefix="+91" invalid={!!errors.mobile}
                {...bind('mobile')} onChange={(e) => set('mobile', e.target.value.replace(/\D/g, ''))} />
            </Field>
          </div>
        </Section>

        <Section n={2} title="Field location" desc="Stand in the middle of the field and tap, or type the coordinates exactly as captured.">
          <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" onClick={captureLocation} disabled={locating}>
                <i className={`fas ${locating ? 'fa-spinner fa-spin' : 'fa-location-crosshairs'} mr-2`} aria-hidden="true" />
                {locating ? 'Getting location…' : 'Use my location'}
              </Button>
              {locStatus === 'captured'
                ? <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary"><i className="fas fa-circle-check" aria-hidden="true" />Captured from GPS — turn GPS on for best accuracy</span>
                : <span className="text-xs text-muted-foreground">or enter the coordinates below</span>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Latitude" required id="soil-latitude" error={errors.latitude} hint="Do not round — e.g. 18.151648">
                <TextInput type="number" step="any" inputMode="decimal" placeholder="18.151648" suffix="°N" invalid={!!errors.latitude} {...bind('latitude')} />
              </Field>
              <Field label="Longitude" required id="soil-longitude" error={errors.longitude} hint="Do not round — e.g. 74.577042">
                <TextInput type="number" step="any" inputMode="decimal" placeholder="74.577042" suffix="°E" invalid={!!errors.longitude} {...bind('longitude')} />
              </Field>
            </div>
          </div>
        </Section>

        <Section n={3} title="Field details" desc="Optional, but helps identify the field on the card.">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="District" id="soil-district"><TextInput type="text" maxLength={120} placeholder="Pune" {...bind('district')} /></Field>
            <Field label="Taluka" id="soil-taluka"><TextInput type="text" maxLength={120} placeholder="Baramati" {...bind('taluka')} /></Field>
            <Field label="Village" id="soil-village"><TextInput type="text" maxLength={120} placeholder="Malegaon Bk." {...bind('village')} /></Field>

            <Field label="Gat / Survey number" id="soil-surveyNumber"><TextInput type="text" maxLength={60} placeholder="142/2" {...bind('surveyNumber')} /></Field>
            <Field label="Area" id="soil-areaValue" error={errors.areaValue}>
              <TextInput type="number" step="any" min="0" inputMode="decimal" placeholder="2.5" invalid={!!errors.areaValue} {...bind('areaValue')} />
            </Field>
            <Field label="Unit" id="soil-areaUnit">
              <Segmented label="Area unit" options={AREA_UNITS} value={form.areaUnit} onChange={(v) => set('areaUnit', v)} />
            </Field>
          </div>
        </Section>

        <Section n={4} title="Crop & report" desc="The crop decides the fertiliser recommendation; leave it empty for general advice.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Crop" id="soil-crop">
              <SelectInput {...bind('crop')}>
                <option value="">General advice (no crop)</option>
                {FORM_OPTIONS.crops.map((c) => <option key={c} value={c}>{c}</option>)}
              </SelectInput>
            </Field>
            <Field label="Report language">
              <Segmented label="Report language" options={LANGUAGES} value={form.language} onChange={(v) => set('language', v)} />
            </Field>
          </div>
        </Section>

        <section className="p-5 sm:p-6">
          <label className={`flex items-start gap-3 rounded-lg border p-4 cursor-pointer transition-colors
            ${errors.consent ? 'border-destructive bg-destructive/5' : form.consent ? 'border-primary/40 bg-primary/5' : 'border-border bg-muted/20 hover:bg-muted/40'}`}>
            <input type="checkbox" checked={form.consent} onChange={(e) => set('consent', e.target.checked)} className="mt-0.5 w-4 h-4 accent-[hsl(var(--primary))]" />
            <span className="text-xs leading-relaxed text-foreground">
              <b className="block text-sm mb-0.5">Farmer consent</b>
              I am recording this information and location with the farmer's consent. The farmer has been told that the field location and
              details are shared with MySoil to produce the report.
            </span>
          </label>
          {errors.consent && <p className="text-destructive text-xs mt-2" role="alert">{errors.consent}</p>}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-muted/30">
          <Button type="button" variant="ghost" onClick={handleReset}><i className="fas fa-rotate-left mr-2" aria-hidden="true" />Reset</Button>
          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary">Continue to payment<i className="fas fa-arrow-right ml-2" aria-hidden="true" /></Button>
          </div>
        </div>
      </form>
    </PageShell>
  );
}
