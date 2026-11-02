import { useState, useEffect } from 'react';
import Button         from '@common/Button/Button';
import { useAuth }    from '@context/AuthContext';
import { useToast }   from '@hooks/useToast';
import { useRoleTheme } from '@hooks/useRoleTheme';
import { ROLES }        from '@constants/roles';
import FORM_OPTIONS   from '@data/config/formOptions.json';
import { getNotificationPreferences, updateNotificationPreferences } from '@services/notificationPreferenceService';
import { getMysoilApiConfig, saveMysoilApiConfig, testMysoilApiCall } from '@services/mysoilApiService';
import { getRazorpayConfig, saveRazorpayConfig } from '@services/razorpayConfigService';
import { getWhatsappConfig, saveWhatsappConfig } from '@services/whatsappConfigService';

const NOTIF_OPTIONS = FORM_OPTIONS.notificationOptions;

const ROLE_LABEL = {
  manager:             'Leadership',
  admin:               'Manager',
  team_lead:           'Team Lead',
  supervisor:          'Team Lead',
  agronomist:          'Field Representative',
  data_entry_operator: 'Data Entry Operator',
};

const TABS = [
  { id: 'profile',       label: 'Profile',       icon: 'fas fa-user'         },
  { id: 'security',      label: 'Security',       icon: 'fas fa-lock'         },
  { id: 'notifications', label: 'Notifications',  icon: 'fas fa-bell'         },
  { id: 'api',           label: 'API Configuration', icon: 'fas fa-plug', roles: [ROLES.MANAGER, ROLES.ADMIN] },
  { id: 'payment',       label: 'Payment Gateway', icon: 'fas fa-indian-rupee-sign', roles: [ROLES.MANAGER] },
  { id: 'whatsapp',      label: 'WhatsApp Sharing', icon: 'fab fa-whatsapp', roles: [ROLES.MANAGER] },
];

// Opens in a new tab instead of switching panels — kept visually identical
// to the tabs above but rendered as a real link (see the `href` check below).
const HELP_LINK = { href: '/tutorial/index.html', label: 'Help & Tutorial', icon: 'fas fa-circle-question' };

function getInitialTab() {
  const hash = window.location.hash.replace('#', '');
  return TABS.find(t => t.id === hash)?.id ?? 'profile';
}

// ── Reusable sub-components ───────────────────────────────────────────────────

function SectionTitle({ children, sub }) {
  return (
    <div className="mb-5">
      <h3 className="text-base font-bold text-foreground">{children}</h3>
      {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

function Field({ label, value, colSpan = 1 }) {
  return (
    <div className={colSpan === 2 ? 'sm:col-span-2' : ''}>
      <label className="block text-xs font-semibold mb-1.5 text-foreground">{label}</label>
      <div className="w-full h-9 px-3 rounded-lg border border-input bg-muted/40 text-sm text-muted-foreground flex items-center truncate">
        {value || <span className="italic opacity-50">—</span>}
      </div>
    </div>
  );
}

function PwdInput({ label, field, value, show, onChange, onToggle, error, success }) {
  return (
    <div>
      <label className="block text-xs font-semibold mb-1.5 text-foreground">{label}</label>
      <div className="relative flex items-center">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={field === 'current' ? 'Enter current password' : field === 'next' ? 'Minimum 8 characters' : 'Re-enter new password'}
          className={`flex-1 h-9 pl-3 pr-9 rounded-lg border text-sm focus:outline-none focus:ring-1 transition-colors
            ${error   ? 'border-red-400 focus:ring-red-300 bg-red-50'
            : success ? 'border-green-400 focus:ring-green-300 bg-green-50'
                      : 'border-input bg-card focus:ring-ring'}`}
          autoComplete={field === 'current' ? 'current-password' : 'new-password'}
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={onToggle}
          className="absolute right-2.5 text-muted-foreground hover:text-foreground transition-colors"
        >
          <i className={`fas fa-eye${show ? '-slash' : ''} text-xs`} />
        </button>
      </div>
      {error   && <p className="text-xs text-red-500 mt-1"><i className="fas fa-xmark mr-1" />{error}</p>}
      {success && <p className="text-xs text-green-600 mt-1"><i className="fas fa-check mr-1" />{success}</p>}
    </div>
  );
}

// ── Tab panels ────────────────────────────────────────────────────────────────

function EditableField({ label, value, onChange, error }) {
  return (
    <div>
      <label className="block text-xs font-semibold mb-1.5 text-foreground">{label}</label>
      <input
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        className={`w-full h-9 px-3 rounded-lg border text-sm focus:outline-none focus:ring-1 transition-colors
          ${error ? 'border-red-400 focus:ring-red-300 bg-red-50' : 'border-input bg-card focus:ring-ring'}`}
      />
      {error && <p className="text-xs text-red-500 mt-1"><i className="fas fa-xmark mr-1" />{error}</p>}
    </div>
  );
}

function ProfilePanel({ currentUser }) {
  const { updateProfile } = useAuth();
  const { showToast }     = useToast();

  const isLeadership = currentUser?.role === ROLES.MANAGER;

  const [editing, setEditing] = useState(false);
  const [saving,  setSaving]  = useState(false);
  const [form,    setForm]    = useState({ name: currentUser?.name ?? '', mobile: currentUser?.mobile ?? '' });
  const [errors,  setErrors]  = useState({});

  function startEdit() {
    setForm({ name: currentUser?.name ?? '', mobile: currentUser?.mobile ?? '' });
    setErrors({});
    setEditing(true);
  }

  async function handleSave() {
    const e = {};
    if (!form.name.trim())               e.name   = 'Full name is required.';
    if (!/^\d{10}$/.test(form.mobile))    e.mobile = 'Mobile must be exactly 10 digits.';
    if (Object.keys(e).length) { setErrors(e); return; }

    setSaving(true);
    const result = await updateProfile({ name: form.name.trim(), mobile: form.mobile });
    setSaving(false);
    if (result.success) {
      showToast('Profile updated.', 'success');
      setEditing(false);
    } else {
      showToast(result.error ?? 'Failed to update profile.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <SectionTitle sub={isLeadership ? 'Your account information — you can edit your name and mobile number.' : 'Your account information, managed by your administrator.'}>
        Profile Information
      </SectionTitle>

      {/* Avatar + name banner */}
      <div className="flex items-center gap-4 p-4 rounded-xl bg-muted/40 border border-border">
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center text-white text-xl font-extrabold shrink-0"
          style={{ background: currentUser?.avatarColor ?? 'linear-gradient(135deg,#2563eb,#7c3aed)' }}
        >
          {currentUser?.initials ?? '?'}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-lg font-extrabold text-foreground truncate">{currentUser?.name}</div>
          <div className="text-xs text-muted-foreground">{ROLE_LABEL[currentUser?.role] ?? currentUser?.role}</div>
          {currentUser?.email && (
            <div className="text-xs text-muted-foreground mt-0.5">{currentUser.email}</div>
          )}
        </div>
        {isLeadership && !editing && (
          <Button variant="outline" onClick={startEdit} className="shrink-0">
            <i className="fas fa-pen mr-2" /> Edit
          </Button>
        )}
      </div>

      {/* Fields grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {editing ? (
          <>
            <EditableField label="Full Name"     value={form.name}   onChange={v => setForm(f => ({ ...f, name: v }))}   error={errors.name} />
            <EditableField label="Mobile Number" value={form.mobile} onChange={v => setForm(f => ({ ...f, mobile: v.replace(/\D/g, '').slice(0, 10) }))} error={errors.mobile} />
          </>
        ) : (
          <>
            <Field label="Full Name"     value={currentUser?.name}   />
            <Field label="Mobile Number" value={currentUser?.mobile} />
          </>
        )}
        <Field label="Role"          value={ROLE_LABEL[currentUser?.role] ?? currentUser?.role} />
        {currentUser?.designation && (
          <Field label="Designation" value={currentUser.designation} />
        )}
        {currentUser?.territory && (
          <Field label="Territory"   value={currentUser.territory} colSpan={2} />
        )}
        {currentUser?.email && (
          <Field label="Email"       value={currentUser.email}   colSpan={2} />
        )}
      </div>

      {editing && (
        <div className="flex gap-3">
          <Button variant="outline" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button>
          <Button variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? <><i className="fas fa-spinner fa-spin mr-2" />Saving…</> : <><i className="fas fa-save mr-2" />Save Changes</>}
          </Button>
        </div>
      )}

      {!isLeadership && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-blue-50 border border-blue-100 text-xs text-blue-700">
          <i className="fas fa-circle-info shrink-0" />
          Profile details are managed by your administrator. Contact support to request changes.
        </div>
      )}
    </div>
  );
}

function SecurityPanel({ changePassword }) {
  const { showToast } = useToast();
  const [form,     setForm]     = useState({ current: '', next: '', confirm: '' });
  const [loading,  setLoading]  = useState(false);
  const [show,     setShow]     = useState({ current: false, next: false, confirm: false });

  const score = [
    form.next.length >= 8,
    /[A-Z]/.test(form.next),
    /[0-9]/.test(form.next),
    /[^A-Za-z0-9]/.test(form.next),
  ].filter(Boolean).length;

  const strengthColor = score <= 1 ? '#ef4444' : score <= 2 ? '#d97706' : score === 3 ? '#2563eb' : '#16a34a';
  const strengthLabel = ['', 'Weak', 'Fair', 'Strong', 'Very Strong'][score];

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.current)                        { showToast('Enter your current password.',           'error'); return; }
    if (form.next.length < 8)                 { showToast('New password must be at least 8 characters.', 'error'); return; }
    if (form.next !== form.confirm)           { showToast('Passwords do not match.',                'error'); return; }
    if (form.next === form.current)           { showToast('New password must differ from current.', 'error'); return; }
    setLoading(true);
    const result = await changePassword(form.current, form.next);
    setLoading(false);
    if (result.success) {
      showToast('Password changed successfully.', 'success');
      setForm({ current: '', next: '', confirm: '' });
    } else {
      showToast(result.error ?? 'Failed to change password.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <SectionTitle sub="Use at least 8 characters with letters, numbers, and symbols.">
        Change Password
      </SectionTitle>

      <form onSubmit={handleSubmit} className="space-y-4 max-w-md" autoComplete="off">
        <PwdInput
          label="Current Password"
          field="current"
          value={form.current}
          show={show.current}
          onChange={v => setForm(p => ({ ...p, current: v }))}
          onToggle={() => setShow(p => ({ ...p, current: !p.current }))}
        />

        <PwdInput
          label="New Password"
          field="next"
          value={form.next}
          show={show.next}
          onChange={v => setForm(p => ({ ...p, next: v }))}
          onToggle={() => setShow(p => ({ ...p, next: !p.next }))}
        />

        {/* Strength meter */}
        {form.next.length > 0 && (
          <div className="space-y-1 -mt-2">
            <div className="flex gap-1">
              {[1,2,3,4].map(i => (
                <div
                  key={i}
                  className="flex-1 h-1 rounded-full transition-all duration-300"
                  style={{ background: i <= score ? strengthColor : '#e5e7eb' }}
                />
              ))}
            </div>
            <div className="text-xs font-medium" style={{ color: strengthColor }}>
              {strengthLabel}
            </div>
          </div>
        )}

        <PwdInput
          label="Confirm New Password"
          field="confirm"
          value={form.confirm}
          show={show.confirm}
          onChange={v => setForm(p => ({ ...p, confirm: v }))}
          onToggle={() => setShow(p => ({ ...p, confirm: !p.confirm }))}
          error={form.confirm && form.next !== form.confirm ? 'Passwords do not match' : ''}
          success={form.confirm && form.next === form.confirm && form.next.length >= 8 ? 'Passwords match' : ''}
        />

        <div className="pt-1">
          <Button type="submit" variant="primary" disabled={loading}>
            {loading
              ? <><i className="fas fa-spinner fa-spin mr-2" />Updating…</>
              : <><i className="fas fa-key mr-2" />Update Password</>}
          </Button>
        </div>
      </form>

      {/* Tips */}
      <div className="border-t border-border pt-5">
        <p className="text-xs font-semibold text-foreground mb-3">Password tips</p>
        <ul className="space-y-1.5 text-xs text-muted-foreground">
          {[
            'At least 8 characters long',
            'Mix of uppercase and lowercase letters',
            'Include at least one number (0–9)',
            'Add a special character (!@#$%^&*)',
          ].map(tip => (
            <li key={tip} className="flex items-center gap-2">
              <i className="fas fa-circle-check text-green-500 text-[0.6rem]" />
              {tip}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const DEFAULT_NOTIF_PREFS = { visitReminders: true, planUpdates: true, newAssignments: false };

function NotificationsPanel() {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saved, setSaved]     = useState(DEFAULT_NOTIF_PREFS); // last-saved-from-server baseline
  const [prefs, setPrefs]     = useState(DEFAULT_NOTIF_PREFS);
  const [saving, setSaving]   = useState(false);

  useEffect(() => {
    let cancelled = false;
    getNotificationPreferences()
      .then((data) => { if (!cancelled) { setSaved(data); setPrefs(data); } })
      .catch((err) => { if (!cancelled) showToast(err.message || 'Failed to load notification preferences.', 'error'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = NOTIF_OPTIONS.some(({ key }) => prefs[key] !== saved[key]);

  function toggle(key) {
    setPrefs(prev => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const updated = await updateNotificationPreferences(prefs);
      setSaved(updated);
      setPrefs(updated);
      showToast('Notification preferences saved.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save notification preferences.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    setPrefs(DEFAULT_NOTIF_PREFS);
  }

  const enabledCount = Object.values(prefs).filter(Boolean).length;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">
        <i className="fas fa-spinner fa-spin mr-2" />Loading preferences…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionTitle sub="Choose which in-app notifications you want to receive.">
        Notification Preferences
      </SectionTitle>

      {/* Summary chip */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <i className="fas fa-bell-slash text-[0.7rem]" />
        <span>{enabledCount} of {NOTIF_OPTIONS.length} notifications enabled</span>
      </div>

      {/* Toggle list */}
      <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
        {NOTIF_OPTIONS.map(({ key, label, desc }) => (
          <div
            key={key}
            className={`flex items-center justify-between px-4 py-4 transition-colors ${prefs[key] ? 'bg-primary/5' : 'bg-card'}`}
          >
            <div className="flex items-start gap-3 flex-1 min-w-0 pr-4">
              <div className={`mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${prefs[key] ? 'bg-primary/15' : 'bg-muted'}`}>
                <i className={`fas fa-bell text-xs ${prefs[key] ? 'text-primary' : 'text-muted-foreground'}`} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-foreground">{label}</div>
                <div className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{desc}</div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs[key]}
              onClick={() => toggle(key)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
                ${prefs[key] ? 'bg-primary' : 'bg-border'}`}
              aria-label={`Toggle ${label}`}
            >
              <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 ${prefs[key] ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between pt-2">
        <button
          type="button"
          onClick={handleReset}
          className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 transition-colors"
        >
          Reset to defaults
        </button>
        <Button variant="primary" onClick={handleSave} disabled={!dirty || saving}>
          <i className="fas fa-save mr-2" />
          {saving ? 'Saving…' : dirty ? 'Save Changes' : 'Saved'}
        </Button>
      </div>
    </div>
  );
}

// ── API Configuration (MySoil Partner API) ───────────────────────────────────

const DEFAULT_MYSOIL_BASE_URL = 'https://api.mysoil.info/api/v1/partner';

// Pretty-print the raw body when it is JSON; otherwise show it untouched.
function prettyBody(raw) {
  try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw; }
}

function ApiConfigPanel() {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [saved,   setSaved]   = useState(null);          // last config from server
  const [form,    setForm]    = useState({ baseUrl: DEFAULT_MYSOIL_BASE_URL, apiKey: '', isActive: true, baseAmount: '100' });
  const [showKey, setShowKey] = useState(false);
  const [calling, setCalling] = useState(null);          // 'me' | 'crops' | null
  const [result,  setResult]  = useState(null);          // raw response from /test-call

  useEffect(() => {
    let cancelled = false;
    getMysoilApiConfig()
      .then((cfg) => {
        if (cancelled) return;
        setSaved(cfg);
        setForm({ baseUrl: cfg.baseUrl || DEFAULT_MYSOIL_BASE_URL, apiKey: '', isActive: cfg.isActive, baseAmount: String(cfg.baseAmount ?? 100) });
      })
      .catch((err) => { if (!cancelled) showToast(err.message || 'Failed to load API configuration.', 'error'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSave() {
    if (!form.baseUrl.trim().startsWith('https://')) {
      showToast('Base URL must start with https://', 'error');
      return;
    }
    const amount = Number(form.baseAmount);
    if (!(amount > 0) || amount > 100000 || Math.round(amount * 100) !== amount * 100) {
      showToast('Base amount must be greater than 0 (max 1,00,000) with up to 2 decimals.', 'error');
      return;
    }
    setSaving(true);
    try {
      // Only send the key if the user typed one — blank keeps the stored key.
      await saveMysoilApiConfig({
        baseUrl:  form.baseUrl.trim(),
        isActive: form.isActive,
        baseAmount: amount,
        ...(form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}),
      });
      const cfg = await getMysoilApiConfig();
      setSaved(cfg);
      setForm((f) => ({ ...f, baseUrl: cfg.baseUrl, apiKey: '', baseAmount: String(cfg.baseAmount) }));
      showToast('API configuration saved.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save API configuration.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleCall(endpoint) {
    setCalling(endpoint);
    setResult(null);
    try {
      setResult(await testMysoilApiCall(endpoint));
    } catch (err) {
      showToast(err.message || 'Test call failed.', 'error');
    } finally {
      setCalling(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">
        <i className="fas fa-spinner fa-spin mr-2" />Loading API configuration…
      </div>
    );
  }

  const canCall = saved?.hasApiKey && saved?.baseUrl;
  const inputCls = 'w-full h-9 px-3 rounded-lg border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring';

  return (
    <div className="space-y-6">
      <SectionTitle sub="MySoil Partner API used by My Soil Test. The key stays on the server and is never shown in full.">
        API Configuration
      </SectionTitle>

      <div className="space-y-4 max-w-xl">
        <div>
          <label className="block text-xs font-semibold mb-1.5 text-foreground">Base URL</label>
          <input
            type="url"
            value={form.baseUrl}
            onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))}
            placeholder={DEFAULT_MYSOIL_BASE_URL}
            className={inputCls}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5 text-foreground">
            API Key
            {saved?.mode && (
              <span className={`ml-2 px-1.5 py-0.5 rounded text-[0.6rem] font-bold uppercase ${saved.mode === 'live' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                {saved.mode} key
              </span>
            )}
          </label>
          <div className="relative flex items-center">
            <input
              type={showKey ? 'text' : 'password'}
              value={form.apiKey}
              onChange={(e) => setForm((f) => ({ ...f, apiKey: e.target.value }))}
              placeholder={saved?.hasApiKey ? `${saved.apiKeyMasked} (leave blank to keep)` : 'msk_test_… or msk_live_…'}
              autoComplete="off"
              className={`${inputCls} pr-9`}
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowKey((s) => !s)}
              className="absolute right-2.5 text-muted-foreground hover:text-foreground transition-colors"
            >
              <i className={`fas fa-eye${showKey ? '-slash' : ''} text-xs`} />
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5 text-foreground" htmlFor="mysoil-base-amount">Soil test base amount</label>
          <div className="flex items-stretch rounded-lg border border-input bg-card overflow-hidden focus-within:ring-1 focus-within:ring-ring max-w-[12rem]">
            <span className="px-3 flex items-center text-sm font-semibold text-muted-foreground bg-muted/50 border-r border-input">₹</span>
            <input
              id="mysoil-base-amount"
              type="number" step="0.01" min="0.01" inputMode="decimal"
              value={form.baseAmount}
              onChange={(e) => setForm((f) => ({ ...f, baseAmount: e.target.value }))}
              className="flex-1 min-w-0 h-9 px-3 text-sm bg-transparent outline-none"
            />
          </div>
          <p className="text-xs text-muted-foreground mt-1.5">Price of one soil test. Shown in the New Soil Test order summary and used for the UPI QR code.</p>
        </div>

        <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
            className="w-4 h-4 accent-green-700"
          />
          Enabled
        </label>

        <Button variant="primary" onClick={handleSave} disabled={saving}>
          {saving ? <><i className="fas fa-spinner fa-spin mr-2" />Saving…</> : <><i className="fas fa-save mr-2" />Save</>}
        </Button>
      </div>

      {/* Test call */}
      <div className="border-t border-border pt-5 space-y-3">
        <div>
          <p className="text-sm font-bold text-foreground">Test the connection</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Makes one read-only call with the saved key and shows the raw response. Reports are never ordered from here.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => handleCall('me')} disabled={!canCall || !!calling}>
            {calling === 'me' ? <i className="fas fa-spinner fa-spin mr-2" /> : <i className="fas fa-id-badge mr-2" />}
            GET /me
          </Button>
          <Button variant="outline" onClick={() => handleCall('crops')} disabled={!canCall || !!calling}>
            {calling === 'crops' ? <i className="fas fa-spinner fa-spin mr-2" /> : <i className="fas fa-wheat-awn mr-2" />}
            GET /crops
          </Button>
        </div>
        {!canCall && <p className="text-xs text-muted-foreground">Save a Base URL and API key to enable test calls.</p>}

        {result && (
          <div className="rounded-xl border border-border overflow-hidden">
            <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-xs font-semibold ${result.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>
              <span>{result.request.method} {result.request.url}</span>
              <span>Status: {result.status_code ?? 'no response'}</span>
              <span>{result.elapsed_ms} ms</span>
            </div>
            {Object.keys(result.headers).length > 0 && (
              <pre className="px-4 py-2 text-[0.7rem] bg-muted/40 border-b border-border overflow-x-auto">
                {Object.entries(result.headers).map(([k, v]) => `${k}: ${v}`).join('\n')}
              </pre>
            )}
            <pre className="px-4 py-3 text-[0.72rem] leading-relaxed bg-gray-900 text-green-200 overflow-auto max-h-96">
              {prettyBody(result.body)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Payment Gateway (Razorpay) ────────────────────────────────────────────────

function RazorpayConfigPanel() {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [saved,   setSaved]   = useState(null);          // last config from server
  const [form,    setForm]    = useState({ keyId: '', keySecret: '', isActive: false });
  const [showSecret, setShowSecret] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getRazorpayConfig()
      .then((cfg) => {
        if (cancelled) return;
        setSaved(cfg);
        setForm({ keyId: cfg.keyId || '', keySecret: '', isActive: cfg.isActive });
      })
      .catch((err) => { if (!cancelled) showToast(err.message || 'Failed to load payment gateway configuration.', 'error'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSave() {
    const keyId = form.keyId.trim();
    if (keyId && !/^rzp_(test|live)_/.test(keyId)) {
      showToast('Key ID must start with rzp_test_ or rzp_live_', 'error');
      return;
    }
    setSaving(true);
    try {
      // Only send the secret if the user typed one — blank keeps the stored secret.
      await saveRazorpayConfig({
        keyId,
        isActive: form.isActive,
        ...(form.keySecret.trim() ? { keySecret: form.keySecret.trim() } : {}),
      });
      const cfg = await getRazorpayConfig();
      setSaved(cfg);
      setForm({ keyId: cfg.keyId || '', keySecret: '', isActive: cfg.isActive });
      showToast('Payment gateway configuration saved.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save payment gateway configuration.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">
        <i className="fas fa-spinner fa-spin mr-2" />Loading payment gateway configuration…
      </div>
    );
  }

  const inputCls = 'w-full h-9 px-3 rounded-lg border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring';

  return (
    <div className="space-y-6">
      <SectionTitle sub="Razorpay credentials used to collect payment for soil tests. The secret stays on the server and is never shown in full.">
        Payment Gateway
      </SectionTitle>

      <div className="space-y-4 max-w-xl">
        <div>
          <label className="block text-xs font-semibold mb-1.5 text-foreground">
            Key ID
            {saved?.mode && (
              <span className={`ml-2 px-1.5 py-0.5 rounded text-[0.6rem] font-bold uppercase ${saved.mode === 'live' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                {saved.mode} mode
              </span>
            )}
          </label>
          <input
            type="text"
            value={form.keyId}
            onChange={(e) => setForm((f) => ({ ...f, keyId: e.target.value }))}
            placeholder="rzp_test_… or rzp_live_…"
            autoComplete="off"
            className={inputCls}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5 text-foreground">Key Secret</label>
          <div className="relative flex items-center">
            <input
              type={showSecret ? 'text' : 'password'}
              value={form.keySecret}
              onChange={(e) => setForm((f) => ({ ...f, keySecret: e.target.value }))}
              placeholder={saved?.hasKeySecret ? `${saved.keySecretMasked} (leave blank to keep)` : 'Enter the key secret'}
              autoComplete="off"
              className={`${inputCls} pr-9`}
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowSecret((s) => !s)}
              className="absolute right-2.5 text-muted-foreground hover:text-foreground transition-colors"
            >
              <i className={`fas fa-eye${showSecret ? '-slash' : ''} text-xs`} />
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
            className="w-4 h-4 accent-green-700"
          />
          Enabled
        </label>

        <Button variant="primary" onClick={handleSave} disabled={saving}>
          {saving ? <><i className="fas fa-spinner fa-spin mr-2" />Saving…</> : <><i className="fas fa-save mr-2" />Save</>}
        </Button>
      </div>
    </div>
  );
}

// ── WhatsApp Sharing (WhatsApp Business Cloud API) ────────────────────────────

function WhatsAppConfigPanel() {
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [saved,   setSaved]   = useState(null);          // last config from server
  const [form,    setForm]    = useState({
    phoneNumberId: '', accessToken: '', templateName: '', otpTemplateName: '', templateLanguage: 'en', portalBaseUrl: '', isActive: false,
  });
  const [showToken, setShowToken] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getWhatsappConfig()
      .then((cfg) => {
        if (cancelled) return;
        setSaved(cfg);
        setForm({
          phoneNumberId: cfg.phoneNumberId || '', accessToken: '', templateName: cfg.templateName || '',
          otpTemplateName: cfg.otpTemplateName || '',
          templateLanguage: cfg.templateLanguage || 'en', portalBaseUrl: cfg.portalBaseUrl || '', isActive: cfg.isActive,
        });
      })
      .catch((err) => { if (!cancelled) showToast(err.message || 'Failed to load WhatsApp configuration.', 'error'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSave() {
    if (form.portalBaseUrl.trim() && !form.portalBaseUrl.trim().startsWith('https://')) {
      showToast('Portal URL must start with https://', 'error');
      return;
    }
    setSaving(true);
    try {
      // Only send the token if the user typed one — blank keeps the stored token.
      await saveWhatsappConfig({
        phoneNumberId: form.phoneNumberId.trim(),
        templateName: form.templateName.trim(),
        otpTemplateName: form.otpTemplateName.trim(),
        templateLanguage: form.templateLanguage.trim() || 'en',
        portalBaseUrl: form.portalBaseUrl.trim(),
        isActive: form.isActive,
        ...(form.accessToken.trim() ? { accessToken: form.accessToken.trim() } : {}),
      });
      const cfg = await getWhatsappConfig();
      setSaved(cfg);
      setForm({
        phoneNumberId: cfg.phoneNumberId || '', accessToken: '', templateName: cfg.templateName || '',
        otpTemplateName: cfg.otpTemplateName || '',
        templateLanguage: cfg.templateLanguage || 'en', portalBaseUrl: cfg.portalBaseUrl || '', isActive: cfg.isActive,
      });
      showToast('WhatsApp configuration saved.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save WhatsApp configuration.', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">
        <i className="fas fa-spinner fa-spin mr-2" />Loading WhatsApp configuration…
      </div>
    );
  }

  const inputCls = 'w-full h-9 px-3 rounded-lg border border-input bg-card text-sm focus:outline-none focus:ring-1 focus:ring-ring';

  return (
    <div className="space-y-6">
      <SectionTitle sub="WhatsApp Business (Cloud API) credentials used to share soil test report links with farmers. The access token stays on the server and is never shown in full.">
        WhatsApp Sharing
      </SectionTitle>

      <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-blue-50 border border-blue-100 text-xs text-blue-700">
        <i className="fas fa-circle-info shrink-0 mt-0.5" />
        Two separate approved templates are needed: the report-link template has exactly 2 body variables (farmer's name, then the link); the OTP template below has exactly 1 (the code).
      </div>

      <div className="space-y-4 max-w-xl">
        <div>
          <label className="block text-xs font-semibold mb-1.5 text-foreground">Phone Number ID</label>
          <input
            type="text"
            value={form.phoneNumberId}
            onChange={(e) => setForm((f) => ({ ...f, phoneNumberId: e.target.value }))}
            placeholder="e.g. 109876543210987"
            autoComplete="off"
            className={inputCls}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5 text-foreground">Access Token</label>
          <div className="relative flex items-center">
            <input
              type={showToken ? 'text' : 'password'}
              value={form.accessToken}
              onChange={(e) => setForm((f) => ({ ...f, accessToken: e.target.value }))}
              placeholder={saved?.hasAccessToken ? `${saved.accessTokenMasked} (leave blank to keep)` : 'System User permanent access token'}
              autoComplete="off"
              className={`${inputCls} pr-9`}
            />
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowToken((s) => !s)}
              className="absolute right-2.5 text-muted-foreground hover:text-foreground transition-colors"
            >
              <i className={`fas fa-eye${showToken ? '-slash' : ''} text-xs`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-foreground">Report-link template name</label>
            <input
              type="text"
              value={form.templateName}
              onChange={(e) => setForm((f) => ({ ...f, templateName: e.target.value }))}
              placeholder="e.g. soil_report_ready"
              autoComplete="off"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-foreground">Language</label>
            <input
              type="text"
              value={form.templateLanguage}
              onChange={(e) => setForm((f) => ({ ...f, templateLanguage: e.target.value }))}
              placeholder="en"
              autoComplete="off"
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5 text-foreground">Farmer-portal OTP template name</label>
          <input
            type="text"
            value={form.otpTemplateName}
            onChange={(e) => setForm((f) => ({ ...f, otpTemplateName: e.target.value }))}
            placeholder="e.g. farmer_login_otp"
            autoComplete="off"
            className={inputCls}
          />
          <p className="text-xs text-muted-foreground mt-1.5">
            A separate approved template with exactly 1 body variable (the 6-digit code) — used when a farmer logs into the self-service portal. Leave blank to keep logging the code server-side only (dev mode).
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5 text-foreground">Portal URL</label>
          <input
            type="url"
            value={form.portalBaseUrl}
            onChange={(e) => setForm((f) => ({ ...f, portalBaseUrl: e.target.value }))}
            placeholder="https://portal.example.org"
            className={inputCls}
          />
          <p className="text-xs text-muted-foreground mt-1.5">Used to build the report link sent to farmers.</p>
        </div>

        <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
            className="w-4 h-4 accent-green-700"
          />
          Enabled
        </label>

        <Button variant="primary" onClick={handleSave} disabled={saving}>
          {saving ? <><i className="fas fa-spinner fa-spin mr-2" />Saving…</> : <><i className="fas fa-save mr-2" />Save</>}
        </Button>
      </div>
    </div>
  );
}

// ── App update banner (Android shell only) ──────────────────────────────────
// The Android app is sideloaded, not distributed via Play Store, so it checks
// for its own updates. window.AndroidUpdater is injected by MainActivity.java
// and only exists inside the native app — this renders nothing on the web.

function AppUpdateBanner() {
  const isNative = typeof window !== 'undefined' && !!window.AndroidUpdater;
  const [status, setStatus] = useState('idle'); // idle | checking | available | downloading | installing | upToDate | failed
  const [latest, setLatest] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!isNative) return undefined;

    let cancelled = false;
    setStatus('checking');
    fetch('/app-updates/latest.json', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setLatest(data);
        const current = window.AndroidUpdater.getVersionCode();
        setStatus(data.versionCode > current ? 'available' : 'upToDate');
      })
      .catch(() => { if (!cancelled) setStatus('failed'); });

    window.onAndroidUpdateStatus = (s, msg) => {
      setStatus(s);
      setMessage(msg || '');
    };
    return () => {
      cancelled = true;
      window.onAndroidUpdateStatus = null;
    };
  }, [isNative]);

  if (!isNative || ['idle', 'checking', 'upToDate'].includes(status)) return null;

  function handleUpdate() {
    if (!latest) return;
    window.AndroidUpdater.downloadAndInstall(new URL(latest.apkUrl, window.location.origin).href);
  }

  return (
    <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-blue-50 border border-blue-200">
      <i className="fas fa-rocket text-blue-600 shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-bold text-blue-800">
          {status === 'available'   && `Update available — v${latest.versionName}`}
          {status === 'downloading' && 'Downloading update…'}
          {status === 'installing'  && 'Opening installer…'}
          {status === 'failed'      && 'Update failed'}
        </div>
        <div className="text-xs text-blue-700 mt-0.5">
          {status === 'available' && (latest.notes || 'A newer version of the app is ready to install.')}
          {status === 'failed'    && (message || 'Please try again, or check your connection.')}
          {status === 'downloading' && 'This can take a minute on a slow connection.'}
          {status === 'installing'  && 'Confirm the install screen when it appears.'}
        </div>
      </div>
      {status === 'available' && (
        <Button variant="primary" onClick={handleUpdate} className="shrink-0">
          <i className="fas fa-download mr-2" /> Update Now
        </Button>
      )}
      {(status === 'downloading' || status === 'installing') && (
        <i className="fas fa-spinner fa-spin text-blue-600 shrink-0" />
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const { currentUser, changePassword } = useAuth();
  const theme = useRoleTheme();
  const [activeTab, setActiveTab] = useState(getInitialTab);

  useEffect(() => {
    window.location.hash = activeTab;
  }, [activeTab]);

  const PANELS = {
    profile:       <ProfilePanel currentUser={currentUser} />,
    security:      <SecurityPanel changePassword={changePassword} />,
    notifications: <NotificationsPanel />,
    api:           <ApiConfigPanel />,
    payment:       <RazorpayConfigPanel />,
    whatsapp:      <WhatsAppConfigPanel />,
  };

  const visibleTabs = TABS.filter(t => !t.roles || t.roles.includes(currentUser?.role));

  return (
    <div id="page-settings" className="space-y-4">

      {/* Page header */}
      <div>
        <div className="text-xl font-bold text-foreground font-heading">Settings</div>
        <div className="text-sm text-muted-foreground mt-0.5">Account, security and notification preferences</div>
      </div>

      {/* Default-password warning */}
      {currentUser?.isDefaultPassword && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200">
          <i className="fas fa-triangle-exclamation text-amber-600 mt-0.5 shrink-0" />
          <div>
            <div className="text-sm font-bold text-amber-800">You are using the default password</div>
            <div className="text-xs text-amber-700 mt-0.5">
              Please update your password in the{' '}
              <button
                className="underline font-semibold"
                onClick={() => setActiveTab('security')}
              >
                Security
              </button>{' '}
              tab to secure your account.
            </div>
          </div>
        </div>
      )}

      {/* Tab layout */}
      <div className="flex flex-col sm:flex-row gap-5 items-start">

        {/* Sidebar tabs */}
        <nav className="w-full sm:w-44 shrink-0">
          <ul className="flex sm:flex-col gap-1 overflow-x-auto sm:overflow-visible">
            {visibleTabs.map(tab => {
              const active = activeTab === tab.id;
              return (
                <li key={tab.id} className="shrink-0">
                  <button
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all text-left
                      ${active
                        ? 'text-white shadow-sm'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    style={active ? { background: theme.accent } : {}}
                  >
                    <i className={`${tab.icon} text-xs w-4 text-center shrink-0`} />
                    <span>{tab.label}</span>
                    {active && (
                      <i className="fas fa-chevron-right ml-auto text-[0.6rem] opacity-70 hidden sm:block" />
                    )}
                  </button>
                </li>
              );
            })}
            <li className="shrink-0">
              <a
                href={HELP_LINK.href}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all text-left text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <i className={`${HELP_LINK.icon} text-xs w-4 text-center shrink-0`} />
                <span>{HELP_LINK.label}</span>
                <i className="fas fa-arrow-up-right-from-square ml-auto text-[0.6rem] opacity-50 hidden sm:block" />
              </a>
            </li>
          </ul>
        </nav>

        {/* Panel */}
        <div className="flex-1 min-w-0 bg-white rounded-2xl border border-border shadow-sm p-6">
          {visibleTabs.some(t => t.id === activeTab) ? PANELS[activeTab] : PANELS.profile}
        </div>

      </div>
    </div>
  );
}
