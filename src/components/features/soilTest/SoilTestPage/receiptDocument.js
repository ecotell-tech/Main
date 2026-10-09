/**
 * Builds the payment receipt / invoice for one soil test order.
 *
 * Same approach as the soil health card (reportDocument.js): a self-contained one-page A4 HTML
 * document opened in a new tab and sent to the browser's print dialog ("Save as PDF"), so any
 * Devanagari in farmer / village names prints correctly. Everything is HTML-escaped and the page
 * carries a strict CSP.
 *
 * The UTR is exactly what the operator typed at the payment step — nothing verifies it against a
 * bank — and the receipt says so instead of claiming the payment was confirmed.
 */
import { APP_CONFIG } from '@constants/appConfig';
import { loadLogoDataUrl } from './reportDocument';

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const dash = (v) => (v === undefined || v === null || v === '' ? '—' : esc(v));

const COMPANY = `${APP_CONFIG.brand.name} ${APP_CONFIG.brand.tagline}`.trim(); // "Pruthashakti Kisan Kalyan Mission"
const UPI_ID    = import.meta.env.VITE_UPI_ID         || 'profitportal@upi';
const UPI_PAYEE = import.meta.env.VITE_UPI_PAYEE_NAME || COMPANY;

/** The API sends naive UTC timestamps; mark them as UTC so they print in local time. */
function when(iso) {
  if (!iso) return '—';
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? '—'
    : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const inr = (n) => `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/* ── amount in words (Indian numbering) ── */
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const below100 = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const below1000 = (n) => `${n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ' ' : ''}` : ''}${below100(n % 100)}`;

function rupeesInWords(amount) {
  const rupees = Math.floor(amount);
  const paise = Math.round((amount - rupees) * 100);
  const parts = [];
  const crore = Math.floor(rupees / 10000000);
  const lakh = Math.floor((rupees % 10000000) / 100000);
  const thousand = Math.floor((rupees % 100000) / 1000);
  const rest = rupees % 1000;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (rest) parts.push(below1000(rest));
  const r = parts.length ? parts.join(' ') : 'Zero';
  return `Rupees ${r}${paise ? ` and ${below100(paise)} Paise` : ''} Only`;
}

const EMBLEM = `<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#fff"/>
  <path d="M24 29V16" stroke="#15803d" stroke-width="3" stroke-linecap="round"/>
  <path d="M24 21c0-5.2 4-8.5 9.5-8.5 0 5.2-4 8.5-9.5 8.5z" fill="#16a34a"/><path d="M24 25c0-4.2-3-6.8-7.8-6.8 0 4.2 3 6.8 7.8 6.8z" fill="#4ade80"/>
  <rect x="9" y="31" width="30" height="4" rx="2" fill="#b45309"/><rect x="12" y="37" width="24" height="4" rx="2" fill="#78350f"/></svg>`;

/**
 * @param {object} r      GET /soil-test/orders/{id}/receipt
 * @param {{logo?: string|null}} [opts]
 * @returns {string} full HTML document
 */
export function buildReceiptHtml(r, opts = {}) {
  const logo = opts.logo ?? null;
  const hasAmount = r.amount !== null && r.amount !== undefined;
  const hasUtr = !!r.payment_reference;
  const loc = r.location ?? {};
  const place = [loc.village, loc.taluka, loc.district].filter(Boolean).join(', ');
  const purpose = `Satellite-based soil health test — 12 soil parameters and ${r.crop ? `${r.crop} ` : ''}fertiliser recommendation`;
  const cap = r.captured_by ?? {};

  const kv = (rows) => rows.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${dash(v)}</b></div>`).join('');

  const status = hasUtr
    ? { cls: 'ok', title: 'Payment reference recorded', note: 'UPI · UTR entered by the operator. Not verified against the bank statement.' }
    : { cls: 'warn', title: 'Payment not collected', note: 'The order was placed without a payment reference (payment step skipped).' };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Receipt-${esc(r.receipt_no)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Poppins:wght@500;600;700&family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap">
<style>${CSS}</style>
</head>
<body>
  <div class="actions"><button type="button" id="dl">Download PDF</button></div>
  <main class="page">
    <header class="hd">
      <div class="brand">
        <span class="logo">${logo ? `<img src="${esc(logo)}" alt="${esc(COMPANY)}">` : EMBLEM}</span>
        <div>
          <div class="eyebrow">Soil test service</div>
          <h1>Payment Receipt</h1>
          <div class="sub">${esc(COMPANY)}</div>
        </div>
      </div>
      <div class="meta">
        <div><em>Receipt no.</em><b>${esc(r.receipt_no)}</b></div>
        <div><em>Date</em><b>${esc(when(r.issued_at))}</b></div>
        <div><em>Order no.</em><b>${esc(r.order_no)}</b></div>
      </div>
    </header>
    <div class="rule"></div>

    <div class="pc">
      ${r.mode === 'test' ? '<div class="banner">TEST ORDER — placed with a MySoil test key; no real report is generated for this field.</div>' : ''}

      <div class="stat ${status.cls}">
        <div><strong>${esc(status.title)}</strong><span>${esc(status.note)}</span></div>
        <div class="amt">${hasAmount ? esc(inr(r.amount)) : 'Amount not recorded'}</div>
      </div>

      <section class="cols">
        <div class="card">
          <h2>Farmer</h2>
          ${kv([['Name', r.farmer?.name], ['Mobile', r.farmer?.mobile], ['Village / Taluka / District', place],
                ['Gat / Survey no.', loc.survey_number], ['Coordinates', `${loc.latitude}°N, ${loc.longitude}°E`],
                ['Area', r.area ? `${r.area.value} ${r.area.unit}` : '']])}
        </div>
        <div class="card">
          <h2>Order</h2>
          ${kv([['Order no.', r.order_no], ['MySoil report ID', r.report_id], ['Order placed', when(r.issued_at)],
                ['Order status', r.order_status ? r.order_status[0].toUpperCase() + r.order_status.slice(1) : ''],
                ['Crop', r.crop || 'General advice'], ['Report language', { en: 'English', hi: 'Hindi', mr: 'Marathi' }[r.language] || r.language],
                ['Mode', r.mode === 'test' ? 'Test' : 'Live']])}
        </div>
      </section>

      <table class="items">
        <thead><tr><th class="n">#</th><th>Description / purpose</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead>
        <tbody>
          <tr>
            <td class="n">1</td>
            <td><b>${esc(purpose)}</b><div class="d">Soil health card in ${esc({ en: 'English', hi: 'Hindi', mr: 'Marathi' }[r.language] || r.language)}, produced from satellite data by MySoil. Powered by MySoil Test.</div></td>
            <td class="r">1</td>
            <td class="r">${hasAmount ? esc(inr(r.amount)) : '—'}</td>
            <td class="r">${hasAmount ? esc(inr(r.amount)) : '—'}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr class="tot"><td colspan="4" class="r">Total amount (INR)</td><td class="r">${hasAmount ? esc(inr(r.amount)) : '—'}</td></tr>
          ${hasAmount ? `<tr class="words"><td colspan="5"><span>Amount in words</span> ${esc(rupeesInWords(r.amount))}</td></tr>` : ''}
        </tfoot>
      </table>

      <section class="cols">
        <div class="card">
          <h2>Payment details</h2>
          ${kv([['Payment mode', hasUtr ? 'UPI' : 'Not collected'], ['UTR / transaction ID', r.payment_reference],
                ['Paid to', hasUtr ? `${UPI_PAYEE} (${UPI_ID})` : ''], ['Amount', hasAmount ? inr(r.amount) : ''],
                ['Currency', r.currency || 'INR'], ['Verification', hasUtr ? 'Not verified' : '—']])}
        </div>
        <div class="card">
          <h2>Captured by</h2>
          ${kv([['Name', cap.name], ['Employee code', cap.employee_code], ['Role', cap.role], ['Mobile', cap.mobile],
                ['Captured at', when(r.issued_at)], ['Organisation', COMPANY]])}
        </div>
      </section>

      <div class="notes">
        <b>Notes</b>
        <p>This is a computer-generated receipt and does not require a signature. The UTR above is recorded as entered at the time of the order;
        please reconcile it with the bank / UPI statement. Soil values in the report are satellite-based estimates and are advisory.</p>
      </div>
    </div>

    <footer class="foot"><strong>Tested by Pruthashakti Foundation</strong><span>Powered by MySoil Test</span><em>Page 1 / 1</em></footer>
  </main>
  <script>
    (function () {
      var ready = function () { return document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve(); };
      document.getElementById('dl').addEventListener('click', function () { ready().then(function () { window.print(); }); });
      // Opened by "Download": go straight to the print dialog so the user can save the PDF.
      window.addEventListener('load', function () { ready().then(function () { setTimeout(function () { window.print(); }, 350); }); });
    })();
  </script>
</body>
</html>`;
}

const CSS = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  :root { --ink:#0f1f1a; --mute:#5b6b66; --line:#e3e8e5; --deep:#0b2a23; --forest:#14532d; --gold:#d9a441; --paper:#f6f8f7;
          --sans:'Inter','Noto Sans Devanagari','Nirmala UI','Mangal','Segoe UI',system-ui,-apple-system,Arial,sans-serif;
          --head:'Poppins','Noto Sans Devanagari','Nirmala UI','Mangal','Segoe UI',system-ui,sans-serif; }
  html { background:#d9e0dd; }
  body { margin:0; padding:16px 12px 40px; color:var(--ink); font:400 12px/1.45 var(--sans); font-feature-settings:'tnum' 1; }
  .actions { width:min(210mm,100%); margin:0 auto 10px; text-align:right; }
  button { background:var(--deep); color:#fff; border:1px solid var(--gold); padding:9px 20px; border-radius:6px; font:600 13px var(--sans); cursor:pointer; }
  .page { width:min(210mm,100%); min-height:296mm; margin:0 auto; background:#fff; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 4px 18px rgba(8,30,25,.28); }
  .pc { flex:1; display:flex; flex-direction:column; gap:12px; padding:7mm 12mm 5mm; }

  .hd { display:flex; justify-content:space-between; align-items:center; gap:16px; color:#fff; padding:9mm 12mm 7mm;
        background:radial-gradient(120% 160% at 100% 0%, #17503f 0%, rgba(23,80,63,0) 55%), linear-gradient(115deg,#071e19 0%,#0b2a23 50%,#0f3a2e 100%); }
  .rule { height:3px; background:linear-gradient(90deg,var(--gold) 0%,#e9c46a 35%,#2f8f5b 70%,#14532d 100%); }
  .brand { display:flex; gap:16px; align-items:center; min-width:0; }
  .logo { flex:none; width:66px; height:66px; display:grid; place-items:center; border-radius:50%; background:#fff; padding:3px; box-shadow:0 0 0 2px var(--gold),0 4px 12px rgba(0,0,0,.35); overflow:hidden; }
  .logo img { width:100%; height:100%; object-fit:contain; border-radius:50%; } .logo svg { width:100%; height:100%; }
  .eyebrow { font-size:8.5px; font-weight:600; letter-spacing:.26em; text-transform:uppercase; color:var(--gold); }
  h1 { margin:2px 0 3px; font:600 24px/1.15 var(--head); } .sub { font-size:11px; color:#b8d4c8; }
  .meta { display:grid; gap:5px; text-align:right; font-size:11px; color:#b8d4c8; }
  .meta em { font-style:normal; font-size:8.5px; letter-spacing:.14em; text-transform:uppercase; color:var(--gold); margin-right:8px; } .meta b { color:#fff; font-weight:600; }

  .banner { background:#fff7e0; border:1px solid #e0b34a; border-left:4px solid var(--gold); color:#7a4b00; padding:6px 12px; border-radius:3px; font-weight:600; font-size:10.5px; }
  .stat { display:flex; justify-content:space-between; align-items:center; gap:16px; padding:12px 16px; border-radius:7px; border-left:4px solid; }
  .stat.ok { background:#eef8f0; border-color:#1e7b34; } .stat.warn { background:#fff4e5; border-color:#c77700; }
  .stat strong { display:block; font:600 13px var(--head); } .stat span { font-size:10.5px; color:#475569; }
  .stat .amt { font:700 22px var(--head); color:var(--deep); white-space:nowrap; }

  .cols { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
  .card { border:1px solid var(--line); border-radius:7px; overflow:hidden; }
  .card h2 { margin:0; padding:6px 12px; font:600 9px var(--sans); letter-spacing:.18em; text-transform:uppercase; color:#e9f3ee; background:var(--deep); border-left:3px solid var(--gold); }
  .kv { display:flex; justify-content:space-between; gap:12px; padding:5px 12px; border-bottom:1px solid var(--line); font-size:11px; }
  .kv:last-child { border-bottom:0; } .kv span { color:var(--mute); flex:none; } .kv b { font-weight:600; text-align:right; word-break:break-word; }

  table.items { width:100%; border-collapse:collapse; font-size:11.5px; }
  table.items th { background:var(--deep); color:#e9f3ee; text-align:left; font:600 8.5px var(--sans); letter-spacing:.14em; text-transform:uppercase; padding:7px 10px; }
  table.items td { padding:9px 10px; border-bottom:1px solid var(--line); vertical-align:top; }
  .n { width:34px; } .r { text-align:right; white-space:nowrap; } .d { color:var(--mute); font-size:10.5px; margin-top:2px; }
  tr.tot td { font:700 13px var(--head); border-bottom:0; background:var(--paper); }
  tr.words td { font-size:10.5px; color:#3d4f49; border-bottom:1px solid var(--line); background:var(--paper); } tr.words span { font-size:8px; letter-spacing:.14em; text-transform:uppercase; color:var(--mute); margin-right:8px; }

  .notes { margin-top:auto; border-top:1px solid var(--line); padding-top:9px; } .notes b { font-size:8.5px; letter-spacing:.16em; text-transform:uppercase; color:var(--forest); }
  .notes p { margin:3px 0 0; font-size:10px; color:#4a5b55; line-height:1.5; }

  .foot { display:grid; grid-template-columns:1fr auto 1fr; align-items:center; gap:10px; padding:10px 12mm; border-top:3px solid var(--gold);
          background:linear-gradient(115deg,#071e19,#0b2a23 55%,#0f3a2e); font-size:10px; }
  .foot strong { color:#fff; font-weight:600; text-align:left; }
  .foot span { color:var(--gold); font-weight:600; font-size:11px; letter-spacing:.06em; text-align:center; }
  .foot em { color:#b8d4c8; font-style:normal; text-align:right; }

  @media (max-width:760px) { .cols { grid-template-columns:1fr; } .hd { flex-direction:column; align-items:flex-start; } .meta { text-align:left; } .pc { padding:14px; } }
  @media print { html,body { background:#fff; } body { padding:0; } .actions { display:none; } .page { width:210mm; min-height:0; height:295mm; box-shadow:none; } }
`;

/** Turn the receipt into a blob URL a tab can navigate to (revoked after a minute). Includes the portal logo. */
export async function receiptToBlobUrl(receipt) {
  const logo = await loadLogoDataUrl();
  const url = URL.createObjectURL(new Blob([buildReceiptHtml(receipt, { logo })], { type: 'text/html;charset=utf-8' }));
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return url;
}
