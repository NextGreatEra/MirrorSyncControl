import { useState, useEffect } from 'react'
import type { SlipInfo } from '@shared/types'
import { API_BASE_URL } from '../api/config'

const SlipsPanel = () => {
  const [slips, setSlips] = useState<SlipInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchSlips = async () => {
    try {
      setLoading(true)
      const response = await fetch(`${API_BASE_URL}/api/deltas/slips`)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      setSlips(data)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch slips')
    } finally {
      setLoading(false)
    }
  }

  const formatDate = (dateStr: string): string => {
    if (!dateStr) return 'Unknown'
    try {
      return new Date(dateStr).toLocaleDateString()
    } catch {
      return 'Invalid Date'
    }
  }

  const getDeltaClass = (deltaDays: number): string => {
    if (deltaDays > 0) return 'slip-delay' // Delayed
    if (deltaDays < 0) return 'slip-early' // Moved up
    return 'slip-same' // No change
  }

  const formatDelta = (deltaDays: number): string => {
    if (deltaDays === 0) return 'No change'
    if (deltaDays > 0) return `+${deltaDays} days`
    return `${deltaDays} days`
  }

  const generateSparkline = (deltaDays: number): string => {
    // Simple sparkline representation using characters
    const abs = Math.abs(deltaDays)
    if (abs === 0) return '—'
    if (deltaDays > 0) return '↗'.repeat(Math.min(abs, 5))
    return '↘'.repeat(Math.min(abs, 5))
  }

  useEffect(() => {
    fetchSlips()
    const interval = setInterval(fetchSlips, 60000) // Refresh every minute
    return () => clearInterval(interval)
  }, [])

  if (loading) {
    return <div className="loading">Loading launch slips...</div>
  }

  if (error) {
    return <div className="error">Error: {error}</div>
  }

  return (
    <div>
      <table className="queue-table">
        <thead>
          <tr>
            <th>Launch</th>
            <th>Old Date</th>
            <th>New Date</th>
            <th>Delta</th>
            <th>Trend</th>
            <th>Changed</th>
          </tr>
        </thead>
        <tbody>
          {slips.map((slip) => (
            <tr key={`${slip.launchId}-${slip.changedAt}`}>
              <td title={slip.launchId}>
                {slip.launchName}
              </td>
              <td>{formatDate(slip.oldNet)}</td>
              <td>{formatDate(slip.newNet)}</td>
              <td className={getDeltaClass(slip.deltaDays)}>
                {formatDelta(slip.deltaDays)}
              </td>
              <td style={{ fontFamily: 'monospace' }}>
                {generateSparkline(slip.deltaDays)}
              </td>
              <td>{new Date(slip.changedAt).toLocaleDateString()}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {slips.length === 0 && (
        <div className="loading">No recent launch schedule changes</div>
      )}
    </div>
  )
}

// Add CSS for slip indicators
const style = document.createElement('style')
style.textContent = `
  .slip-delay {
    color: #dc2626;
  }
  .slip-early {
    color: #059669;
  }
  .slip-same {
    color: #9ca3af;
  }
`
document.head.appendChild(style)

export default SlipsPanel