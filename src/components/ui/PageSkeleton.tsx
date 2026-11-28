// Placeholder blocks shown by the routes' loading.tsx while a page loads.
// Server component; the pulse animation lives in globals.css (.skeleton-block).

interface Props {
  /** number of blocks */
  count: number
  /** block height in px */
  height: number
  /** 'grid' = responsive cards, 'list' = stacked full-width rows */
  layout?: 'grid' | 'list'
  /** optional title bar above the blocks */
  title?: boolean
  maxWidth?: number
}

export function PageSkeleton({ count, height, layout = 'grid', title = false, maxWidth }: Props) {
  const isGrid = layout === 'grid'
  return (
    <div aria-busy="true" aria-hidden="true" style={{ maxWidth }}>
      {title && (
        <div className="skeleton-block" style={{ height: 40, width: 200, borderRadius: 10, marginBottom: 20 }} />
      )}
      <div style={isGrid
        ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }
        : { display: 'flex', flexDirection: 'column', gap: layout === 'list' && height <= 60 ? 8 : 16 }}
      >
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="skeleton-block"
            style={{
              height,
              borderRadius: isGrid ? 16 : height <= 60 ? 10 : 14,
              animationDelay: `${i * (isGrid ? 0.1 : 0.08)}s`,
            }}
          />
        ))}
      </div>
    </div>
  )
}
