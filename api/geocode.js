import {createGeocodeHandler} from '../lib/geocode.js';
export default {
  fetch: createGeocodeHandler({
    supabaseUrl:process.env.VITE_SUPABASE_URL,
    supabaseKey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    geoKey:process.env.GEOAPIFY_API_KEY
  })
};
