import express from 'express';
import { db } from '../db';
import { apiQueue, apiRateState, apiCallLog } from '../../../shared/src/schema';
import { eq, desc, and, gte, sql } from 'drizzle-orm';
import { QueueStatus } from '../../../shared/src/constants';

export const controlRoutes = express.Router();

// Simple auth middleware for control endpoints
const authMiddleware = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
  const controlToken = process.env.CONTROL_TOKEN;
  
  if (!controlToken) {
    console.error('CONTROL_TOKEN environment variable not set');
    return res.status(500).json({ error: 'Server configuration error' });
  }
  
  if (!token || token !== controlToken) {
    console.log('Auth failed: invalid or missing control token');
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
};

// GET /api/control/queue - Get API queue status
controlRoutes.get('/queue', async (req, res) => {
  try {
    const status = req.query.status as string;
    const limit = parseInt(req.query.limit as string) || 50;

    let whereCondition = undefined;
    if (status && Object.values(QueueStatus).includes(status as QueueStatus)) {
      whereCondition = eq(apiQueue.status, status);
    }

    const queueItems = await db
      .select({
        id: apiQueue.id,
        endpoint: apiQueue.endpoint,
        requestUrl: apiQueue.requestUrl,
        priority: apiQueue.priority,
        notBefore: apiQueue.notBefore,
        cursorHint: apiQueue.cursorHint,
        status: apiQueue.status,
        attempts: apiQueue.attempts,
      })
      .from(apiQueue)
      .where(whereCondition)
      .orderBy(apiQueue.priority, apiQueue.createdAt)
      .limit(limit);

    // Transform for response
    const response = queueItems.map(item => ({
      id: item.id,
      endpoint: item.endpoint || '',
      label: generateQueueLabel(item.endpoint, item.requestUrl),
      notBefore: item.notBefore?.toISOString() || null,
      priority: item.priority || 0,
      requestUrl: item.requestUrl || '',
      cursorHint: item.cursorHint,
      status: item.status as QueueStatus,
      attempts: item.attempts || 0,
    }));

    res.json(response);
  } catch (error) {
    console.error('Error fetching queue:', error);
    res.status(500).json({ error: 'Failed to fetch queue' });
  }
});

// GET /api/control/rate - Get current rate limit state
controlRoutes.get('/rate', async (req, res) => {
  try {
    const [rateState] = await db
      .select()
      .from(apiRateState)
      .where(eq(apiRateState.bucket, 'll2_free_tier'))
      .limit(1);

    if (!rateState) {
      return res.json({
        bucket: 'll2_free_tier',
        callsUsed: 0,
        windowLimit: 15,
        resetsInSeconds: 3600,
        cooldownUntil: null,
      });
    }

    const now = new Date();
    const windowStart = rateState.windowStart || now;
    const windowElapsed = Math.max(0, now.getTime() - windowStart.getTime());
    const windowRemaining = Math.max(0, 3600000 - windowElapsed); // 1 hour in ms
    const resetsInSeconds = Math.ceil(windowRemaining / 1000);

    res.json({
      bucket: rateState.bucket,
      callsUsed: rateState.callsInWindow || 0,
      windowLimit: rateState.windowLimit || 15,
      resetsInSeconds,
      cooldownUntil: rateState.cooldownUntil?.toISOString() || null,
    });
  } catch (error) {
    console.error('Error fetching rate state:', error);
    res.status(500).json({ error: 'Failed to fetch rate state' });
  }
});

// GET /api/control/calls - Get recent API call attempts
controlRoutes.get('/calls', async (req, res) => {
  try {
    const since = req.query.since as string;
    const sinceDate = since ? new Date(since) : new Date(Date.now() - 24 * 60 * 60 * 1000); // Default: last 24h

    const calls = await db
      .select({
        id: apiCallLog.id,
        queueId: apiCallLog.queueId,
        tsStart: apiCallLog.tsStart,
        tsEnd: apiCallLog.tsEnd,
        url: apiCallLog.url,
        httpStatus: apiCallLog.httpStatus,
        bytesRx: apiCallLog.bytesRx,
        resultCounts: apiCallLog.resultCounts,
      })
      .from(apiCallLog)
      .where(gte(apiCallLog.tsEnd, sinceDate))
      .orderBy(desc(apiCallLog.tsEnd))
      .limit(200);

    // Transform for response
    const response = calls.map(call => {
      const duration = call.tsStart && call.tsEnd ? 
        call.tsEnd.getTime() - call.tsStart.getTime() : 0;
      const resultCounts = call.resultCounts as any;
      const items = resultCounts?.count || 0;

      return {
        id: call.id,
        endpoint: extractEndpointFromUrl(call.url || ''),
        status: call.httpStatus || 0,
        duration,
        bytes: call.bytesRx || 0,
        items,
        timestamp: call.tsEnd?.toISOString() || '',
        url: call.url || '',
        cursorAdvanced: resultCounts?.cursor_advanced || false,
      };
    });

    res.json(response);
  } catch (error) {
    console.error('Error fetching calls:', error);
    res.status(500).json({ error: 'Failed to fetch calls' });
  }
});

// GET /api/control/coverage/launches - Get launch coverage by month
controlRoutes.get('/coverage/launches', async (req, res) => {
  try {
    // This is a placeholder - actual implementation would analyze pagination completion
    // For now, return mock data structure
    const months = [];
    const currentDate = new Date();
    
    for (let i = 11; i >= 0; i--) {
      const month = new Date(currentDate.getFullYear(), currentDate.getMonth() - i, 1);
      months.push({
        month: month.toISOString().slice(0, 7), // YYYY-MM format
        loaded: Math.floor(Math.random() * 100),
        estimated: 100,
        completion: Math.random(),
        remainingPages: Math.floor(Math.random() * 10),
      });
    }

    res.json(months);
  } catch (error) {
    console.error('Error fetching coverage:', error);
    res.status(500).json({ error: 'Failed to fetch coverage' });
  }
});

// GET /api/control/errors - Get recent failures and backoffs
controlRoutes.get('/errors', async (req, res) => {
  try {
    const recentErrors = await db
      .select({
        id: apiQueue.id,
        endpoint: apiQueue.endpoint,
        lastError: apiQueue.lastError,
        attempts: apiQueue.attempts,
        updatedAt: apiQueue.updatedAt,
        notBefore: apiQueue.notBefore,
      })
      .from(apiQueue)
      .where(and(
        eq(apiQueue.status, QueueStatus.FAILED),
        sql`${apiQueue.lastError} IS NOT NULL`
      ))
      .orderBy(desc(apiQueue.updatedAt))
      .limit(50);

    const response = recentErrors.map(error => {
      const now = new Date();
      const retryAt = error.notBefore || now;
      const retryInSeconds = Math.max(0, Math.ceil((retryAt.getTime() - now.getTime()) / 1000));

      return {
        id: error.id,
        endpoint: error.endpoint || '',
        error: error.lastError || '',
        retryInSeconds,
        timestamp: error.updatedAt?.toISOString() || '',
        attempts: error.attempts || 0,
      };
    });

    res.json(response);
  } catch (error) {
    console.error('Error fetching errors:', error);
    res.status(500).json({ error: 'Failed to fetch errors' });
  }
});

// Maintenance state
let isWorkerPaused = false;

// POST /api/control/pause - Pause the worker
controlRoutes.post('/pause', authMiddleware, async (req, res) => {
  try {
    isWorkerPaused = true;
    res.json({ success: true, message: 'Worker paused' });
  } catch (error) {
    console.error('Error pausing worker:', error);
    res.status(500).json({ error: 'Failed to pause worker' });
  }
});

// POST /api/control/resume - Resume the worker
controlRoutes.post('/resume', authMiddleware, async (req, res) => {
  try {
    isWorkerPaused = false;
    res.json({ success: true, message: 'Worker resumed' });
  } catch (error) {
    console.error('Error resuming worker:', error);
    res.status(500).json({ error: 'Failed to resume worker' });
  }
});

// GET /api/control/status - Get worker status
controlRoutes.get('/status', async (req, res) => {
  try {
    res.json({ 
      paused: isWorkerPaused,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error getting status:', error);
    res.status(500).json({ error: 'Failed to get status' });
  }
});

// POST /api/control/skip/:queueId - Skip a queued task
controlRoutes.post('/skip/:queueId', authMiddleware, async (req, res) => {
  try {
    const { queueId } = req.params;

    const result = await db
      .update(apiQueue)
      .set({ 
        status: QueueStatus.SKIPPED,
        updatedAt: new Date(),
      })
      .where(and(
        eq(apiQueue.id, queueId),
        eq(apiQueue.status, QueueStatus.QUEUED)
      ))
      .returning();

    if (result.length === 0) {
      return res.status(404).json({ error: 'Task not found or not queued' });
    }

    res.json({ success: true, message: 'Task skipped' });
  } catch (error) {
    console.error('Error skipping task:', error);
    res.status(500).json({ error: 'Failed to skip task' });
  }
});

// POST /api/control/defer/:queueId - Defer a queued task
controlRoutes.post('/defer/:queueId', authMiddleware, async (req, res) => {
  try {
    const { queueId } = req.params;
    const minutes = parseInt(req.query.minutes as string) || 15;
    
    const notBefore = new Date(Date.now() + minutes * 60 * 1000);

    const result = await db
      .update(apiQueue)
      .set({ 
        status: QueueStatus.DEFERRED,
        notBefore,
        updatedAt: new Date(),
      })
      .where(and(
        eq(apiQueue.id, queueId),
        eq(apiQueue.status, QueueStatus.QUEUED)
      ))
      .returning();

    if (result.length === 0) {
      return res.status(404).json({ error: 'Task not found or not queued' });
    }

    res.json({ success: true, message: `Task deferred for ${minutes} minutes` });
  } catch (error) {
    console.error('Error deferring task:', error);
    res.status(500).json({ error: 'Failed to defer task' });
  }
});

// Export pause status checker for worker
export const isWorkerPausedByControl = () => isWorkerPaused;

// Helper functions
function generateQueueLabel(endpoint: string | null, requestUrl: string | null): string {
  if (!endpoint) return 'Unknown';
  
  switch (endpoint) {
    case 'LAUNCHES_UPCOMING':
      return 'Upcoming Launches';
    case 'LAUNCHES_RECENT_WINDOW':
      return 'Recent Launches';
    case 'LAUNCHES_BACKFILL':
      return 'Launch Backfill';
    case 'AGENCIES_HYDRATION':
      return 'Agencies Hydration';
    case 'PADS_HYDRATION':
      return 'Pads Hydration';
    case 'LOCATIONS_HYDRATION':
      return 'Locations Hydration';
    case 'LAUNCHER_CONFIGS_HYDRATION':
      return 'Launcher Configs Hydration';
    case 'PAYLOAD_FLIGHTS_HYDRATION':
      return 'Payload Flights Hydration';
    default:
      return endpoint;
  }
}

function extractEndpointFromUrl(url: string): string {
  if (url.includes('/launch/')) return 'launches';
  if (url.includes('/agencies/')) return 'agencies';
  if (url.includes('/pad/')) return 'pads';
  if (url.includes('/location/')) return 'locations';
  if (url.includes('/config/launcher/')) return 'launcher_configs';
  if (url.includes('/spacecraft_flight/')) return 'payload_flights';
  return 'unknown';
}