import { useState, useEffect } from 'react'
import QueueInspector from './QueueInspector'
import RateGauge from './RateGauge'
import Timeline from './Timeline'
import ErrorsPanel from './ErrorsPanel'
import SlipsPanel from './SlipsPanel'

const Dashboard = () => {
  return (
    <div className="dashboard">
      <h1>LL2 Mirror - Sync Control Room</h1>
      
      <div className="dashboard-grid">
        <div className="dashboard-section">
          <h2>Live Queue Inspector</h2>
          <QueueInspector />
        </div>
        
        <div className="dashboard-section">
          <h2>Rate Limit Status</h2>
          <RateGauge />
        </div>
      </div>

      <div className="dashboard-grid">
        <div className="dashboard-section">
          <h2>API Call Timeline (24h)</h2>
          <Timeline />
        </div>
        
        <div className="dashboard-section">
          <h2>Errors & Backoffs</h2>
          <ErrorsPanel />
        </div>
      </div>

      <div className="dashboard-section">
        <h2>Launch Schedule Slips</h2>
        <SlipsPanel />
      </div>

      <div className="footer">
        Data from Launch Library 2 / The Space Devs
      </div>
    </div>
  )
}

export default Dashboard