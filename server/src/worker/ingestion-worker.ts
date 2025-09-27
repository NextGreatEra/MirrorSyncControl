import { db } from '../db';
import { 
  apiQueue, 
  apiCallLog, 
  apiRateState, 
  syncCursors, 
  launches, 
  agencies, 
  pads, 
  locations, 
  launcherConfigs, 
  ingestDiffLog 
} from '../../../shared/src/schema';
import { 
  Endpoint, 
  QueueStatus, 
  LL2_BASE_URL, 
  RATE_WINDOW_LIMIT, 
  CALL_INTERVAL_MS, 
  CALL_JITTER_MS, 
  LL2_DEFAULT_LIMIT,
  QUEUE_PRIORITIES,
  SYNC_STREAMS,
  NEAR_TERM_DAYS
} from '../../../shared/src/constants';
import type { LL2Response, QueueTask, RateLimitState, CallResult } from '../../../shared/src/types';
import { eq, desc, and, lt, isNull, or, sql } from 'drizzle-orm';
import { isWorkerPausedByControl } from '../routes/control';

export class IngestionWorker {
  private isRunning = false;
  private isPaused = false;
  private rateBucket = 'll2_free_tier';

  constructor() {
    this.initializeRateState();
  }

  private async initializeRateState() {
    try {
      const existing = await db
        .select()
        .from(apiRateState)
        .where(eq(apiRateState.bucket, this.rateBucket))
        .limit(1);

      if (existing.length === 0) {
        await db.insert(apiRateState).values({
          bucket: this.rateBucket,
          windowStart: new Date(),
          callsInWindow: 0,
          windowLimit: RATE_WINDOW_LIMIT,
          cooldownUntil: null,
        });
      }
    } catch (error) {
      console.error('Failed to initialize rate state:', error);
    }
  }

  async start() {
    if (this.isRunning) {
      console.log('Worker is already running');
      return;
    }

    this.isRunning = true;
    console.log('Starting LL2 ingestion worker...');
    
    // Initial queue population
    await this.populateInitialQueue();
    
    // Start the main worker loop
    this.workerLoop();
  }

  stop() {
    this.isRunning = false;
    console.log('Stopping LL2 ingestion worker...');
  }

  pause() {
    this.isPaused = true;
    console.log('Pausing LL2 ingestion worker...');
  }

  resume() {
    this.isPaused = false;
    console.log('Resuming LL2 ingestion worker...');
  }

  private async workerLoop() {
    while (this.isRunning) {
      try {
        if (this.isPaused || isWorkerPausedByControl()) {
          await this.sleep(10000); // Wait 10 seconds when paused
          continue;
        }

        // Get the next task to process
        const task = await this.getNextTask();
        
        if (task) {
          await this.processTask(task);
        } else {
          // No tasks available, schedule some new ones
          await this.scheduleRoutineTasks();
        }

        // Wait with jitter before next iteration
        const jitter = Math.random() * CALL_JITTER_MS * 2 - CALL_JITTER_MS;
        const interval = CALL_INTERVAL_MS + jitter;
        await this.sleep(interval);

      } catch (error) {
        console.error('Error in worker loop:', error);
        await this.sleep(30000); // Wait 30 seconds on error
      }
    }
  }

  private async getNextTask(): Promise<QueueTask | null> {
    const now = new Date();
    
    const tasks = await db
      .select({
        id: apiQueue.id,
        endpoint: apiQueue.endpoint,
        requestUrl: apiQueue.requestUrl,
        priority: apiQueue.priority,
        notBefore: apiQueue.notBefore,
        cursorHint: apiQueue.cursorHint,
        attempts: apiQueue.attempts,
      })
      .from(apiQueue)
      .where(and(
        or(
          eq(apiQueue.status, QueueStatus.QUEUED),
          eq(apiQueue.status, QueueStatus.DEFERRED)
        ),
        or(
          isNull(apiQueue.notBefore),
          lt(apiQueue.notBefore, now)
        )
      ))
      .orderBy(apiQueue.priority, apiQueue.createdAt)
      .limit(1);

    if (tasks.length === 0) return null;

    const task = tasks[0];
    return {
      id: task.id,
      endpoint: task.endpoint as Endpoint,
      requestUrl: task.requestUrl || '',
      priority: task.priority || QUEUE_PRIORITIES.NORMAL,
      notBefore: task.notBefore,
      cursorHint: task.cursorHint as Record<string, any> | null,
      attempts: task.attempts || 0,
    };
  }

  private async processTask(task: QueueTask): Promise<void> {
    // First, atomically claim task to prevent duplicate processing
    const claimedTask = await db
      .update(apiQueue)
      .set({ 
        status: QueueStatus.RUNNING,
        updatedAt: new Date(),
      })
      .where(and(
        eq(apiQueue.id, task.id),
        or(
          eq(apiQueue.status, QueueStatus.QUEUED),
          eq(apiQueue.status, QueueStatus.DEFERRED)
        ),
        or(
          isNull(apiQueue.notBefore),
          lt(apiQueue.notBefore, new Date())
        )
      ))
      .returning();

    if (claimedTask.length === 0) {
      console.log(`Task ${task.id} already claimed by another worker`);
      return; // Task was claimed by another worker
    }

    // Now reserve a rate limit token
    const tokenReserved = await this.reserveRateToken();
    if (!tokenReserved) {
      // Rate limit exceeded - revert task to deferred and set next window
      const nextWindow = await this.getNextRateLimitWindow();
      await this.deferTask(task.id, nextWindow);
      return;
    }

    const callStart = new Date();
    let result: CallResult;

    try {
      // Make the API call
      result = await this.makeApiCall(task);
      
      if (result.success) {
        // Process the data
        await this.processApiResponse(task, result);
        
        // Mark task as done
        await db
          .update(apiQueue)
          .set({ 
            status: QueueStatus.DONE,
            updatedAt: new Date(),
          })
          .where(eq(apiQueue.id, task.id));

        console.log(`Task ${task.id} completed successfully: ${task.endpoint}`);
      } else {
        await this.handleTaskFailure(task, result);
      }

    } catch (error) {
      result = {
        success: false,
        httpStatus: 0,
        bytesReceived: 0,
        itemsProcessed: 0,
        nextUrl: null,
        retryInMs: null,
        error: error instanceof Error ? error.message : 'Unknown error',
        cursorAdvanced: false,
      };
      
      await this.handleTaskFailure(task, result);
    }

    // Log the call attempt (token already reserved)
    await this.logApiCall(task, callStart, new Date(), result);
  }

  private async makeApiCall(task: QueueTask): Promise<CallResult> {
    const response = await fetch(task.requestUrl, {
      method: 'GET',
      headers: {
        'User-Agent': 'LL2-Mirror/1.0 (Space Launch Observer)',
      },
    });

    const responseText = await response.text();
    const bytesReceived = new TextEncoder().encode(responseText).length;

    if (!response.ok) {
      if (response.status === 429) {
        // Rate limited - extract retry delay if available
        const retryAfter = response.headers.get('Retry-After');
        const retryInMs = retryAfter ? parseInt(retryAfter) * 1000 : 60000;
        
        return {
          success: false,
          httpStatus: response.status,
          bytesReceived,
          itemsProcessed: 0,
          nextUrl: null,
          retryInMs,
          error: 'Rate limited by API',
          cursorAdvanced: false,
        };
      }

      return {
        success: false,
        httpStatus: response.status,
        bytesReceived,
        itemsProcessed: 0,
        nextUrl: null,
        retryInMs: null,
        error: `HTTP ${response.status}: ${response.statusText}`,
        cursorAdvanced: false,
      };
    }

    try {
      const data: LL2Response<any> = JSON.parse(responseText);
      
      return {
        success: true,
        httpStatus: response.status,
        bytesReceived,
        itemsProcessed: data.results?.length || 0,
        nextUrl: data.next,
        retryInMs: null,
        error: null,
        cursorAdvanced: false, // Will be set during processing
      };
    } catch (error) {
      return {
        success: false,
        httpStatus: response.status,
        bytesReceived,
        itemsProcessed: 0,
        nextUrl: null,
        retryInMs: null,
        error: 'Failed to parse JSON response',
        cursorAdvanced: false,
      };
    }
  }

  private async processApiResponse(task: QueueTask, result: CallResult): Promise<void> {
    // This would contain the actual data processing logic
    // For now, just simulate processing
    console.log(`Processing ${result.itemsProcessed} items from ${task.endpoint}`);
    
    // Mark cursor as advanced if we got data
    if (result.itemsProcessed > 0) {
      result.cursorAdvanced = true;
    }
  }

  private async handleTaskFailure(task: QueueTask, result: CallResult): Promise<void> {
    const newAttempts = task.attempts + 1;
    const maxAttempts = 5;

    if (newAttempts >= maxAttempts) {
      // Mark as failed permanently
      await db
        .update(apiQueue)
        .set({ 
          status: QueueStatus.FAILED,
          lastError: result.error,
          attempts: newAttempts,
          updatedAt: new Date(),
        })
        .where(eq(apiQueue.id, task.id));

      console.error(`Task ${task.id} failed permanently after ${newAttempts} attempts: ${result.error}`);
    } else {
      // Calculate backoff delay
      const backoffMs = Math.min(
        1000 * Math.pow(2, newAttempts), // Exponential backoff
        result.retryInMs || 300000 // Max 5 minutes or API-specified delay
      );
      
      const notBefore = new Date(Date.now() + backoffMs);

      await db
        .update(apiQueue)
        .set({ 
          status: QueueStatus.QUEUED,
          lastError: result.error,
          attempts: newAttempts,
          notBefore,
          updatedAt: new Date(),
        })
        .where(eq(apiQueue.id, task.id));

      console.warn(`Task ${task.id} failed (attempt ${newAttempts}), retrying at ${notBefore.toISOString()}: ${result.error}`);
    }
  }

  private async reserveRateToken(): Promise<boolean> {
    const nowMs = Date.now();
    const windowDurationMs = 60 * 60 * 1000; // 1 hour

    try {
      // Try to reset window if expired (atomic)
      const windowEndMs = nowMs + windowDurationMs;
      const resetResult = await db
        .update(apiRateState)
        .set({
          windowStart: new Date(nowMs),
          callsInWindow: 1,
          cooldownUntil: null,
        })
        .where(and(
          eq(apiRateState.bucket, this.rateBucket),
          sql`${nowMs} >= (EXTRACT(EPOCH FROM ${apiRateState.windowStart}) * 1000 + ${windowDurationMs})`
        ))
        .returning();

      if (resetResult.length > 0) {
        console.log('Rate limit window reset, token reserved: 1/15');
        return true;
      }

      // Try to reserve token in current window (atomic)
      const result = await db
        .update(apiRateState)
        .set({
          callsInWindow: sql`${apiRateState.callsInWindow} + 1`,
        })
        .where(and(
          eq(apiRateState.bucket, this.rateBucket),
          lt(apiRateState.callsInWindow, RATE_WINDOW_LIMIT),
          or(
            isNull(apiRateState.cooldownUntil),
            lt(apiRateState.cooldownUntil, new Date(nowMs))
          ),
          sql`${nowMs} < (EXTRACT(EPOCH FROM ${apiRateState.windowStart}) * 1000 + ${windowDurationMs})`
        ))
        .returning();

      if (result.length > 0) {
        console.log(`Token reserved: ${result[0].callsInWindow}/${RATE_WINDOW_LIMIT}`);
        return true;
      }

      // Check current state to set cooldown if needed
      const [state] = await db
        .select()
        .from(apiRateState)
        .where(eq(apiRateState.bucket, this.rateBucket))
        .limit(1);

      if (!state) {
        // Initialize if doesn't exist
        await db.insert(apiRateState).values({
          bucket: this.rateBucket,
          windowStart: new Date(nowMs),
          callsInWindow: 1,
          windowLimit: RATE_WINDOW_LIMIT,
          cooldownUntil: null,
        });
        console.log('Rate limit initialized, token reserved: 1/15');
        return true;
      }

      // Set cooldown if at limit and not already set
      if (state.callsInWindow >= RATE_WINDOW_LIMIT && (!state.cooldownUntil || state.cooldownUntil <= new Date(nowMs))) {
        const nextWindowStart = (state.windowStart || new Date(nowMs)).getTime() + windowDurationMs;
        await db
          .update(apiRateState)
          .set({ cooldownUntil: new Date(nextWindowStart) })
          .where(eq(apiRateState.bucket, this.rateBucket));
      }

      console.log('Rate limit exceeded or cooldown active');
      return false;

    } catch (error) {
      console.error('Rate limit reservation failed:', error);
      return false;
    }
  }

  // Remove this method - token reservation is now atomic
  // private async incrementRateLimit(): Promise<void> { ... }

  private async getNextRateLimitWindow(): Promise<Date> {
    const [rateState] = await db
      .select()
      .from(apiRateState)
      .where(eq(apiRateState.bucket, this.rateBucket))
      .limit(1);

    if (!rateState?.windowStart) {
      return new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now
    }

    const windowStart = rateState.windowStart;
    const nextWindow = new Date(windowStart.getTime() + 60 * 60 * 1000);
    
    return nextWindow;
  }

  private async deferTask(taskId: string, notBefore: Date): Promise<void> {
    await db
      .update(apiQueue)
      .set({ 
        status: QueueStatus.DEFERRED,
        notBefore,
        updatedAt: new Date(),
      })
      .where(eq(apiQueue.id, taskId));
      
    console.log(`Task ${taskId} deferred until ${notBefore.toISOString()}`);
  }

  private async logApiCall(
    task: QueueTask, 
    startTime: Date, 
    endTime: Date, 
    result: CallResult
  ): Promise<void> {
    await db.insert(apiCallLog).values({
      queueId: task.id,
      tsStart: startTime,
      tsEnd: endTime,
      method: 'GET',
      url: task.requestUrl,
      httpStatus: result.httpStatus,
      bytesRx: result.bytesReceived,
      retryInMs: result.retryInMs,
      rateBucket: this.rateBucket,
      resultCounts: {
        count: result.itemsProcessed,
        cursor_advanced: result.cursorAdvanced,
      },
      errorBlob: result.error ? { error: result.error } : null,
    });

    // Token was already reserved atomically, no need to increment
  }

  private async populateInitialQueue(): Promise<void> {
    console.log('Populating initial queue...');
    
    // Add near-term launch tasks
    await this.enqueueTask(
      Endpoint.LAUNCHES_UPCOMING,
      this.buildLaunchUrl({ upcoming: true }),
      QUEUE_PRIORITIES.HIGH
    );

    await this.enqueueTask(
      Endpoint.LAUNCHES_RECENT_WINDOW,
      this.buildLaunchUrl({ recentWindow: true }),
      QUEUE_PRIORITIES.HIGH
    );

    // Add some backfill tasks
    await this.enqueueTask(
      Endpoint.LAUNCHES_BACKFILL,
      this.buildLaunchUrl({ backfill: true }),
      QUEUE_PRIORITIES.LOW
    );
  }

  private async scheduleRoutineTasks(): Promise<void> {
    // Schedule new tasks based on fair-share rotation
    const endpoints = [
      Endpoint.LAUNCHES_UPCOMING,
      Endpoint.LAUNCHES_RECENT_WINDOW,
      Endpoint.LAUNCHES_BACKFILL,
    ];

    const randomEndpoint = endpoints[Math.floor(Math.random() * endpoints.length)];
    
    switch (randomEndpoint) {
      case Endpoint.LAUNCHES_UPCOMING:
        await this.enqueueTask(
          randomEndpoint,
          this.buildLaunchUrl({ upcoming: true }),
          QUEUE_PRIORITIES.HIGH
        );
        break;
      case Endpoint.LAUNCHES_RECENT_WINDOW:
        await this.enqueueTask(
          randomEndpoint,
          this.buildLaunchUrl({ recentWindow: true }),
          QUEUE_PRIORITIES.NORMAL
        );
        break;
      case Endpoint.LAUNCHES_BACKFILL:
        await this.enqueueTask(
          randomEndpoint,
          this.buildLaunchUrl({ backfill: true }),
          QUEUE_PRIORITIES.LOW
        );
        break;
    }
  }

  private buildLaunchUrl(options: {
    upcoming?: boolean;
    recentWindow?: boolean;
    backfill?: boolean;
    offset?: number;
  }): string {
    const baseUrl = `${LL2_BASE_URL}/launch`;
    const params = new URLSearchParams();
    
    params.set('limit', LL2_DEFAULT_LIMIT.toString());
    params.set('mode', 'list');

    if (options.upcoming) {
      const now = new Date().toISOString();
      params.set('net__gte', now);
      params.set('ordering', 'net');
    } else if (options.recentWindow) {
      const cutoff = new Date(Date.now() - NEAR_TERM_DAYS * 24 * 60 * 60 * 1000);
      params.set('net__gte', cutoff.toISOString());
      params.set('ordering', '-last_updated');
    } else if (options.backfill) {
      const cutoff = new Date(Date.now() - NEAR_TERM_DAYS * 24 * 60 * 60 * 1000);
      params.set('net__lt', cutoff.toISOString());
      params.set('ordering', '-net');
    }

    if (options.offset) {
      params.set('offset', options.offset.toString());
    }

    return `${baseUrl}?${params.toString()}`;
  }

  private async enqueueTask(
    endpoint: Endpoint,
    requestUrl: string,
    priority: number,
    cursorHint?: Record<string, any>
  ): Promise<void> {
    const taskKey = `${endpoint}:${requestUrl}`;
    
    try {
      // Use INSERT with conflict resolution for true de-duplication
      await db.insert(apiQueue).values({
        endpoint,
        requestUrl,
        priority,
        cursorHint: cursorHint || null,
        status: QueueStatus.QUEUED,
        attempts: 0,
      });
      console.log(`Task enqueued: ${endpoint}`);
    } catch (error) {
      // Check if it's a constraint violation (duplicate)
      if (error instanceof Error && error.message.includes('unique') || error.message.includes('constraint')) {
        console.log(`Task already exists: ${endpoint} ${requestUrl}`);
      } else {
        console.error(`Task insertion error: ${error}`);
      }
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Create and export singleton instance
export const ingestionWorker = new IngestionWorker();