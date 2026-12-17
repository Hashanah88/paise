/* ==========================================================================
   Paisa — Supabase client
   Publishable key is intended for browser use; row-level security protects data.
   Never put a service_role key in this file.
   ========================================================================== */

"use strict";

const SUPABASE_URL = "https://ecoizznyagupwgkixsid.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_4k6GFsW9V2xpuwfx8z7rtg_nhq-bHap";

if (typeof window.supabase === "undefined") {
  console.warn("Paisa: Supabase library did not load; cloud mode is unavailable.");
  window.PaisaSupabase = null;
} else {
  window.PaisaSupabase = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    }
  );
}
