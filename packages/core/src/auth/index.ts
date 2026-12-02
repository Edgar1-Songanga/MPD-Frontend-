/**
 * Authentication is provided by Supabase Auth in the web application.
 * The legacy JWTHandler is intentionally not exported: platform sessions
 * must be verified by Supabase Auth, not by a second token issuer.
 */
export {}
