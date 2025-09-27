import { useState, useEffect } from 'react'
import type { RateInfo } from '@shared/types'
import { API_BASE_URL } from '../api/config'

const RateGauge = () => {
  const [rateInfo, setRateInfo] = useState<RateInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchRateInfo = async () => {
    try {
      setLoading(true)
      const response = await fetch(`${API_BASE_URL}/api/control/rate`)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      setRateInfo(data)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch rate info')
    } finally {
      setLoading(false)
    }
  }

  const formatResetTime = (seconds: number): string => {
    if (seconds <= 0) return 'Now'
    
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    const secs = seconds % 60
    
    if (hours > 0) {
      return `${hours}h ${minutes}m`
    } else if (minutes > 0) {
      return `${minutes}m ${secs}s`
    } else {
      return `${secs}s`
    }
  }

  const getProgressPercentage = (): number => {
    if (!rateInfo) return 0
    return (rateInfo.callsUsed / rateInfo.windowLimit) * 100
  }

  const getStrokeDasharray = (): string => {
    const circumference = 2 * Math.PI * 50 // radius = 50
    const progress = getProgressPercentage()
    const dashArray = (progress / 100) * circumference
    return `${dashArray} ${circumference}`
  }

  const getGaugeColor = (): string => {
    const percentage = getProgressPercentage()
    if (percentage >= 90) return '#dc2626' // Red
    if (percentage >= 70) return '#d97706' // Orange
    return '#059669' // Green
  }

  useEffect(() => {
    fetchRateInfo()
    const interval = setInterval(fetchRateInfo, 10000) // Refresh every 10 seconds
    return () => clearInterval(interval)
  }, [])

  if (loading) {
    return <div className="loading">Loading rate info...</div>
  }

  if (error) {
    return <div className="error">Error: {error}</div>
  }

  if (!rateInfo) {
    return <div className="error">No rate information available</div>
  }

  return (
    <div className="rate-gauge">
      <div className="rate-circle">
        <svg width="120" height="120">
          <circle
            cx="60"
            cy="60"
            r="50"
            className="rate-circle-bg"
          />
          <circle
            cx="60"
            cy="60"
            r="50"
            className="rate-circle-progress"
            style={{
              stroke: getGaugeColor(),
              strokeDasharray: getStrokeDasharray(),
            }}
          />
        </svg>
        <div className="rate-text">
          <div className="rate-number">
            {rateInfo.callsUsed}/{rateInfo.windowLimit}
          </div>
          <div className="rate-label">calls</div>
        </div>
      </div>
      
      <div className="rate-reset">
        Resets in {formatResetTime(rateInfo.resetsInSeconds)}
      </div>
      
      {rateInfo.cooldownUntil && (
        <div className="status-badge status-failed">
          Cooldown Active
        </div>
      )}
      
      {getProgressPercentage() >= 90 && (
        <div className="status-badge status-failed">
          Near Limit
        </div>
      )}
    </div>
  )
}

export default RateGauge