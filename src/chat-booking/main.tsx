// Mounts the chat booking into <div id="chatBooking"> on the homepage.
// Service pages link here with ?airport=<name> to highlight that airport;
// My Account's "Book This Trip Again" links with ?rebook=<booking id>.
import { createRoot } from 'react-dom/client';
import { ChatBooking } from './ChatBooking';

// "Book Your Transfer" / "Book Now" links go to #quote. Left to the browser,
// the box's top lines up with the top of the screen, under the fixed header.
// Instead, put the box in the middle of the space below the header (or just
// under the header when the box is taller than that space).
function centreBooking(smooth: boolean) {
  const box = document.getElementById('quote');
  if (!box) return;
  const header = document.getElementById('siteHeader');
  const bar = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  const screen = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const r = box.getBoundingClientRect();
  const space = screen - bar;
  const gap = r.height < space ? (space - r.height) / 2 : 12;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: Math.max(0, window.scrollY + r.top - bar - gap), behavior: smooth && !reduced ? 'smooth' : 'auto' });
}

function isBookingLink(a: HTMLAnchorElement) {
  try {
    const u = new URL(a.href, location.href);
    return u.hash === '#quote' && u.pathname === location.pathname && u.search === location.search;
  } catch { return false; }
}

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target instanceof Element ? (e.target.closest('a[href]') as HTMLAnchorElement | null) : null;
  if (!a || !isBookingLink(a) || !document.getElementById('quote')) return;
  e.preventDefault();
  try { history.replaceState(null, '', '#quote'); } catch { /* ignore */ }
  // Let the mobile menu close (and unlock scrolling) first.
  requestAnimationFrame(() => centreBooking(true));
});

function mount() {
  const el = document.getElementById('chatBooking');
  if (!el) return;
  const qs = new URLSearchParams(location.search);
  el.innerHTML = '';
  createRoot(el).render(<ChatBooking preselectAirport={qs.get('airport') || undefined} rebookId={qs.get('rebook') || undefined} />);
  // Arriving from another page at /#quote: the browser jumped before the chat
  // was drawn, so place the box properly once it is there.
  if (location.hash === '#quote') {
    requestAnimationFrame(() => centreBooking(false));
    setTimeout(() => centreBooking(true), 350);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
else mount();
