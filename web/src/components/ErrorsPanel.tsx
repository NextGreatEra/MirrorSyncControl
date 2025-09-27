import { useState, useEffect } from 'react'
import type { ErrorInfo } from '@shared/types'
import { API_BASE_URL } from '../api/config'

const ErrorsPanel = () => {
  const [errors, setErrors] = useState<ErrorInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchErrors = async () => {
    try {
      setLoading(true)
      const response = await fetch(`${API_BASE_URL}/api/control/errors`)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      setErrors(data)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch errors')
    } finally {
      setLoading(false)
    }
  }

  const formatRetryCountdown = (seconds: number): string => {
    if (seconds <= 0) return 'Ready'
    
    const minutes = Math.floor(seconds / 60)
    const secs = seconds % 60
    
    if (minutes > 0) {
      return `${minutes}m ${secs}s`
    } else {
      return `${secs}s`
    }
  }

  const truncateError = (errorMsg: string, maxLength: number = 60): string => {
    if (errorMsg.length <= maxLength) return errorMsg
    return errorMsg.substring(0, maxLength) + '...'
  }

  useEffect(() => {
    fetchErrors()
    const interval = setInterval(fetchErrors, 15000) // Refresh every 15 seconds
    return () => clearInterval(interval)
  }, [])

  if (loading) {
    return <div className="loading">Loading errors...</div>
  }

  if (error) {
    return <div className="error">Error: {error}</div>
  }

  return (
    <div>
      <table className="errors-table">
        <thead>
          <tr>
            <th>Endpoint</th>
            <th>Error</th>
            <th>Attempts</th>
            <th>Retry In</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody>
          {errors.map((errorItem) => (
            <tr key={errorItem.id}>
              <td>{errorItem.endpoint}</td>
              <td title={errorItem.error}>
                {truncateError(errorItem.error)}
              </td>
              <td>{errorItem.attempts}</td>
              <td>{formatRetryCountdown(errorItem.retryInSeconds)}</td>
              <td>{new Date(errorItem.timestamp).toLocaleTimeString()}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {errors.length === 0 && (
        <div className="loading">No recent errors</div>
      )}
    </div>
  )
}

export default ErrorsPanel