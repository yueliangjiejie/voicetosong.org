"use client";
import { useEffect, useRef, useState } from 'react';
import { AUDIO_PRO_PREVIEW } from '@/lib/audio/pro-policy.mjs';

function supportReference(response: Response) {
  const reference = response.headers.get('X-Audio-Pro-Reference');
  return reference && /^[a-f0-9-]{36}$/.test(reference) ? ` Support reference: ${reference}.` : '';
}

type Access = { signed_in: boolean; pro: boolean; paid_through: string | null; cancel_at_period_end: boolean; sales_open: boolean };
export function useAudioPro() {
  const requestId = useRef(0);
  const alive = useRef(true);
  const billingLock = useRef(false);
  const [access, setAccess] = useState<Access | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [billing, setBilling] = useState(false);
  const refresh = async () => {
    const id = ++requestId.current;
    setRefreshing(true); setError('');
    try {
      const response = await fetch('/api/audio-pro/status', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error('Could not check PRO access. Your local files are kept.' + supportReference(response));
      const data = await response.json();
      if (data.product !== 'audio_tools_pro' || typeof data.pro !== 'boolean' || typeof data.signed_in !== 'boolean') throw new Error('Could not verify PRO access.');
      if (alive.current && id === requestId.current) setAccess(data);
    } catch (e) { if (alive.current && id === requestId.current) { setAccess(null); if (!AUDIO_PRO_PREVIEW) setError(e instanceof Error ? e.message : 'Could not check PRO access.'); } }
    finally { if (alive.current && id === requestId.current) setRefreshing(false); }
  };
  useEffect(() => { alive.current = true; void refresh(); return () => { alive.current = false; requestId.current++; }; }, []);
  useEffect(() => {
    if (AUDIO_PRO_PREVIEW) return;
    const onFocus = () => { void refresh(); };
    const interval = setInterval(onFocus, 60000);
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(interval); window.removeEventListener('focus', onFocus); };
  }, []);
  useEffect(() => {
    if (AUDIO_PRO_PREVIEW || !access?.paid_through) return;
    const remaining = Date.parse(access.paid_through) - Date.now();
    if (!Number.isFinite(remaining)) return;
    const timer = setTimeout(() => { setAccess(value => value ? { ...value, pro: false } : value); void refresh(); }, Math.max(0, Math.min(remaining + 50, 2147483647)));
    return () => clearTimeout(timer);
  }, [access?.paid_through]);
  const open = async (path: 'checkout' | 'portal') => {
    if (billingLock.current) return;
    billingLock.current = true; setBilling(true); setError('');
    try {
      const response = await fetch(`/api/audio-pro/${path}`, { method: 'POST', credentials: 'same-origin' });
      if (!alive.current) return;
      if (response.status === 401) { window.location.href = `/api/auth/google/start?return=${encodeURIComponent(window.location.pathname)}`; return; }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error === 'checkout_pending' ? 'A checkout is already pending. Use that checkout or retry in 30 minutes.' : 'Billing is unavailable. Nothing was unlocked; your local files are kept.' + supportReference(response));
      const target = new URL(path === 'portal' ? data.portal_url : data.checkout_url);
      if (target.protocol !== 'https:') throw new Error('Could not open billing securely.');
      window.location.href = target.href;
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'Could not open billing.'); }
    finally { billingLock.current = false; if (alive.current) setBilling(false); }
  };
  return { allowed: AUDIO_PRO_PREVIEW || Boolean(access?.pro && access.paid_through && Date.parse(access.paid_through) > Date.now()), access, error, working: refreshing || billing, refresh, open };
}
export default function AudioProAccess({ state }: { state: ReturnType<typeof useAudioPro> }) {
  return <section className="audio-pro-access" aria-label="Audio Tools PRO access">
    <strong>Audio Tools PRO · {AUDIO_PRO_PREVIEW ? 'Free feature preview' : state.access?.pro ? 'Active' : 'Free plan'}</strong>
    <p>{AUDIO_PRO_PREVIEW ? 'Try advanced exports, batch workflows, presets and the local library free while we finish testing. Checkout is closed.' : 'One PRO subscription covers all five audio tools. Your audio stays on this device; it does not sync to other devices.'}</p>
    {!AUDIO_PRO_PREVIEW ? <>
      {state.access?.paid_through ? <p>{state.access.cancel_at_period_end ? 'Cancelled renewal · access until ' : 'Paid through '}{new Date(state.access.paid_through).toLocaleDateString()}</p> : null}
      <button type="button" disabled={state.working} onClick={() => void state.refresh()}>Restore / check purchase</button>
      {state.access?.signed_in ? <button type="button" disabled={state.working} onClick={() => void state.open('portal')}>Manage billing / cancel renewal</button> : null}
      {!state.access?.pro && state.access?.sales_open ? <button type="button" disabled={state.working} onClick={() => void state.open('checkout')}>Get Audio Tools PRO</button> : null}
      <p>Expired PRO does not delete saved files. Existing library downloads remain available. Refund help: hello@voicetosong.org.</p>
    </> : null}
    {state.error ? <p role="alert">{state.error}</p> : null}
  </section>;
}
