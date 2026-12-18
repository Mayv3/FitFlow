// Valores ficticios: los tests nunca hablan con servicios reales.
process.env.SUPABASE_URL ??= 'http://127.0.0.1:9'
process.env.SUPABASE_ANON_KEY ??= 'anon-de-prueba'
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'service-de-prueba'
process.env.BREVO_API_KEY ??= 'brevo-de-prueba'
