// Supabase Auth settings for the portal (publishable key is public by design). Session is shared by all portal pages (same origin).
HubAuth.init({
  authUrl: "https://ytdacypygsfalkixhemj.supabase.co/auth/v1",
  apikey: "sb_publishable_jVSgQ2sSeDw1VIXD1GmL2Q__BAbIs9F",
  onAuthRequired: () => { window.dispatchEvent(new Event("hub-auth-required")); }
});
