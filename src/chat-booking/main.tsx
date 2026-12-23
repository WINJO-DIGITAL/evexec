// Mounts the booking form on /book (<div id="chatBooking">).
// ?airport=<name> starts with that airport chosen (price cards, airport pages);
// ?rebook=<booking id> fills in a past trip ("Book This Trip Again").
import { createRoot } from 'react-dom/client';
import { BookPage } from './BookPage';

function mount() {
  const el = document.getElementById('chatBooking');
  if (!el) return;
  const qs = new URLSearchParams(location.search);
  el.innerHTML = '';
  createRoot(el).render(<BookPage preselectAirport={qs.get('airport') || undefined} rebookId={qs.get('rebook') || undefined} />);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
else mount();
