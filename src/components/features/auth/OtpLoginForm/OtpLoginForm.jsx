import { useRef, useState } from 'react';
import { useOtpTimer } from '@hooks/useOtpTimer';
import { useToast }    from '@hooks/useToast';
import { useAuth }     from '@context/AuthContext';
import { APP_CONFIG }  from '@constants/appConfig';

const OTP_LENGTH = APP_CONFIG.otp.lengthDigits;

/**
 * OtpLoginForm — two-step OTP authentication flow.
 *
 * @param {Function} onSuccess - Called after successful OTP verification.
 */
export default function OtpLoginForm({ onSuccess }) {
  const { showToast } = useToast();
  const { sendOtp, verifyOtp } = useAuth();

  const [step,          setStep]          = useState(1); // 1 = enter mobile, 2 = enter OTP
  const [otpMobile,     setOtpMobile]     = useState('');
  const [otpDigits,     setOtpDigits]     = useState(Array(OTP_LENGTH).fill(''));
  const [mobileError,   setMobileError]   = useState('');
  const [isSending,     setIsSending]     = useState(false);
  const [isVerifying,   setIsVerifying]   = useState(false);
  const [devOtp,        setDevOtp]        = useState(null); // shown only when no SMS gateway send is actually wired up

  const inputRefs = useRef([]);

  // No initial duration — the timer only ever starts once the server tells
  // us the real OTP TTL (see handleSendOtp/handleResend below).
  const { formattedTime, isExpired, startTimer } = useOtpTimer(
    0,
    () => showToast('OTP expired. Please request a new one.', 'warning')
  );

  /* ── Step 1: Send OTP ─────────────────────────────────── */
  async function handleSendOtp() {
    if (!otpMobile || !/^\d{10}$/.test(otpMobile)) {
      setMobileError('Enter a valid 10-digit mobile number.');
      return;
    }
    setMobileError('');
    setIsSending(true);
    const result = await sendOtp(otpMobile);
    setIsSending(false);
    if (result.success) {
      setDevOtp(result.devOtp);
      setOtpDigits(result.devOtp ? result.devOtp.split('') : Array(OTP_LENGTH).fill(''));
      setStep(2);
      startTimer(result.expiresIn);
      showToast(result.devOtp ? 'Temporary pass generated below.' : `OTP sent to ${otpMobile}`, 'success');
    } else {
      setMobileError(result.error);
      showToast(result.error, 'error');
    }
  }

  /* ── OTP box keyboard navigation ─────────────────────── */
  function handleOtpChange(index, value) {
    if (!/^\d?$/.test(value)) return;
    const updated = [...otpDigits];
    updated[index] = value;
    setOtpDigits(updated);
    if (value && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpKeyDown(index, e) {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  function handleOtpPaste(e) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (pasted.length === OTP_LENGTH) {
      setOtpDigits(pasted.split(''));
      inputRefs.current[OTP_LENGTH - 1]?.focus();
    }
    e.preventDefault();
  }

  /* ── Step 2: Verify OTP ───────────────────────────────── */
  async function handleVerifyOtp() {
    const otp = otpDigits.join('');
    if (otp.length < OTP_LENGTH) {
      showToast('Please enter all 6 OTP digits.', 'warning');
      return;
    }
    setIsVerifying(true);
    const result = await verifyOtp(otpMobile, otp);
    setIsVerifying(false);
    if (result.success) {
      showToast('OTP verified. Welcome back!', 'success');
      onSuccess?.();
    } else {
      showToast(result.error, 'error');
    }
  }

  async function handleResend() {
    setOtpDigits(Array(OTP_LENGTH).fill(''));
    setDevOtp(null);
    const result = await sendOtp(otpMobile);
    if (result.success) {
      setDevOtp(result.devOtp);
      setOtpDigits(result.devOtp ? result.devOtp.split('') : Array(OTP_LENGTH).fill(''));
      startTimer(result.expiresIn);
      showToast(result.devOtp ? 'Temporary pass generated below.' : `OTP resent to ${otpMobile}`, 'success');
    } else {
      showToast(result.error, 'error');
    }
  }

  /* ── Step 1 UI ─────────────────────────────────────── */
  if (step === 1) {
    return (
      <div id="panelOtp" className="space-y-4">
        <div>
          <label className="block text-xs font-semibold mb-1.5 text-foreground" htmlFor="otpMobile">Mobile Number</label>
          <div className="relative flex items-center">
            <i className="fas fa-mobile-alt absolute left-3 text-muted-foreground text-sm pointer-events-none" aria-hidden="true" />
            <input
              type="tel"
              id="otpMobile"
              className={`w-full pl-9 pr-3 py-2 h-9 rounded-lg border text-sm bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors ${mobileError ? 'border-destructive' : 'border-input'}`}
              placeholder="10-digit registered mobile"
              maxLength={10}
              inputMode="numeric"
              autoComplete="tel"
              value={otpMobile}
              onChange={(e) => { setOtpMobile(e.target.value); setMobileError(''); }}
            />
          </div>
          {mobileError && <p className="text-destructive text-xs mt-1">{mobileError}</p>}
          <p className="text-muted-foreground text-xs mt-1">OTP will be sent to this number via SMS</p>
        </div>

        <button
          type="button"
          className="w-full flex items-center justify-center gap-2 h-10 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-green-900 disabled:opacity-60 disabled:pointer-events-none transition-colors"
          onClick={handleSendOtp}
          disabled={isSending}
          aria-busy={isSending}
        >
          {isSending
            ? <><i className="fas fa-spinner fa-spin" aria-hidden="true" /> Sending…</>
            : <><i className="fas fa-paper-plane" aria-hidden="true" /> Send OTP</>
          }
        </button>
      </div>
    );
  }

  /* ── Step 2 UI ─────────────────────────────────────── */
  return (
    <div className="space-y-4">
      {/* Sent confirmation strip */}
      {devOtp ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center">
          <div className="text-[0.65rem] font-semibold text-amber-700 uppercase tracking-wide">
            <i className="fas fa-flask mr-1" aria-hidden="true" />Temporary pass (SMS gateway not set up yet)
          </div>
          <div className="text-2xl font-extrabold text-amber-900 tracking-[0.3em] mt-1">{devOtp}</div>
          <p className="text-[0.65rem] text-amber-700 mt-1">Already filled in below.</p>
        </div>
      ) : (
        <div className="flex items-center gap-3 p-3 bg-green-50 border border-green-200 rounded-xl">
          <i className="fas fa-check-circle text-green-600 text-lg shrink-0" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-green-800">OTP Sent Successfully</div>
            <div className="text-xs text-green-700">
              Sent to <span className="font-bold">{otpMobile}</span>
            </div>
          </div>
          <button
            type="button"
            className="text-xs font-semibold text-primary hover:underline shrink-0"
            onClick={() => setStep(1)}
          >
            Change
          </button>
        </div>
      )}

      {/* OTP digit boxes */}
      <div>
        <label className="block text-xs font-semibold mb-2 text-foreground">Enter {OTP_LENGTH}-digit OTP</label>
        <div className="flex gap-2 justify-center" onPaste={handleOtpPaste} aria-label="OTP input">
          {otpDigits.map((digit, idx) => (
            <input
              key={idx}
              ref={(el) => (inputRefs.current[idx] = el)}
              className="otp-box"
              type="text"
              maxLength={1}
              inputMode="numeric"
              pattern="[0-9]"
              value={digit}
              onChange={(e) => handleOtpChange(idx, e.target.value)}
              onKeyDown={(e) => handleOtpKeyDown(idx, e)}
              aria-label={`OTP digit ${idx + 1}`}
            />
          ))}
        </div>
      </div>

      {/* Timer + resend */}
      <div className="flex items-center justify-between text-xs">
        {!isExpired
          ? <span className="text-muted-foreground">OTP expires in <span className="font-bold text-primary">{formattedTime}</span></span>
          : <span className="text-destructive font-medium">OTP expired</span>
        }
        <button
          type="button"
          className="text-primary font-semibold hover:underline disabled:text-muted-foreground disabled:no-underline disabled:pointer-events-none"
          onClick={handleResend}
          disabled={!isExpired}
        >
          <i className="fas fa-redo" aria-hidden="true" /> Resend OTP
        </button>
      </div>

      <button
        type="button"
        className="w-full flex items-center justify-center gap-2 h-10 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-green-900 disabled:opacity-60 disabled:pointer-events-none transition-colors"
        onClick={handleVerifyOtp}
        disabled={isVerifying || isExpired}
        aria-busy={isVerifying}
      >
        {isVerifying
          ? <><i className="fas fa-spinner fa-spin" aria-hidden="true" /> Verifying…</>
          : <><i className="fas fa-shield-alt" aria-hidden="true" /> Verify &amp; Sign In</>
        }
      </button>
    </div>
  );
}
