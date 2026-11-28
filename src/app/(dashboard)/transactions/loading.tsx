import { PageSkeleton } from '@/components/ui/PageSkeleton'

export default function TransactionsLoading() {
  return <PageSkeleton count={8} height={60} layout="list" title />
}
