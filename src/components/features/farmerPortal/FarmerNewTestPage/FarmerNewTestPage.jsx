import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '@common/Button/Button';
import { useToast } from '@hooks/useToast';
import { useFarmerAuth } from '@context/FarmerAuthContext';
import FORM_OPTIONS from '@data/config/formOptions.json';
import { createFarmerRazorpayOrder, orderSoilTestAsFarmer, getFarmerSoilTestConfig } from '@services/farmerPortalService';

const LANGUAGES = [
  { value: 'mr', label: 'मराठी' },
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
];
const LAT_RANGE = [6, 38];
const LNG_RANGE = [68, 98];
const money = (n) => (n == null ? '—' : `₹${Number(n).toFixed(2)}`);

function newOrderId() {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PP-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

/** Same module-level script cache pattern as SoilTestForm.jsx's loadRazorpayCheckout. */
let razorpayScriptPromise = null;
function loadRazorpayCheckout() {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve();
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve();
      script.onerror = () => { razorpayScriptPromise = null; reject(new Error('Could not load the payment gateway. Check your connection and try again.')); };
      document.body.appendChild(script);
    });
  }
  return razorpayScriptPromise;
}

const inputCls = 'w-full h-11 px-3 rounded-xl border border-input bg-card text-sm focus:outline-none focus:ring-2 focus:ring-ring';

export default function FarmerNewTestPage() {
  const { currentFarmer } = useFarmerAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState('form'); // 'form' | 'payment'
  const [orderId] = useState(newOrderId);
  const [form, setForm] = useState({ latitude: '', longitude: '', crop: '', language: 'mr', consent: false });
  const [errors, setErrors] = useState({});
  const [locating, setLocating] = useState(false);
  const [amount, setAmount] = useState(null);
  const [paying, setPaying] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [ack, setAck] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getFarmerSoilTestConfig()
      .then((cfg) => { if (!cancelled) setAmount(Number(cfg.amount)); })
      .catch(() => { if (!cancelled) showToast('Could not load the soil test price.', 'error'); });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function captureLocation() {
    if (!navigator.geolocation) { showToast('Location is not supported on this device. Type the coordinates instead.', 'error'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setForm((p) => ({ ...p, latitude: String(coords.latitude), longitude: String(coords.longitude) }));
        setErrors((p) => ({ ...p, latitude: undefined, longitude: undefined }));
        setLocating(false);
      },
      () => { setLocating(false); showToast('Could not get your location. Turn GPS on or type the coordinates.', 'error'); },
      { enableHighAccuracy: true, timeout: 20000 },
    );
  }

  function validate() {
    const e = {};
    const lat = Number(form.latitude), lng = Number(form.longitude);
    if (form.latitude === '' || Number.isNaN(lat)) e.latitude = 'Latitude is required.';
    else if (lat < LAT_RANGE[0] || lat > LAT_RANGE[1]) e.latitude = `Must be between ${LAT_RANGE[0]} and ${LAT_RANGE[1]}.`;
    if (form.longitude === '' || Number.isNaN(lng)) e.longitude = 'Longitude is required.';
    else if (lng < LNG_RANGE[0] || lng > LNG_RANGE[1]) e.longitude = `Must be between ${LNG_RANGE[0]} and ${LNG_RANGE[1]}.`;
    if (!form.consent) e.consent = 'Consent is required to continue.';
    return e;
  }

  function handleSubmit(e) {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) { showToast('Please fix the highlighted fields.', 'error'); return; }
    if (amount == null) { showToast('Still loading the price — please try again in a moment.', 'error'); return; }
    setStep('payment');
  }

  function buildOrder(razorpay) {
    const order = {
      partnerOrderId: orderId,
      language: form.language,
      location: { latitude: Number(form.latitude), longitude: Number(form.longitude) },
      consent: { farmerConsent: true },
    };
    if (form.crop) order.crop = form.crop;
    if (razorpay) {
      order.razorpayOrderId = razorpay.orderId;
      order.razorpayPaymentId = razorpay.paymentId;
      order.razorpaySignature = razorpay.signature;
    }
    return order;
  }

  async function submitOrder(razorpay) {
    setSubmitError('');
    try {
      const res = await orderSoilTestAsFarmer(buildOrder(razorpay));
      if (res.ok) setAck(res.data);
      else setSubmitError(res.data?.error?.message || res.raw || 'The order could not be placed.');
    } catch (err) {
      setSubmitError(err.message || 'Could not submit the request. Please try again.');
    } finally {
      setPaying(false);
    }
  }

  async function payNow() {
    setSubmitError('');
    setPaying(true);
    try {
      await loadRazorpayCheckout();
      const { razorpayOrderId, amount: payAmount, currency, keyId } = await createFarmerRazorpayOrder();
      const rzp = new window.Razorpay({
        key: keyId, order_id: razorpayOrderId, amount: Math.round(payAmount * 100), currency,
        name: 'Pruthashakti Kisan Kalyan Mission', description: `Soil test ${orderId}`,
        prefill: { name: currentFarmer?.name, contact: currentFarmer?.mobile },
        theme: { color: '#16a34a' },
        handler(response) {
          submitOrder({ orderId: response.razorpay_order_id, paymentId: response.razorpay_payment_id, signature: response.razorpay_signature });
        },
        modal: { ondismiss() { setPaying(false); } },
      });
      rzp.on('payment.failed', (resp) => { setSubmitError(resp.error?.description || 'Payment failed. Please try again.'); setPaying(false); });
      rzp.open();
    } catch (err) {
      setSubmitError(err.message || 'Could not start the payment. Please try again.');
      setPaying(false);
    }
  }

  if (ack) {
    return (
      <div className="max-w-sm mx-auto flex flex-col items-center justify-center py-16 px-4">
        <div className="w-full bg-card rounded-2xl shadow-xl p-6 text-center space-y-4">
          <span className="w-14 h-14 rounded-full bg-primary text-primary-foreground flex items-center justify-center mx-auto">
            <i className="fas fa-check text-xl" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-extrabold text-foreground font-heading">Order placed</h1>
            <p className="text-sm text-muted-foreground mt-1">Your soil test has been booked — usually ready in about 20 minutes.</p>
          </div>
          <Button variant="primary" className="w-full" onClick={() => navigate('/farmer')}>Back to my soil tests</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto space-y-4">
      {step === 'payment' && (
        <button onClick={() => setStep('form')} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <i className="fas fa-arrow-left" aria-hidden="true" />Edit details
        </button>
      )}
      <h1 className="text-lg font-bold text-foreground font-heading">{step === 'payment' ? 'Payment' : 'New soil test'}</h1>

      <div>
        {step === 'form' ? (
          <form onSubmit={handleSubmit} noValidate className="rounded-2xl border border-border bg-card shadow-sm divide-y divide-border overflow-hidden">
            <div className="p-5 space-y-4">
              <div>
                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Field location</div>
                <Button type="button" variant="outline" onClick={captureLocation} disabled={locating} className="w-full">
                  <i className={`fas ${locating ? 'fa-spinner fa-spin' : 'fa-location-crosshairs'} mr-2`} aria-hidden="true" />
                  {locating ? 'Getting location…' : 'Use my current location'}
                </Button>
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div>
                    <input type="number" step="any" inputMode="decimal" placeholder="Latitude" value={form.latitude}
                      onChange={(e) => setForm((p) => ({ ...p, latitude: e.target.value }))}
                      className={`${inputCls} ${errors.latitude ? 'border-destructive' : ''}`} />
                    {errors.latitude && <p className="text-destructive text-xs mt-1">{errors.latitude}</p>}
                  </div>
                  <div>
                    <input type="number" step="any" inputMode="decimal" placeholder="Longitude" value={form.longitude}
                      onChange={(e) => setForm((p) => ({ ...p, longitude: e.target.value }))}
                      className={`${inputCls} ${errors.longitude ? 'border-destructive' : ''}`} />
                    {errors.longitude && <p className="text-destructive text-xs mt-1">{errors.longitude}</p>}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5 text-foreground">Crop</label>
                <select value={form.crop} onChange={(e) => setForm((p) => ({ ...p, crop: e.target.value }))} className={inputCls}>
                  <option value="">General advice (no crop)</option>
                  {FORM_OPTIONS.crops.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5 text-foreground">Report language</label>
                <div className="flex rounded-xl border border-input bg-muted/40 p-1 gap-1">
                  {LANGUAGES.map((l) => (
                    <button key={l.value} type="button" onClick={() => setForm((p) => ({ ...p, language: l.value }))}
                      className={`flex-1 h-9 rounded-lg text-xs font-semibold ${form.language === l.value ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'}`}>
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer ${errors.consent ? 'border-destructive bg-destructive/5' : 'border-border bg-muted/20'}`}>
                <input type="checkbox" checked={form.consent} onChange={(e) => setForm((p) => ({ ...p, consent: e.target.checked }))} className="mt-0.5 w-4 h-4 accent-[hsl(var(--primary))]" />
                <span className="text-xs leading-relaxed text-foreground">I consent to my field location and details being shared with MySoil to produce this report.</span>
              </label>
              {errors.consent && <p className="text-destructive text-xs" role="alert">{errors.consent}</p>}
            </div>
            <div className="p-5 bg-muted/30 flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Price</span>
              <span className="text-xl font-extrabold text-foreground">{money(amount)}</span>
            </div>
            <div className="p-5">
              <Button type="submit" variant="primary" className="w-full">Continue to payment<i className="fas fa-arrow-right ml-2" aria-hidden="true" /></Button>
            </div>
          </form>
        ) : (
          <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
            <div className="p-6 flex flex-col items-center text-center gap-4">
              <span className="w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <i className="fas fa-shield-halved text-2xl" aria-hidden="true" />
              </span>
              <div>
                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Amount to pay</div>
                <div className="text-3xl font-extrabold text-foreground mt-0.5">{money(amount)}</div>
              </div>
              <Button type="button" variant="primary" onClick={payNow} disabled={paying} className="w-full">
                {paying ? <><i className="fas fa-spinner fa-spin mr-2" aria-hidden="true" />Processing…</> : <><i className="fas fa-lock mr-2" aria-hidden="true" />Pay {money(amount)} now</>}
              </Button>
            </div>
            {submitError && (
              <div role="alert" className="mx-5 mb-5 rounded-lg bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
                <i className="fas fa-circle-exclamation mr-2" aria-hidden="true" />{submitError}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
