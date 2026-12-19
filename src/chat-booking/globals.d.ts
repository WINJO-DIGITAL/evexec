// Things the homepage provides on window (see index.html).
type EvexecSession = { access_token: string; user?: { email?: string; user_metadata?: Record<string, unknown> } } | null;

interface Window {
  evexecConfig?: () => Promise<Record<string, any>>;
  _evexecSession?: EvexecSession;
  _evexecSb?: { auth: { getSession: () => Promise<{ data: { session: EvexecSession } }> } } | null;
  google?: any;
  __evExecMapsReady?: () => void;
  EVEXEC_GOOGLE_MAPS_API_KEY?: string;
}
