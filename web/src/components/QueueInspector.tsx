import { useState, useEffect } from 'react'
import type { QueueItem } from '@shared/types'
import { API_BASE_URL } from '../api/config'

const QueueInspector = () => {
  const [queueItems, setQueueItems] = useState<QueueItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isPaused, setIsPaused] = useState(false)

  const fetchQueue = async () => {
    try {
      setLoading(true)
      const response = await fetch(`${API_BASE_URL}/api/control/queue?limit=20`)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const data = await response.json()
      setQueueItems(data)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch queue')
    } finally {
      setLoading(false)
    }
  }

  const controlAction = async (action: string, queueId?: string) => {
    try {
      // For security, control actions are disabled in this demo
      // In production, implement proper authentication flow
      setError('Control actions disabled - configure CONTROL_TOKEN on server and implement secure auth flow');
      return;
      
      // Production code would look like:
      /*
      const token = await getControlToken(); // From secure session
      const url = queueId 
        ? `${API_BASE_URL}/api/control/${action}/${queueId}`
        : `${API_BASE_URL}/api/control/${action}`
      
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      
      if (action === 'pause') {
        setIsPaused(true)
      }
      
      // Refresh queue after action
      setTimeout(fetchQueue, 1000)
      */
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action}`)
    }
  }

  const formatCountdown = (notBefore: string | null): string => {
    if (!notBefore) return '-'
    
    const now = new Date()
    const target = new Date(notBefore)
    const diff = target.getTime() - now.getTime()
    
    if (diff <= 0) return 'Ready'
    
    const minutes = Math.floor(diff / 60000)
    const seconds = Math.floor((diff % 60000) / 1000)
    
    return `${minutes}m ${seconds}s`
  }

  const getStatusBadgeClass = (status: string): string => {
    return `status-badge status-${status.toLowerCase()}`
  }

  useEffect(() => {
    fetchQueue()
    const interval = setInterval(fetchQueue, 5000) // Refresh every 5 seconds
    return () => clearInterval(interval)
  }, [])

  if (loading && queueItems.length === 0) {
    return <div className="loading">Loading queue...</div>
  }

  return (
    <div>
      <div className="control-buttons">
        <button 
          className="btn btn-warning" 
          onClick={() => controlAction('pause')}
          disabled={isPaused}
        >
          {isPaused ? 'Paused' : 'Pause Worker'}
        </button>
      </div>

      {error && <div className="error">Error: {error}</div>}

      <table className="queue-table">
        <thead>
          <tr>
            <th>Endpoint</th>
            <th>Status</th>
            <th>Priority</th>
            <th>Ready In</th>
            <th>Attempts</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {queueItems.map((item) => (
            <tr key={item.id}>
              <td title={item.requestUrl}>
                {item.label}
              </td>
              <td>
                <span className={getStatusBadgeClass(item.status)}>
                  {item.status}
                </span>
              </td>
              <td>{item.priority}</td>
              <td>{formatCountdown(item.notBefore)}</td>
              <td>{item.attempts}</td>
              <td>
                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  <button 
                    className="btn btn-small btn-primary"
                    onClick={() => controlAction('skip', item.id)}
                    disabled={item.status !== 'queued'}
                  >
                    Skip
                  </button>
                  <button 
                    className="btn btn-small btn-warning"
                    onClick={() => controlAction('defer', item.id)}
                    disabled={item.status !== 'queued'}
                  >
                    Defer 15m
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {queueItems.length === 0 && !loading && (
        <div className="loading">No queued tasks</div>
      )}
    </div>
  )
}

export default QueueInspector