'use client'

import { useEffect, useRef } from 'react'
import { createClient as createClientSupabaseClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'

/** Wait this long after the last change before re-rendering the dashboard. */
const REFRESH_DEBOUNCE_MS = 400

export function useRealtimeDashboard(userId: string) {
  const router   = useRouter()
  const supabase = createClientSupabaseClient()   // browser singleton
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!userId) return

    // One saved transaction fires several events (the transaction INSERT plus
    // one wallet UPDATE per affected wallet from the balance trigger).
    // Collapse each burst into a single router.refresh().
    const debouncedRefresh = () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
      refreshTimerRef.current = setTimeout(() => {
        refreshTimerRef.current = null
        router.refresh()
      }, REFRESH_DEBOUNCE_MS)
    }

    const channel = supabase
      .channel('dashboard-realtime')
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'wallets',
        filter: `user_id=eq.${userId}`,
      }, debouncedRefresh)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'transactions',
        filter: `user_id=eq.${userId}`,
      }, debouncedRefresh)
      .subscribe()

    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
      refreshTimerRef.current = null
      supabase.removeChannel(channel)
    }
  }, [userId, router, supabase])
}
