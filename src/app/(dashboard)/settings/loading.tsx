import { PageSkeleton } from '@/components/ui/PageSkeleton'

export default function SettingsLoading() {
  return <PageSkeleton count={5} height={80} layout="list" maxWidth={640} />
}
