// Environment constants
export const LL2_BASE_URL = process.env.LL2_BASE_URL || 'https://ll.thespacedevs.com/2.3.0';
export const RATE_WINDOW_LIMIT = Number(process.env.RATE_WINDOW_LIMIT) || 15;
export const NEAR_TERM_DAYS = Number(process.env.NEAR_TERM_DAYS) || 90;

// Endpoint enums (exact names from specification)
export enum Endpoint {
  LAUNCHES_UPCOMING = 'LAUNCHES_UPCOMING',
  LAUNCHES_RECENT_WINDOW = 'LAUNCHES_RECENT_WINDOW', 
  LAUNCHES_BACKFILL = 'LAUNCHES_BACKFILL',
  AGENCIES_HYDRATION = 'AGENCIES_HYDRATION',
  PADS_HYDRATION = 'PADS_HYDRATION',
  LOCATIONS_HYDRATION = 'LOCATIONS_HYDRATION',
  LAUNCHER_CONFIGS_HYDRATION = 'LAUNCHER_CONFIGS_HYDRATION',
  PAYLOAD_FLIGHTS_HYDRATION = 'PAYLOAD_FLIGHTS_HYDRATION',
}

// API status enums
export enum QueueStatus {
  QUEUED = 'queued',
  RUNNING = 'running',
  DONE = 'done',
  FAILED = 'failed',
  SKIPPED = 'skipped',
  DEFERRED = 'deferred',
}

// Rate limiting constants
export const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
export const CALL_INTERVAL_MS = 4 * 60 * 1000; // 4 minutes base interval
export const CALL_JITTER_MS = 60 * 1000; // +/- 1 minute jitter

// Launch Library 2 API constants
export const LL2_DEFAULT_LIMIT = 100;
export const LL2_MODES = {
  LIST: 'list',
  NORMAL: 'normal',
  DETAILED: 'detailed',
} as const;

// Stream names for sync cursors
export const SYNC_STREAMS = {
  LAUNCH_RECENT: 'launch_recent',
  LAUNCH_BACKFILL: 'launch_backfill',
  HYDRATION_AGENCIES: 'hydration_agencies',
  HYDRATION_PADS: 'hydration_pads',
  HYDRATION_LOCATIONS: 'hydration_locations',
  HYDRATION_LAUNCHER_CONFIGS: 'hydration_launcher_configs',
  HYDRATION_PAYLOAD_FLIGHTS: 'hydration_payload_flights',
} as const;

// Priority levels for queue tasks
export const QUEUE_PRIORITIES = {
  HIGH: 1,
  NORMAL: 5,
  LOW: 10,
} as const;

// Retry constants
export const RETRY_BACKOFF_BASE_MS = 1000; // 1 second
export const RETRY_BACKOFF_MAX_MS = 60 * 1000; // 1 minute
export const MAX_RETRY_ATTEMPTS = 5;