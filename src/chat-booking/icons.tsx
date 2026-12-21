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
export const IconPhone = () => (
  <svg {...base} width={18} height={18}><path d="M5 4h3.5l1.6 4-2.1 1.3a11 11 0 0 0 5.7 5.7l1.3-2.1 4 1.6V18a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>
);
export const IconChat = () => (
  <svg {...base} width={18} height={18}><path d="M20 11.5a8 8 0 0 1-11.8 7L4 20l1.5-4.1A8 8 0 1 1 20 11.5Z" /></svg>
);
export const IconStar = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>
);
export const IconCheck = () => (
  <svg {...base} width={16} height={16} strokeWidth={2.2}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);
export const IconShield = () => (
  <svg {...base} width={16} height={16}><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z" /><path d="m9 12 2 2 4-4" /></svg>
);
