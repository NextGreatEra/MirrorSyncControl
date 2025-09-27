import { ingestionWorker } from './ingestion-worker';

// Start the worker when the module is imported
if (process.env.NODE_ENV !== 'test') {
  ingestionWorker.start().catch(console.error);
}

export { ingestionWorker };