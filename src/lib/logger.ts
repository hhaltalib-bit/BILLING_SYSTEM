// Structured (one JSON object per line) server logs — readable in Vercel's
// log viewer and by log drains. Server only.

type LogLevel = 'info' | 'warn' | 'error'

/** Errors are not JSON-serialisable by default (message/stack are non-enumerable). */
function serialise(data: unknown): unknown {
  if (data instanceof Error) return { name: data.name, message: data.message, stack: data.stack }
  return data
}

export function log(level: LogLevel, context: string, message: string, data?: unknown) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    context,
    message,
    ...(data !== undefined ? { data: serialise(data) } : {}),
  }
  const line = JSON.stringify(entry)
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
}
