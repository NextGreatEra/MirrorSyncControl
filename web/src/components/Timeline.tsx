import { useState, useEffect } from 'react'
import type { CallAttempt } from '@shared/types'
import { API_BASE_URL } from '../api/config'

const Timeline = () => {
  const [calls, setCalls] = useState<CallAttempt[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchCalls = async () => {
    try {
      setLoading(true)
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
      const response = await fetch(`${API_BASE_URL}/api/control/calls?since=${since}`)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      setCalls(data)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch calls')
    } finally {
      setLoading(false)
    }
  }

  const groupCallsByEndpoint = () => {
    const groups: Record<string, CallAttempt[]> = {}
    calls.forEach(call => {
      if (!groups[call.endpoint]) {
        groups[call.endpoint] = []
      }
      groups[call.endpoint].push(call)
    })
    return groups
  }

  const getCallClass = (status: number): string => {
    if (status >= 200 && status < 300) return 'call-success'
    if (status === 429) return 'call-rate-limit'
    return 'call-error'
  }

  const formatDuration = (ms: number): string => {
    if (ms < 1000) return `${ms}ms`
    return `${(ms / 1000).toFixed(1)}s`
  }

  const getCallPosition = (timestamp: string): number => {
    const now = Date.now()
    const callTime = new Date(timestamp).getTime()
    const dayAgo = now - 24 * 60 * 60 * 1000
    const position = ((callTime - dayAgo) / (24 * 60 * 60 * 1000)) * 100
    return Math.max(0, Math.min(100, position))
  }

  useEffect(() => {
    fetchCalls()
    const interval = setInterval(fetchCalls, 30000) // Refresh every 30 seconds
    return () => clearInterval(interval)
  }, [])

  if (loading) {
    return <div className="loading">Loading timeline...</div>
  }

  if (error) {
    return <div className="error">Error: {error}</div>
  }

  const groupedCalls = groupCallsByEndpoint()

  return (
    <div className="timeline">
      {Object.entries(groupedCalls).map(([endpoint, endpointCalls]) => (
        <div key={endpoint} className="timeline-row">
          <div className="timeline-label">{endpoint}</div>
          <div className="timeline-bar">
            {endpointCalls.map((call, index) => (
              <div
                key={`${call.id}-${index}`}
                className={`timeline-call ${getCallClass(call.status)}`}
                style={{
                  left: `${getCallPosition(call.timestamp)}%`,
                  width: '2px',
                }}
                title={`
                  Status: ${call.status}
                  Duration: ${formatDuration(call.duration)}
                  Items: ${call.items}
                  URL: ${call.url}
                  Time: ${new Date(call.timestamp).toLocaleString()}
                `}
              />
            ))}
          </div>
        </div>
      ))}
      
      {Object.keys(groupedCalls).length === 0 && (
        <div className="loading">No API calls in the last 24 hours</div>
      )}
    </div>
  )
}

export default Timeline