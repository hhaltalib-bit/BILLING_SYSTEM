import { cache } from 'react'
import { createClient as createServerSupabaseClient } from './server'

/**
 * The signed-in user, wrapped in React.cache: within one server request
 * (layout + page + the data functions they call) Supabase Auth is asked
 * only once instead of once per call site. Returns null when signed out.
 *
 * Server only — do not import from 'use client' components.
 */
export const getAuthUser = cache(async () => {
  const supabase = await createServerSupabaseClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return null
  return user
})
