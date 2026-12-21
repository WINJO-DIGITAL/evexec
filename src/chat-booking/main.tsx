// Mounts the chat booking. On /book (<div id="chatBooking" data-mode="page">)
// it is the full booking page; anywhere else, the chat on its own.
// ?airport=<name> highlights that airport (price cards, airport pages);
// ?rebook=<booking id> fills in a past trip ("Book This Trip Again").
import { createRoot } from 'react-dom/client';
import { BookPage } from './BookPage';
import { ChatBooking } from './ChatBooking';

function mount() {
  const el = document.getElementById('chatBooking');
  if (!el) return;
  const qs = new URLSearchParams(location.search);
  const airport = qs.get('airport') || undefined;
  const rebook = qs.get('rebook') || undefined;
  el.innerHTML = '';
  createRoot(el).render(el.dataset.mode === 'page'
    ? <BookPage preselectAirport={airport} rebookId={rebook} />
    : <ChatBooking preselectAirport={airport} rebookId={rebook} />);
  if (airport || rebook) { try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ } }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
else mount();
