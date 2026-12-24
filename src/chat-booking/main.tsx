// Mounts the booking form on /book (<div id="chatBooking">).
// ?airport=<name> starts with that airport chosen (price cards, airport pages);
// ?vehicle=standard|executive starts with that vehicle chosen (when there is a choice);
// ?rebook=<booking id> fills in a past trip ("Book This Trip Again").
import { createRoot } from 'react-dom/client';
import { BookPage } from './BookPage';

function mount() {
  const el = document.getElementById('chatBooking');
  if (!el) return;
  const qs = new URLSearchParams(location.search);
  const vehicle = qs.get('vehicle');
  el.innerHTML = '';
  createRoot(el).render(<BookPage preselectAirport={qs.get('airport') || undefined} rebookId={qs.get('rebook') || undefined}
    preselectVehicle={vehicle === 'standard' || vehicle === 'executive' ? vehicle : undefined} />);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
else mount();
