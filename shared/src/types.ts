import { Endpoint, QueueStatus } from './constants';

// API Response types for Launch Library 2
export interface LL2Response<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

// Control Room API types
export interface QueueItem {
  id: string;
  endpoint: string;
  label: string;
  notBefore: string | null;
  priority: number;
  requestUrl: string;
  cursorHint: Record<string, any> | null;
  status: QueueStatus;
  attempts: number;
}

export interface RateInfo {
  bucket: string;
  callsUsed: number;
  windowLimit: number;
  resetsInSeconds: number;
  cooldownUntil: string | null;
}

export interface CallAttempt {
  id: string;
  endpoint: string;
  status: number;
  duration: number;
  bytes: number;
  items: number;
  timestamp: string;
  url: string;
  cursorAdvanced: boolean;
}

export interface ErrorInfo {
  id: string;
  endpoint: string;
  error: string;
  retryInSeconds: number;
  timestamp: string;
  attempts: number;
}

export interface CoverageInfo {
  month: string;
  loaded: number;
  estimated: number;
  completion: number;
  remainingPages: number;
}

export interface SlipInfo {
  launchId: string;
  launchName: string;
  oldNet: string;
  newNet: string;
  deltaDays: number;
  changedAt: string;
}

// Worker types
export interface QueueTask {
  id: string;
  endpoint: Endpoint;
  requestUrl: string;
  priority: number;
  notBefore: Date | null;
  cursorHint: Record<string, any> | null;
  attempts: number;
}

export interface RateLimitState {
  bucket: string;
  windowStart: Date;
  callsInWindow: number;
  windowLimit: number;
  cooldownUntil: Date | null;
}

export interface CallResult {
  success: boolean;
  httpStatus: number;
  bytesReceived: number;
  itemsProcessed: number;
  nextUrl: string | null;
  retryInMs: number | null;
  error: string | null;
  cursorAdvanced: boolean;
}

// Analytics types
export interface MonthlyLaunchData {
  month: string;
  totalLaunches: number;
  successfulLaunches: number;
  rollingAverage: number;
}

export interface ProviderShare {
  provider: string;
  launches: number;
  percentage: number;
}

export interface OrbitMix {
  orbit: string;
  count: number;
  percentage: number;
}

export interface MassShare {
  provider: string;
  totalMass: number;
  launchCount: number;
  averageMass: number;
  coverage: number;
}

// Configuration types
export interface WorkerConfig {
  rateWindowLimit: number;
  nearTermDays: number;
  callIntervalMs: number;
  jitterMs: number;
  maxRetryAttempts: number;
}

export interface AuthConfig {
  controlToken: string;
}