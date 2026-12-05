"use client";
// Browser side of accounts. Only on when the Supabase URL and anon key are set (Supabase mode);
// otherwise every helper is a no-op and people join by name, as before.
import { useEffect, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cleanSupabaseUrl } from "./sbUrl";

let client: SupabaseClient | null | undefined;

/** One shared browser client for realtime and sign-in, or null in local mode. */
export function browserSb(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = cleanSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anon = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  client = url && anon && !anon.includes("YOUR_") ? createClient(url, anon) : null;
  return client;
}

/** Headers that prove who is signed in, for calls to the Synapsis API. */
export async function authHeaders(): Promise<Record<string, string>> {
  const sb = browserSb();
  if (!sb) return {};
  const { data } = await sb.auth.getSession();
  const t = data.session?.access_token;
  return t ? { authorization: `Bearer ${t}` } : {};
}

export type Account = {
  /** Accounts are available on this deployment. */
  enabled: boolean;
  /** The first session check has finished. */
  ready: boolean;
  email: string | null;
  signIn: (email: string) => Promise<string | null>;
  signOut: () => Promise<void>;
};

export function useAccount(): Account {
  const sb = browserSb();
  const [ready, setReady] = useState(!sb);
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => { setEmail(data.session?.user.email ?? null); setReady(true); });
    const { data } = sb.auth.onAuthStateChange((_e, session) => { setEmail(session?.user.email ?? null); setReady(true); });
    return () => data.subscription.unsubscribe();
  }, [sb]);
  return {
    enabled: !!sb,
    ready,
    email,
    async signIn(addr: string) {
      if (!sb) return "Accounts are not switched on here.";
      const { error } = await sb.auth.signInWithOtp({ email: addr.trim(), options: { emailRedirectTo: window.location.href.split("#")[0] } });
      return error ? error.message : null;
    },
    async signOut() {
      if (sb) await sb.auth.signOut();
    },
  };
}
