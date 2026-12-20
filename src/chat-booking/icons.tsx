// Small line icons (24px grid, 1.8 stroke, round caps) in the style of the
// rest of the site. Used instead of text symbols or emoji, which look different
// on every phone.

const base = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false' } as const;

/** Plane taking off (going to the airport). */
export const IconDepart = () => (
  <svg {...base}><path d="M2.5 19h19" /><path d="m3.6 12.9 2.2.6 1.9-1.9-2.5-3 1.3-.7 4.6 2.6 4.9-4.9a2 2 0 0 1 2.9 2.9l-4.9 4.9 2.6 4.6-.7 1.3-3-2.5-1.9 1.9.6 2.2" transform="translate(0 -3.5) scale(.95)" /></svg>
);
/** Plane landing (coming from the airport). */
export const IconArrive = () => (
  <svg {...base}><path d="M2.5 19h19" /><path d="m3 9.2 2.1.6 1.5-1.5-.4-1.2 1.2-.6 3.4 2.6 5.6-3.2a2 2 0 0 1 2 3.5l-5.6 3.2-2.6 3.8-1.3-.2-.2-1.7-4.2-1.6-1.6.9z" transform="translate(0 -1)" /></svg>
);
export const IconBack = () => (
  <svg {...base} width={14} height={14} strokeWidth={2.2}><path d="m15 5-7 7 7 7" /></svg>
);
export const IconClose = () => (
  <svg {...base} width={18} height={18} strokeWidth={2.2}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const IconNext = () => (
  <svg {...base} width={16} height={16} strokeWidth={2.2}><path d="m9 5 7 7-7 7" /></svg>
);
