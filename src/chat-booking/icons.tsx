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
export const IconStar = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>
);
export const IconCheck = () => (
  <svg {...base} width={16} height={16} strokeWidth={2.2}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);
export const IconShield = () => (
  <svg {...base} width={16} height={16}><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z" /><path d="m9 12 2 2 4-4" /></svg>
);
/** Passengers and suitcases, on the vehicle cards. */
export const IconPeople = () => (
  <svg {...base} width={18} height={18}><circle cx="9" cy="8" r="3.4" /><path d="M2.8 20c.4-3.8 2.8-5.8 6.2-5.8s5.8 2 6.2 5.8M16 4.9a3.4 3.4 0 0 1 0 6.2M18 14.7c1.9.8 3 2.5 3.2 5.3" /></svg>
);
export const IconBag = () => (
  <svg {...base} width={18} height={18}><rect x="5" y="7" width="14" height="13" rx="2" /><path d="M9 7V4.5h6V7M9.5 11v5M14.5 11v5" /></svg>
);
// Line drawings for Standard: no particular car is promised, so no photo of one.
const art = { viewBox: '0 0 120 50', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false' } as const;
export const CarStandard = () => (
  <svg {...art}><path d="M20 38H11c-3 0-5-2-5-5v-3c0-4 3-6 7-7l17-3 13-9c3-2 6-3 10-3h18c5 0 9 1 13 4l12 9 11 2c4 1 6 4 6 8v2c0 3-2 5-5 5h-8M38 38h42" /><path d="M34 20l11-7c2-1 4-2 7-2h6v10H33M63 11h9c4 0 7 1 10 3l8 7H63z" /><circle cx="29" cy="38" r="8" /><circle cx="89" cy="38" r="8" /><circle cx="29" cy="38" r="2.5" /><circle cx="89" cy="38" r="2.5" /></svg>
);
export const CarLarge = () => (
  <svg {...art}><path d="M20 40h-9c-3 0-5-2-5-5v-6c0-4 2-6 6-7l11-3 13-11c3-3 6-4 10-4h52c5 0 8 2 10 6l4 12c1 2 1 4 1 6v7c0 3-2 5-5 5h-7M38 40h43" /><path d="M28 20l11-9c2-2 4-2 7-2h6v12H27M57 9h18v12H57zM80 9h15c3 0 4 1 5 3l4 9H80z" /><circle cx="29" cy="40" r="8" /><circle cx="90" cy="40" r="8" /><circle cx="29" cy="40" r="2.5" /><circle cx="90" cy="40" r="2.5" /></svg>
);
