import { createClient } from '@supabase/supabase-js';
import { attachBadgeRealtime, badgeFetch, startDeviceBadge } from './deviceBadge';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: {
    fetch: badgeFetch({
      app: 'kds',
      supabaseUrl,
      anonKey: supabaseAnonKey,
      restaurantId: () => {
        try {
          return localStorage.getItem('admin_override_restaurant_id') || localStorage.getItem('pos_restaurant_id');
        } catch { return null; }
      },
    }),
  },
});
attachBadgeRealtime(supabase);
startDeviceBadge();

// On exporte RESTAURANT_ID pour qu'il soit accessible partout
// Priorité au localStorage (pour l'admin/borne), sinon fallback sur la variable d'environnement
export const RESTAURANT_ID = typeof window !== 'undefined' 
  ? (localStorage.getItem('admin_override_restaurant_id') || import.meta.env.VITE_RESTAURANT_ID)
  : import.meta.env.VITE_RESTAURANT_ID;