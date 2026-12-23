// Address box with Google Places suggestions (UK only). Whatever is typed is
// kept even if no suggestion is picked (a postcode, a new-build address), so
// the customer is never stuck. Without Google it is a plain text box.

import { useEffect, useRef, useState } from 'react';
import { pickedAddress } from './logic';
import { loadPlaces } from './site';

type Props = {
  value: string;
  onChange: (v: string) => void;
  onEnter?: () => void;
  placeholder: string;
  label: string;
  autoFocus?: boolean;
};

// On phones, focusing a box opens the keyboard and makes the page jump, so the
// customer taps the box themselves. Mouse and trackpad users get the cursor.
const canAutoFocus = () => !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

export function AddressInput({ value, onChange, onEnter, placeholder, label, autoFocus: wantFocus }: Props) {
  const autoFocus = Boolean(wantFocus) && canAutoFocus();
  const host = useRef<HTMLDivElement>(null);
  const plain = useRef<HTMLInputElement>(null);
  const [google, setGoogle] = useState(false);
  const latest = useRef(onChange);
  latest.current = onChange;
  const enter = useRef(onEnter);
  enter.current = onEnter;

  useEffect(() => {
    let cancelled = false;
    let el: any = null;
    loadPlaces().then((PAE) => {
      if (cancelled || !PAE || !host.current) return;
      // Don't swap the box while someone is typing in it.
      if (document.activeElement === plain.current && plain.current && plain.current.value) return;
      // UK addresses only (`includedRegionCodes` is the new widget's setting; the
      // old `componentRestrictions` is ignored by it).
      el = new PAE({ includedRegionCodes: ['gb'] });
      el.placeholder = placeholder;
      el.className = 'cb-places';
      el.setAttribute('aria-label', label);
      const typed = plain.current ? plain.current.value : '';
      if (typed) { try { el.value = typed; } catch { /* older versions */ } }
      let written = typed;
      el.addEventListener('input', (e: Event) => {
        const src = (e.composedPath && e.composedPath()[0]) as HTMLInputElement | undefined;
        const v = src && typeof src.value === 'string' ? src.value : (typeof el.value === 'string' ? el.value : '');
        written = v;
        latest.current(v);
      });
      el.addEventListener('keydown', (e: KeyboardEvent) => { if (e.key === 'Enter' && enter.current) setTimeout(() => enter.current && enter.current(), 0); });
      el.addEventListener('gmp-select', async (e: any) => {
        // The text they tapped is kept straight away, in case the lookup fails.
        const before = written;
        const shown = e.placePrediction && e.placePrediction.text ? String(e.placePrediction.text) : '';
        if (shown) latest.current(pickedAddress(before, shown));
        try {
          const place = e.placePrediction.toPlace();
          await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'types'] });
          latest.current(pickedAddress(before, shown, place.displayName || '', place.formattedAddress || '', place.types || []));
        } catch { /* keep what was typed */ }
        // On phones Google's suggestions open full screen; when they close,
        // bring the box (and its Continue button) back into view.
        setTimeout(() => { try { host.current && host.current.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { /* ignore */ } }, 250);
      });
      host.current.appendChild(el);
      setGoogle(true);
      if (autoFocus) setTimeout(() => { try { el.focus(); } catch { /* ignore */ } }, 50);
    });
    return () => { cancelled = true; if (el) el.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="cb-address">
      <div ref={host} />
      {!google && (
        <input
          ref={plain}
          className="cb-input"
          value={value}
          placeholder={placeholder}
          aria-label={label}
          autoComplete="street-address"
          autoFocus={autoFocus}
          onChange={(e: any) => onChange(e.currentTarget.value)}
          onKeyDown={(e: any) => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); } }}
        />
      )}
    </div>
  );
}
