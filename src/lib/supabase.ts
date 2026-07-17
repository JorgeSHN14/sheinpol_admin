import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const hasSupabase = Boolean(url && anonKey);

// 1. Creamos una variable para almacenar la instancia única
let supabaseInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!hasSupabase || !url || !anonKey) {
    return null;
  }

  // 2. Si no ha sido creada, la inicializamos una única vez
  supabaseInstance ??= createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true
      }
    });

  // 3. Devolvemos siempre la misma instancia guardada
  return supabaseInstance;
}