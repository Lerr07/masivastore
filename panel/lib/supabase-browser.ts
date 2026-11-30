"use client";

// Klien Supabase untuk browser. Hanya dipakai untuk OAuth Google: setelah
// Supabase mengembalikan access_token, token itu ditukar jadi sesi panel di
// /api/auth/supabase. Sesi panel tetap satu-satunya yang berlaku di app ini.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function supabaseBrowser(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!client) {
    client = createClient(url, key, {
      auth: {
        persistSession: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    });
  }
  return client;
}
