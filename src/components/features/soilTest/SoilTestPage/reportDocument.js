/**
 * Builds the printable "Soil Health Card" from MySoil's Report JSON.
 *
 * Output is a self-contained, two-page A4 HTML document opened in a new tab; the
 * browser's "Download PDF" (print → Save as PDF) turns it into the PDF. HTML is
 * used rather than a JS PDF library because the report can be in Hindi / Marathi,
 * and the browser shapes Devanagari text correctly while default PDF fonts cannot.
 *
 *   Page 1  header · farmer / field details · health summary · the 12 parameters
 *           (value, ICAR range with the current band highlighted, band meter, status)
 *   Page 2  fertiliser recommendation (inorganic / organic / natural farming)
 *
 * Every value comes from an external API, so everything is HTML-escaped and the
 * page carries a strict CSP.
 */

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ───────────────────────── Localised labels ───────────────────────── */

const L = {
  en: {
    eyebrow: 'Satellite-based soil assessment', title: 'Soil Health Card', sub: 'AI-powered soil analysis for Indian agriculture',
    chip: '12 parameters · ICAR reference ranges', cardId: 'Card ID', farmer: 'Farmer name', mobile: 'Mobile', survey: 'Survey / Gat no.',
    village: 'Village', talukaDist: 'Taluka / District', coords: 'Coordinates', reportDate: 'Report date', crop: 'Crop planned', area: 'Area',
    summary: 'Soil health at a glance', adequate: 'parameters in an adequate range', attention: 'Needs attention', allGood: 'All 12 parameters are in an adequate range.',
    results: 'Soil test results · 12 parameters', parameter: 'Parameter', value: 'Value', range: 'ICAR interpretation range', status: 'Status',
    gReaction: 'Soil reaction & health', gPrimary: 'Primary nutrients', gSecondary: 'Secondary nutrient', gMicro: 'Micronutrients',
    key: 'Status key', kLow: 'Low / Deficient', kMed: 'Medium', kOk: 'Adequate / High', kAlk: 'Alkaline / Acidic',
    about: 'About this report',
    aboutText: 'This report is based on satellite imagery and AI analysis, benchmarked against ICAR Soil Health Card norms, to support crop and nutrient planning. It is advisory; final decisions rest with the user.',
    digital: 'This is a digitally generated document.', noSign: 'No physical signature is required.',
    testBanner: 'TEST REPORT — sample values, not measured for this field.',
    download: 'Download PDF', page: 'Page',
    fertTitle: 'Fertiliser recommendation', classes: 'Nutrient classes used for this advice',
    inorganic: 'Inorganic fertiliser', organic: 'Organic fertiliser', natural: 'Natural farming', schedule: 'Application schedule', ageSchedule: 'Schedule by plant age',
    source: 'Source', advisoryNote: 'Doses are as published by the source; combinations are alternatives — apply one of them.',
    tested: 'Tested by Pruthashakti Foundation', powered: 'Powered by MySoil Test', org: 'Pruthashakti Kisan Kalyan Mission',
  },
  mr: {
    eyebrow: 'उपग्रह-आधारित माती तपासणी', title: 'माती आरोग्य पत्रिका', sub: 'भारतीय शेतीसाठी एआय-आधारित माती विश्लेषण',
    chip: '12 घटक · आयसीएआर संदर्भ श्रेणी', cardId: 'कार्ड क्रमांक', farmer: 'शेतकऱ्याचे नाव', mobile: 'मोबाइल', survey: 'सर्व्हे / गट क्रमांक',
    village: 'गाव', talukaDist: 'तालुका / जिल्हा', coords: 'अक्षांश / रेखांश', reportDate: 'अहवाल दिनांक', crop: 'नियोजित पीक', area: 'क्षेत्र',
    summary: 'मातीची एकूण स्थिती', adequate: 'घटक योग्य श्रेणीत', attention: 'लक्ष देण्याची गरज', allGood: 'सर्व 12 घटक योग्य श्रेणीत आहेत.',
    results: 'माती तपासणी निकाल · 12 घटक', parameter: 'घटक', value: 'मूल्य', range: 'आयसीएआर निर्देशांक श्रेणी', status: 'स्थिती',
    gReaction: 'मातीची प्रतिक्रिया व आरोग्य', gPrimary: 'मुख्य अन्नद्रव्ये', gSecondary: 'दुय्यम अन्नद्रव्य', gMicro: 'सूक्ष्म अन्नद्रव्ये',
    key: 'स्थिती संकेत', kLow: 'कमी / कमतरता', kMed: 'मध्यम', kOk: 'योग्य / पुरेसे / जास्त', kAlk: 'विम्ल / आम्ल',
    about: 'अहवालाविषयी',
    aboutText: 'हा अहवाल उपग्रह प्रतिमा व एआय विश्लेषणावर आधारित असून आयसीएआर माती आरोग्य पत्रिका मानकांनुसार तयार केला आहे; तो पीक व खत नियोजनासाठी मार्गदर्शक आहे. अंतिम निर्णय वापरकर्त्याचा असतो.',
    digital: 'हे डिजिटल पद्धतीने तयार केलेले दस्तऐवज आहे.', noSign: 'यावर प्रत्यक्ष स्वाक्षरीची आवश्यकता नाही.',
    testBanner: 'चाचणी अहवाल — नमुना मूल्ये, या शेतासाठी मोजलेली नाहीत.',
    download: 'PDF डाउनलोड करा', page: 'पृष्ठ',
    fertTitle: 'खत शिफारस', classes: 'या शिफारशीसाठी वापरलेले अन्नद्रव्य वर्ग',
    inorganic: 'रासायनिक खत', organic: 'सेंद्रिय खत', natural: 'नैसर्गिक शेती', schedule: 'वापराचे वेळापत्रक', ageSchedule: 'झाडाच्या वयानुसार वेळापत्रक',
    source: 'स्रोत', advisoryNote: 'मात्रा स्रोतानुसार दिल्या आहेत; संयोजने पर्यायी आहेत — त्यापैकी एक वापरावे.',
    tested: 'Tested by Pruthashakti Foundation', powered: 'Powered by MySoil Test', org: 'Pruthashakti Kisan Kalyan Mission',
  },
  hi: {
    eyebrow: 'उपग्रह-आधारित मृदा जाँच', title: 'मृदा स्वास्थ्य कार्ड', sub: 'भारतीय कृषि के लिए एआई-आधारित मृदा विश्लेषण',
    chip: '12 पैरामीटर · आईसीएआर संदर्भ सीमा', cardId: 'कार्ड क्रमांक', farmer: 'किसान का नाम', mobile: 'मोबाइल', survey: 'सर्वे / गट क्रमांक',
    village: 'गाँव', talukaDist: 'तहसील / जिला', coords: 'अक्षांश / देशांतर', reportDate: 'रिपोर्ट दिनांक', crop: 'नियोजित फसल', area: 'क्षेत्रफल',
    summary: 'मिट्टी की समग्र स्थिति', adequate: 'पैरामीटर उचित सीमा में', attention: 'ध्यान देने योग्य', allGood: 'सभी 12 पैरामीटर उचित सीमा में हैं।',
    results: 'मृदा जाँच परिणाम · 12 पैरामीटर', parameter: 'पैरामीटर', value: 'मान', range: 'आईसीएआर व्याख्या सीमा', status: 'स्थिति',
    gReaction: 'मृदा अभिक्रिया व स्वास्थ्य', gPrimary: 'प्रमुख पोषक तत्व', gSecondary: 'द्वितीयक पोषक तत्व', gMicro: 'सूक्ष्म पोषक तत्व',
    key: 'स्थिति संकेत', kLow: 'कम / अपर्याप्त', kMed: 'मध्यम', kOk: 'उचित / पर्याप्त / अधिक', kAlk: 'क्षारीय / अम्लीय',
    about: 'इस रिपोर्ट के बारे में',
    aboutText: 'यह रिपोर्ट उपग्रह चित्रों और एआई विश्लेषण पर आधारित है और आईसीएआर मृदा स्वास्थ्य कार्ड मानकों के अनुसार तैयार की गई है; यह फसल और उर्वरक नियोजन के लिए मार्गदर्शक है। अंतिम निर्णय उपयोगकर्ता का होता है।',
    digital: 'यह एक डिजिटल रूप से तैयार दस्तावेज़ है।', noSign: 'इस पर भौतिक हस्ताक्षर की आवश्यकता नहीं है।',
    testBanner: 'टेस्ट रिपोर्ट — नमूना मान, इस खेत के लिए मापे नहीं गए।',
    download: 'PDF डाउनलोड करें', page: 'पृष्ठ',
    fertTitle: 'उर्वरक अनुशंसा', classes: 'इस सलाह के लिए प्रयुक्त पोषक तत्व वर्ग',
    inorganic: 'रासायनिक उर्वरक', organic: 'जैविक उर्वरक', natural: 'प्राकृतिक खेती', schedule: 'प्रयोग कार्यक्रम', ageSchedule: 'पौधे की आयु के अनुसार कार्यक्रम',
    source: 'स्रोत', advisoryNote: 'मात्राएँ स्रोत के अनुसार दी गई हैं; संयोजन विकल्प हैं — इनमें से एक अपनाएँ।',
    tested: 'Tested by Pruthashakti Foundation', powered: 'Powered by MySoil Test', org: 'Pruthashakti Kisan Kalyan Mission',
  },
};

// Band names for the "ICAR interpretation range" text. The *current* band always uses
// MySoil's own categoryLabel from the report; these fill in the other bands.
const BAND = {
  en: { low: 'Low', medium: 'Medium', high: 'High', acidic: 'Acidic', neutral: 'Neutral', alkaline: 'Alkaline', normal: 'Normal', saline: 'Saline', deficient: 'Deficient', sufficient: 'Sufficient' },
  mr: { low: 'कमी', medium: 'मध्यम', high: 'जास्त', acidic: 'आम्ल', neutral: 'समतोल', alkaline: 'विम्ल', normal: 'सामान्य', saline: 'क्षारयुक्त', deficient: 'कमतरता', sufficient: 'पुरेसे' },
  hi: { low: 'कम', medium: 'मध्यम', high: 'अधिक', acidic: 'अम्लीय', neutral: 'उदासीन', alkaline: 'क्षारीय', normal: 'सामान्य', saline: 'लवणीय', deficient: 'अपर्याप्त', sufficient: 'पर्याप्त' },
};

/* ───────────────────── ICAR bands per parameter (MySoil spec) ───────────────────── */
// t = upper edges of the bands except the last; a value exactly on an edge belongs to the higher band.
// scale = [min, max] the band meter is drawn over.
function spec(p) {
  switch (p.key) {
    case 'N':  return { g: 'primary',   bands: ['low', 'medium', 'high'], t: [280, 560], scale: [0, 840] };
    case 'P':  return p.method === 'bray1'
      ? { g: 'primary', bands: ['low', 'medium', 'high'], t: [25, 50], scale: [0, 75] }
      : { g: 'primary', bands: ['low', 'medium', 'high'], t: [10, 25], scale: [0, 40] };
    case 'K':  return { g: 'primary',   bands: ['low', 'medium', 'high'], t: [120, 280], scale: [0, 420] };
    case 'pH': return { g: 'reaction',  bands: ['acidic', 'neutral', 'alkaline'], t: [6.5, 7.0], scale: [4, 10] };
    case 'OC': return { g: 'reaction',  bands: ['low', 'medium', 'high'], t: [0.5, 0.75], scale: [0, 1.1] };
    case 'EC': return { g: 'reaction',  bands: ['normal', 'saline'], t: [4], scale: [0, 6] };
    case 'S':  return { g: 'secondary', bands: ['deficient', 'sufficient'], t: [10], scale: [0, 20] };
    case 'Zn': return { g: 'micro',     bands: ['deficient', 'sufficient'], t: [0.6], scale: [0, 1.2] };
    case 'B':  return { g: 'micro',     bands: ['deficient', 'sufficient'], t: [0.5], scale: [0, 1] };
    case 'Fe': return { g: 'micro',     bands: ['deficient', 'sufficient'], t: [4.5], scale: [0, 9] };
    case 'Mn': return { g: 'micro',     bands: ['deficient', 'sufficient'], t: [2.0], scale: [0, 4] };
    case 'Cu': return { g: 'micro',     bands: ['deficient', 'sufficient'], t: [0.2], scale: [0, 0.4] };
    default:   return null;
  }
}

const GROUPS = [['reaction', 'gReaction'], ['primary', 'gPrimary'], ['secondary', 'gSecondary'], ['micro', 'gMicro']];

// Colour semantics follow MySoil's own card: red = short, amber = medium, green = adequate, purple = alkaline.
// TONE is for white backgrounds, TONE_LIGHT for the dark summary panel.
const TONE = {
  low: '#b42318', deficient: '#b42318', acidic: '#b42318', saline: '#b42318',
  medium: '#c77700',
  neutral: '#1e7b34', normal: '#1e7b34', high: '#1e7b34', sufficient: '#1e7b34',
  alkaline: '#6d28d9',
};
const TONE_LIGHT = {
  low: '#ff8a80', deficient: '#ff8a80', acidic: '#ff8a80', saline: '#ff8a80',
  medium: '#ffc266',
  neutral: '#7ee08f', normal: '#7ee08f', high: '#7ee08f', sufficient: '#7ee08f',
  alkaline: '#c4a1ff',
};
const ATTENTION = new Set(['low', 'deficient', 'acidic', 'saline', 'alkaline']);

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const num = (n) => String(+n.toFixed(3));

/** "Low <280 | Medium 280–560 | High ≥560" — the current band in bold. */
function rangeHtml(p, s, lang) {
  const names = BAND[lang] ?? BAND.en;
  return s.bands.map((b, i) => {
    const label = b === p.category && p.categoryLabel ? p.categoryLabel : (names[b] ?? b);
    const text = i === 0 ? `${label} &lt;${num(s.t[0])}`
      : i === s.bands.length - 1 ? `${label} ≥${num(s.t[i - 1])}`
      : `${label} ${num(s.t[i - 1])}–${num(s.t[i])}`;
    const safe = text.replace(label, esc(label));
    return b === p.category ? `<b class="cur">${safe}</b>` : `<span class="dim">${safe}</span>`;
  }).join('<i class="sep">|</i>');
}

/** Segmented bar, one segment per band, with a marker where the value falls. */
function meterHtml(p, s) {
  const n = s.bands.length;
  let idx = s.bands.indexOf(p.category);
  if (idx < 0) idx = s.t.filter((e) => p.value >= e).length;
  const lo = idx === 0 ? s.scale[0] : s.t[idx - 1];
  const hi = idx === n - 1 ? s.scale[1] : s.t[idx];
  const pos = ((idx + clamp01((p.value - lo) / (hi - lo))) / n) * 100;
  const segs = s.bands.map((b, i) =>
    `<span class="seg${i === idx ? ' on' : ''}" style="background:${TONE[b] ?? '#9ca3af'}"></span>`).join('');
  return `<div class="meter" role="img" aria-label="${esc(p.categoryLabel)}">${segs}<em class="dot" style="left:${pos.toFixed(1)}%;border-color:${TONE[p.category] ?? '#374151'}"></em></div>`;
}

/* ───────────────────────── Formatting helpers ───────────────────────── */

function fmtDate(iso, lang) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(lang === 'en' ? 'en-IN' : `${lang}-IN`, { day: 'numeric', month: 'short', year: 'numeric' });
}

const dash = (v) => (v === undefined || v === null || v === '' ? '—' : esc(v));

const EMBLEM = `<svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true">
  <rect width="48" height="48" rx="12" fill="#fff"/>
  <path d="M24 29V16" stroke="#15803d" stroke-width="3" stroke-linecap="round"/>
  <path d="M24 21c0-5.2 4-8.5 9.5-8.5 0 5.2-4 8.5-9.5 8.5z" fill="#16a34a"/>
  <path d="M24 25c0-4.2-3-6.8-7.8-6.8 0 4.2 3 6.8 7.8 6.8z" fill="#4ade80"/>
  <rect x="9" y="31" width="30" height="4" rx="2" fill="#b45309"/>
  <rect x="12" y="37" width="24" height="4" rx="2" fill="#78350f"/>
</svg>`;

/** Portal logo as a small data: URI so the standalone report page needs no network for it. */
let logoCache;
export async function loadLogoDataUrl(src = '/assets/images/logo.jpeg') {
  if (logoCache !== undefined) return logoCache;
  try {
    const blob = await (await fetch(src)).blob();
    const raw = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
    // Downscale — a 320px logo is plenty for print and keeps the page light.
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = raw; });
    const w = 320, h = Math.round((img.height / img.width) * w);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    logoCache = c.toDataURL('image/jpeg', 0.92);
  } catch {
    logoCache = null; // fall back to the drawn emblem
  }
  return logoCache;
}

/**
 * Crop photo as a small data: URI. Looks for /assets/images/crops/<crop-slug>.(jpg|png|webp), e.g.
 * "Soybean" → soybean.jpg. Returns null when there is no photo, and the report draws a seedling badge instead.
 */
const cropCache = new Map();
export async function loadCropImageDataUrl(crop, base = '/assets/images/crops') {
  const slug = String(crop ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug) return null;
  if (cropCache.has(slug)) return cropCache.get(slug);
  let out = null;
  for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
    try {
      const res = await fetch(`${base}/${slug}.${ext}`);
      const blob = res.ok ? await res.blob() : null;
      if (!blob || !blob.type.startsWith('image/')) continue; // dev server answers 200 + index.html for missing files
      const url = URL.createObjectURL(blob);
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      URL.revokeObjectURL(url);
      const size = 240, side = Math.min(img.width, img.height);
      const c = document.createElement('canvas'); c.width = size; c.height = size;
      c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      out = c.toDataURL('image/jpeg', 0.9);
      break;
    } catch { /* try next extension */ }
  }
  cropCache.set(slug, out);
  return out;
}

const SEEDLING = `<svg viewBox="0 0 48 48" aria-hidden="true">
  <rect width="48" height="48" fill="#e7f3ea"/>
  <path d="M24 34V21" stroke="#15803d" stroke-width="3" stroke-linecap="round"/>
  <path d="M24 25c0-5.2 4-8.5 9.5-8.5 0 5.2-4 8.5-9.5 8.5z" fill="#16a34a"/>
  <path d="M24 29c0-4.2-3-6.8-7.8-6.8 0 4.2 3 6.8 7.8 6.8z" fill="#4ade80"/>
  <rect x="10" y="35" width="28" height="5" rx="2.5" fill="#92400e"/>
</svg>`;

const cropHtml = (name, img) =>
  `<span class="crop"><span class="cimg">${img ? `<img src="${esc(img)}" alt="${esc(name)}">` : SEEDLING}</span><b>${esc(name)}</b></span>`;

const logoHtml = (logo, size) => logo
  ? `<span class="logo" style="width:${size}px;height:${size}px"><img src="${esc(logo)}" alt="Pruthashakti Kisan Kalyan Mission"></span>`
  : `<span class="logo" style="width:${size}px;height:${size}px">${EMBLEM}</span>`;

/* ───────────────────────── Fertiliser page parts ───────────────────────── */

const chip = (t) => `<span class="chipx">${esc(t)}</span>`;

function adviceSection(sec, t) {
  const lines = (sec.lines ?? []).filter(Boolean);
  if (!lines.length) return '';
  const head = (icon, title, cls) => `<div class="ah ${cls}"><span class="ai">${icon}</span>${esc(title)}</div>`;

  if (sec.id === 'chemical') {
    const rows = lines.map((l) => {
      const m = l.match(/^([^:]+):\s*(.+)$/);
      if (!m) return `<div class="arow"><div class="doses">${esc(l)}</div></div>`;
      return `<div class="arow"><div class="alabel">${esc(m[1])}</div><div class="doses">${m[2].split(/\s+·\s+/).map(chip).join('')}</div></div>`;
    }).join('');
    return `<section class="acard blue">${head('⚗', sec.heading || t.inorganic, 'blue')}${rows}<div class="anote">${esc(t.advisoryNote)}</div></section>`;
  }
  if (sec.id === 'organic') {
    return `<section class="acard green">${head('❀', sec.heading || t.organic, 'green')}<div class="arow"><div class="doses">${
      lines.flatMap((l) => l.split(/\s+·\s+/)).map(chip).join('')}</div></div></section>`;
  }
  if (sec.id === 'natural_farming') {
    const rows = lines.map((l) => {
      const m = l.match(/^([^:]+):\s*(.+)$/);
      const label = m ? m[1] : '';
      const rest = m ? m[2] : l;
      const pm = rest.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
      return `<li>${label ? `<b>${esc(label)}</b>` : ''}<span>${esc(pm ? pm[1] : rest)}</span>${pm ? `<small>${esc(pm[2])}</small>` : ''}</li>`;
    }).join('');
    return `<section class="acard amber">${head('☘', sec.heading || t.natural, 'amber')}<ul class="nf">${rows}</ul></section>`;
  }
  if (sec.id === 'split_schedule' || sec.id === 'age_schedule') {
    const title = sec.heading || (sec.id === 'age_schedule' ? t.ageSchedule : t.schedule);
    return `<section class="acard slate">${head('◷', title, 'slate')}<ul class="nf">${lines.map((l) => `<li><span>${esc(l)}</span></li>`).join('')}</ul></section>`;
  }
  if (sec.id === 'source') return ''; // rendered separately, under the page title
  // generic advice (no crop / no source covers the crop)
  return `<section class="acard slate"><div class="gen">${lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div></section>`;
}

function sourceLine(print, advisory, t) {
  const sec = (print?.sections ?? []).find((s) => s.id === 'source');
  const text = sec?.lines?.[0] ?? (advisory?.source?.name ? `${t.source}: ${advisory.source.name}` : '');
  if (!text) return '';
  const url = sec?.link?.url ?? advisory?.source?.citationUrl;
  const safeUrl = typeof url === 'string' && /^https:\/\//.test(url) ? url : null;
  const linkText = sec?.link?.text;
  let body = esc(text);
  if (safeUrl && linkText && text.includes(linkText)) {
    body = esc(text).replace(esc(linkText), `<a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(linkText)}</a>`);
  }
  return `<div class="src">${body}</div>`;
}

/* ───────────────────────── Main builder ───────────────────────── */

/**
 * @param {object} report  MySoil Report (status "completed")
 * @param {object} meta    The soil-test list row — used where MySoil omits farmer details (test keys)
 * @param {{logo?: string|null, cropImage?: string|null}} [opts]  logo: data: URI of the portal logo (see loadLogoDataUrl);
 *   cropImage: data: URI of the crop photo (see loadCropImageDataUrl)
 * @returns {string} full HTML document
 */
export function buildReportHtml(report, meta = {}, opts = {}) {
  const lang = L[report.language] ? report.language : 'en';
  const t = L[lang];
  const names = BAND[lang];
  const logo = opts.logo ?? null;
  const req = report.request ?? {};
  const loc = req.location ?? {};
  const params = report.result?.parameters ?? [];
  const advisory = report.result?.advisory;
  const print = advisory?.printText;

  const farmerName = req.farmer?.name ?? meta.farmer_name;
  const farmerMobile = req.farmer?.mobile ?? meta.farmer_mobile;
  const village = loc.village ?? meta.village;
  const taluka = loc.taluka ?? meta.taluka;
  const district = loc.district ?? report.resolvedDistrict ?? meta.district;
  const crop = req.crop ?? meta.crop;
  const area = req.area ? `${req.area.value} ${req.area.unit}` : '';
  const coords = loc.latitude != null ? `${loc.latitude}°N, ${loc.longitude}°E` : '';

  /* summary */
  const specs = params.map((p) => [p, spec(p)]);
  const flagged = specs.filter(([p]) => ATTENTION.has(p.category));
  const adequateN = params.length - flagged.length;
  const deg = params.length ? Math.round((adequateN / params.length) * 360) : 0;
  const attentionChips = flagged.map(([p]) =>
    `<span class="flag" style="--c:${TONE[p.category] ?? '#374151'};--cl:${TONE_LIGHT[p.category] ?? '#e5e7eb'}"><b>${esc(p.key)}</b> ${esc(p.categoryLabel)}</span>`).join('');

  /* results table */
  const body = GROUPS.map(([g, labelKey]) => {
    const rows = specs.filter(([, s]) => s && s.g === g);
    if (!rows.length) return '';
    return `<tr class="grp"><td colspan="4">${esc(t[labelKey])}</td></tr>` + rows.map(([p, s]) => `
      <tr>
        <td class="pn"><b class="pk">${esc(p.key)}</b><span>${esc(p.name)}</span></td>
        <td class="pv"><strong>${esc(p.value)}</strong><span class="u">${esc(p.unit)}</span></td>
        <td class="pr"><div class="rt">${rangeHtml(p, s, lang)}</div>${meterHtml(p, s)}</td>
        <td class="ps"><span class="pill" style="background:${TONE[p.category] ?? '#6b7280'}">${esc(p.categoryLabel)}</span></td>
      </tr>`).join('');
  }).join('');

  const classes = advisory?.soilClasses
    ? Object.entries(advisory.soilClasses).map(([k, v]) =>
        `<span class="flag" style="--c:${TONE[v] ?? '#374151'}"><b>${esc(k)}</b> ${esc(names[v] ?? v)}</span>`).join('')
    : '';

  // [label, value, trustedHtml?] — the crop cell carries its photo, built from escaped parts only
  const details = [
    [t.farmer, farmerName], [t.mobile, farmerMobile], [t.survey, loc.surveyNumber],
    [t.village, village], [t.talukaDist, [taluka, district].filter(Boolean).join(' / ')], [t.coords, coords],
    [t.crop, crop, crop ? cropHtml(crop, opts.cropImage) : null], [t.area, area], [t.reportDate, fmtDate(report.result?.generatedAt, lang)],
  ].filter(([, v]) => v);

  // Footer: tested-by (left) · yellow "Powered by MySoil Test" (centre) · page number (right)
  const footer = (n, total) => `
    <footer class="foot">
      <strong>${esc(t.tested)}</strong><span>${esc(t.powered)}</span><em>${esc(t.page)} ${n} / ${total}</em>
    </footer>`;

  const hasPage2 = !!(print && (print.sections ?? []).length);
  const total = hasPage2 ? 2 : 1;

  const page1 = `
  <main class="page">
    <header class="hd">
      <div class="brand">
        ${logoHtml(logo, 66)}
        <div>
          <div class="eyebrow">${esc(t.eyebrow)}</div>
          <h1>${esc(t.title)}</h1>
          <div class="sub">${esc(t.sub)}</div>
        </div>
      </div>
      <div class="org">
        <strong>${esc(t.org)}</strong>
        <span class="cid"><em>${esc(t.cardId)}</em> ${esc(report.partnerOrderId)}</span>
        <span class="badge">${esc(t.chip)}</span>
      </div>
    </header>
    <div class="rule"></div>
    <div class="pc">
      ${report.mode === 'test' ? `<div class="banner">${esc(t.testBanner)}</div>` : ''}
      <section class="info">${details.map(([k, v, html]) => `<div${html ? ' class="cropcell"' : ''}><label>${esc(k)}</label>${html ?? `<b>${dash(v)}</b>`}</div>`).join('')}</section>

      <section class="sum">
        <div class="ring" style="--deg:${deg}deg"><div><b>${adequateN}</b><small>/ ${params.length}</small></div></div>
        <div class="sumt">
          <div class="st">${esc(t.summary)}</div>
          <div class="sd">${adequateN} / ${params.length} ${esc(t.adequate)}</div>
          <div class="flags">${flagged.length ? `<span class="fl">${esc(t.attention)}</span>${attentionChips}` : `<span class="ok">${esc(t.allGood)}</span>`}</div>
        </div>
      </section>

      <h2 class="sec">${esc(t.results)}</h2>
      <div class="tw"><table class="res">
        <thead><tr><th>${esc(t.parameter)}</th><th>${esc(t.value)}</th><th>${esc(t.range)}</th><th>${esc(t.status)}</th></tr></thead>
        <tbody>${body}</tbody>
      </table></div>

      <div class="legend"><b>${esc(t.key)}</b>
        <span><i style="background:${TONE.low}"></i>${esc(t.kLow)}</span>
        <span><i style="background:${TONE.medium}"></i>${esc(t.kMed)}</span>
        <span><i style="background:${TONE.high}"></i>${esc(t.kOk)}</span>
        <span><i style="background:${TONE.alkaline}"></i>${esc(t.kAlk)}</span>
      </div>

      <section class="about"><b>${esc(t.about)}</b><p>${esc(t.aboutText)} <span class="dig"><b>${esc(t.digital)}</b> ${esc(t.noSign)}</span></p></section>
    </div>
    ${footer(1, total)}
  </main>`;

  const page2 = hasPage2 ? `
  <main class="page">
    <header class="hd slim">
      <div class="brand">${logoHtml(logo, 46)}<div><div class="eyebrow">${esc(t.eyebrow)}</div><h1>${esc(print.title || t.fertTitle)}</h1></div></div>
      <div class="org"><strong>${esc(t.org)}</strong><span class="cid"><em>${esc(t.cardId)}</em> ${esc(report.partnerOrderId)}</span></div>
    </header>
    <div class="rule"></div>
    <div class="pc">
      ${sourceLine(print, advisory, t)}
      ${classes ? `<div class="cls"><span>${esc(t.classes)}</span>${classes}</div>` : ''}
      <div class="advice">${(print.sections ?? []).map((s) => adviceSection(s, t)).join('')}</div>
      <section class="about"><b>${esc(t.about)}</b><p>${esc(t.aboutText)}</p></section>
    </div>
    ${footer(2, total)}
  </main>` : '';

  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Soil-Report-${esc(report.partnerOrderId)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Poppins:wght@500;600;700&family=Noto+Sans+Devanagari:wght@400;500;600;700&display=swap">
<style>${CSS}</style>
</head>
<body>
  <div class="actions"><button type="button" onclick="(document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve()).then(function(){window.print()})">${esc(t.download)}</button></div>
  ${page1}${page2}
</body>
</html>`;
}

/* ───────────────────────── Styles ───────────────────────── */

const CSS = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  :root { --ink:#0f1f1a; --mute:#5b6b66; --line:#e3e8e5; --deep:#0b2a23; --deep2:#103c31; --forest:#14532d; --gold:#d9a441; --paper:#f6f8f7;
          --sans:'Inter','Noto Sans Devanagari','Nirmala UI','Mangal','Segoe UI',system-ui,-apple-system,Arial,sans-serif;
          --head:'Poppins','Noto Sans Devanagari','Nirmala UI','Mangal','Segoe UI',system-ui,sans-serif; }
  html { background:#d9e0dd; }
  body { margin:0; padding:16px 12px 40px; color:var(--ink); font:400 12px/1.45 var(--sans); font-feature-settings:'tnum' 1,'cv11' 1; }
  .actions { width:min(210mm,100%); margin:0 auto 10px; text-align:right; }
  button { background:var(--deep); color:#fff; border:1px solid var(--gold); padding:9px 20px; border-radius:6px; font:600 13px var(--sans); cursor:pointer; letter-spacing:.02em; }

  .page { width:min(210mm,100%); min-height:296mm; margin:0 auto 18px; background:#fff; display:flex; flex-direction:column; overflow:hidden;
          box-shadow:0 4px 18px rgba(8,30,25,.28); }
  .pc { flex:1; display:flex; flex-direction:column; padding:7mm 12mm 5mm; }

  /* dark header band, full-bleed */
  .hd { display:flex; justify-content:space-between; align-items:center; gap:16px; color:#fff; padding:9mm 12mm 7mm; position:relative;
        background:radial-gradient(120% 160% at 100% 0%, #17503f 0%, rgba(23,80,63,0) 55%), linear-gradient(115deg,#071e19 0%,#0b2a23 50%,#0f3a2e 100%); }
  .hd.slim { padding:6mm 12mm 5mm; }
  .rule { height:3px; background:linear-gradient(90deg,var(--gold) 0%,#e9c46a 35%,#2f8f5b 70%,#14532d 100%); }
  .brand { display:flex; gap:16px; align-items:center; min-width:0; }
  .logo { flex:none; display:grid; place-items:center; border-radius:50%; background:#fff; padding:3px; box-shadow:0 0 0 2px var(--gold), 0 4px 12px rgba(0,0,0,.35); overflow:hidden; }
  .logo img { width:100%; height:100%; object-fit:contain; border-radius:50%; display:block; } .logo svg { width:100%; height:100%; }
  .eyebrow { font-size:8.5px; font-weight:600; letter-spacing:.26em; text-transform:uppercase; color:var(--gold); }
  h1 { margin:2px 0 3px; font:600 23px/1.15 var(--head); letter-spacing:.005em; }
  .slim h1 { font-size:18px; }
  .sub { font-size:11px; color:#b8d4c8; font-weight:400; }
  .org { display:flex; flex-direction:column; align-items:flex-end; gap:4px; text-align:right; font-size:10.5px; color:#b8d4c8; }
  .org strong { color:#fff; font:600 12.5px var(--head); letter-spacing:.01em; }
  .cid { font-variant-numeric:tabular-nums; } .cid em { font-style:normal; font-size:8.5px; letter-spacing:.14em; text-transform:uppercase; color:var(--gold); margin-right:6px; }
  .badge { margin-top:2px; border:1px solid rgba(217,164,65,.7); color:#f4d58d; font-weight:600; font-size:8.5px; letter-spacing:.1em; padding:3px 10px; border-radius:3px; text-transform:uppercase; }
  .banner { margin-bottom:9px; background:#fff7e0; border:1px solid #e0b34a; border-left:4px solid var(--gold); color:#7a4b00; padding:6px 12px; border-radius:3px; font-weight:600; font-size:10.5px; }

  /* farmer / field details — open grid, no boxes */
  .info { display:grid; grid-template-columns:repeat(3,1fr); gap:9px 18px; padding:2px 0 11px; border-bottom:1px solid var(--line); margin-bottom:11px; }
  .info label { display:block; font-size:8px; font-weight:600; letter-spacing:.14em; text-transform:uppercase; color:var(--mute); margin-bottom:1px; }
  .info b { display:block; font:600 12.5px var(--sans); word-break:break-word; }

  .info .crop { display:flex; align-items:center; gap:9px; }
  .cimg { flex:none; width:40px; height:40px; border-radius:8px; overflow:hidden; border:1.5px solid var(--gold); background:#e7f3ea; display:block; }
  .cimg img, .cimg svg { width:100%; height:100%; object-fit:cover; display:block; }
  .info .crop b { display:inline; }
  .info .cropcell { grid-row:span 1; }

  /* dark summary panel */
  .sum { display:flex; align-items:center; gap:16px; padding:11px 16px; border-radius:7px; margin-bottom:12px; color:#fff;
         background:linear-gradient(110deg,#0b2a23 0%,#12423a 100%); border-left:4px solid var(--gold); }
  .ring { width:56px; height:56px; border-radius:50%; flex:none; display:grid; place-items:center; background:conic-gradient(#4ade80 0 var(--deg), rgba(255,255,255,.16) 0); }
  .ring > div { width:43px; height:43px; border-radius:50%; background:#0d332a; display:flex; flex-direction:column; align-items:center; justify-content:center; line-height:1; }
  .ring b { font:600 16px var(--head); } .ring small { font-size:8px; color:#a9c9bd; margin-top:2px; }
  .st { font:600 13px var(--head); } .sd { color:#a9c9bd; font-size:10.5px; margin-bottom:5px; }
  .flags { display:flex; flex-wrap:wrap; gap:5px; align-items:center; }
  .fl { font-size:8.5px; font-weight:700; letter-spacing:.14em; text-transform:uppercase; color:var(--gold); margin-right:2px; } .ok { color:#7ee08f; font-weight:600; }
  .flag { display:inline-flex; gap:4px; align-items:center; font-size:10px; font-weight:500; padding:2px 8px; border-radius:3px; color:var(--c); border:1px solid var(--c); background:#fff; }
  .flag b { font-weight:700; }
  .sum .flag { color:var(--cl); border-color:var(--cl); background:rgba(255,255,255,.07); }

  /* results table */
  h2.sec { margin:0 0 7px; font:600 9.5px var(--sans); letter-spacing:.22em; text-transform:uppercase; color:var(--forest); display:flex; align-items:center; gap:10px; }
  h2.sec::after { content:''; flex:1; height:1px; background:var(--line); }
  .tw { overflow-x:auto; }
  table.res { width:100%; border-collapse:collapse; font-size:11.5px; }
  table.res th { background:var(--deep); color:#e9f3ee; text-align:left; font:600 8.5px var(--sans); letter-spacing:.14em; text-transform:uppercase; padding:7px 10px; }
  table.res th:last-child { text-align:center; }
  table.res td { padding:5px 10px; border-bottom:1px solid var(--line); vertical-align:middle; }
  tr.grp td { background:var(--paper); color:var(--forest); font:600 8.5px var(--sans); letter-spacing:.16em; text-transform:uppercase; padding:5px 10px; border-left:3px solid var(--gold); border-bottom:1px solid var(--line); }
  td.pn { white-space:nowrap; } .pk { display:inline-block; min-width:22px; color:var(--forest); font:700 11.5px var(--head); } td.pn span { color:#2a3b36; }
  td.pv { white-space:nowrap; } td.pv strong { font:600 14.5px var(--head); letter-spacing:-.01em; } .u { color:var(--mute); font-size:10px; margin-left:4px; }
  td.pr { width:44%; } .rt { font-size:10px; } .rt .dim { color:#8b9a94; } .rt .cur { color:var(--ink); font-weight:700; } .sep { color:#c9d3cf; margin:0 5px; font-style:normal; }
  td.ps { text-align:center; width:92px; }
  .pill { display:inline-block; min-width:74px; padding:3px 9px; border-radius:3px; color:#fff; font:600 10px var(--sans); letter-spacing:.03em; text-align:center; }
  tr { break-inside:avoid; }

  /* band meter */
  .meter { position:relative; display:flex; gap:2px; height:4px; margin-top:6px; }
  .seg { flex:1; opacity:.2; border-radius:1px; } .seg.on { opacity:1; }
  .dot { position:absolute; top:-3px; width:10px; height:10px; margin-left:-5px; border-radius:50%; background:#fff; border:2.5px solid; box-shadow:0 0 0 1.5px #fff; }

  .legend { display:flex; flex-wrap:wrap; gap:5px 16px; align-items:center; margin:10px 0 9px; font-size:10px; color:#3d4f49; }
  .legend b { font-size:8px; letter-spacing:.16em; text-transform:uppercase; color:var(--mute); }
  .legend span { display:inline-flex; gap:5px; align-items:center; } .legend i { width:9px; height:9px; border-radius:2px; display:inline-block; }
  .about { margin-top:auto; border-top:1px solid var(--line); padding-top:9px; }
  .about b { font-size:8.5px; letter-spacing:.16em; text-transform:uppercase; color:var(--forest); } .about p { margin:3px 0 0; font-size:10px; color:#4a5b55; line-height:1.5; }
  .dig b { display:inline; text-transform:none; letter-spacing:0; font-size:10px; color:var(--ink); }

  /* page 2 */
  .src { margin:0 0 8px; font-size:10px; color:var(--mute); } .src a { color:#0a5c8f; }
  .cls { display:flex; flex-wrap:wrap; gap:5px; align-items:center; margin:0 0 11px; font-size:9px; color:var(--mute); font-weight:600; letter-spacing:.06em; text-transform:uppercase; }
  .cls > span:first-child { margin-right:4px; } .cls .flag { text-transform:none; letter-spacing:0; font-weight:500; }
  .advice { display:grid; gap:10px; margin-bottom:12px; }
  .acard { border:1px solid var(--line); border-radius:6px; padding:0 0 9px; overflow:hidden; break-inside:avoid; }
  .ah { display:flex; gap:9px; align-items:center; padding:7px 13px; font:600 11.5px var(--head); color:#fff; margin-bottom:8px; background:linear-gradient(110deg,#0b2a23,#12423a); border-left:4px solid var(--gold); }
  .ai { color:var(--gold); font-size:13px; }
  .arow { display:flex; gap:12px; align-items:flex-start; padding:3px 13px; } .alabel { min-width:76px; font-weight:700; color:var(--forest); padding-top:3px; font-size:10.5px; }
  .doses { display:flex; flex-wrap:wrap; gap:5px; }
  .chipx { background:var(--paper); border:1px solid #d3dcd8; border-radius:3px; padding:3px 9px; font-size:10.5px; font-weight:600; color:#1b2e28; }
  .anote { margin:5px 13px 0; font-size:9px; color:var(--mute); }
  ul.nf { list-style:none; margin:0; padding:0 13px; display:grid; gap:2px; }
  ul.nf li { display:grid; grid-template-columns:minmax(84px,max-content) 1fr; gap:1px 14px; padding:5px 0; border-bottom:1px solid var(--line); font-size:10.5px; }
  ul.nf li:last-child { border-bottom:0; } ul.nf li b { color:var(--forest); font-weight:700; } ul.nf li small { grid-column:2; color:var(--mute); font-size:9.5px; }
  ul.nf li span:only-child { grid-column:1 / -1; }
  .gen { padding:11px 14px; } .gen p { margin:0; font-size:11.5px; }

  /* dark footer band, repeated on every page: tested-by · powered-by (yellow) · page number */
  .foot { display:grid; grid-template-columns:1fr auto 1fr; align-items:center; gap:10px; padding:10px 12mm; border-top:3px solid var(--gold);
          background:linear-gradient(115deg,#071e19,#0b2a23 55%,#0f3a2e); font-size:10px; }
  .foot strong { color:#fff; font-weight:600; text-align:left; }
  .foot span { color:var(--gold); font-weight:600; font-size:11px; letter-spacing:.06em; text-align:center; }
  .foot em { color:#b8d4c8; font-style:normal; text-align:right; }

  /* Devanagari: letter-spacing breaks conjuncts, so keep tracking for the English labels only */
  html[lang="mr"] :is(.eyebrow,.info label,.fl,.legend b,.about b,h2.sec,table.res th,tr.grp td,.cid em,.badge,.cls,.fl),
  html[lang="hi"] :is(.eyebrow,.info label,.fl,.legend b,.about b,h2.sec,table.res th,tr.grp td,.cid em,.badge,.cls,.fl) { letter-spacing:0; text-transform:none; }

  @media (max-width:760px) { .info { grid-template-columns:repeat(2,1fr); } .hd { flex-direction:column; align-items:flex-start; } .org { align-items:flex-start; text-align:left; } .pc { padding:14px; } td.pr { width:auto; } }
  @media print {
    html, body { background:#fff; } body { padding:0; }
    .actions { display:none; } .page { width:210mm; min-height:0; height:295mm; margin:0; box-shadow:none; page-break-after:always; break-after:page; } .page:last-of-type { page-break-after:auto; break-after:auto; }
    .tw { overflow:visible; }
  }
`;

/** Turn the report into a blob URL a tab can navigate to (revoked after a minute). Includes the portal logo and crop photo. */
export async function reportToBlobUrl(report, meta) {
  const [logo, cropImage] = await Promise.all([
    loadLogoDataUrl(),
    loadCropImageDataUrl(report.request?.crop ?? meta?.crop),
  ]);
  const url = URL.createObjectURL(new Blob([buildReportHtml(report, meta, { logo, cropImage })], { type: 'text/html;charset=utf-8' }));
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return url;
}
