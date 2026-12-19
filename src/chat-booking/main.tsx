// Mounts the chat booking into <div id="chatBooking"> on the homepage.
// Service pages link here with ?airport=<name> to highlight that airport;
// My Account's "Book This Trip Again" links with ?rebook=<booking id>.
import { createRoot } from 'react-dom/client';
import { ChatBooking } from './ChatBooking';

function mount() {
  const el = document.getElementById('chatBooking');
  if (!el) return;
  const qs = new URLSearchParams(location.search);
  el.innerHTML = '';
  createRoot(el).render(<ChatBooking preselectAirport={qs.get('airport') || undefined} rebookId={qs.get('rebook') || undefined} />);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
else mount();
