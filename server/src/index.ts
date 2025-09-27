import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { controlRoutes } from './routes/control';
import { analyticsRoutes } from './routes/analytics';
import { deltaRoutes } from './routes/deltas';
import './worker'; // Start the ingestion worker

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(helmet({
  contentSecurityPolicy: false, // Disable for dev
}));
app.use(cors({
  origin: process.env.NODE_ENV === 'production' ? false : true,
}));
app.use(express.json());

// Cache control headers to prevent caching
app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// API Routes
app.use('/api/control', controlRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/deltas', deltaRoutes);

// Health check endpoints
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(Number(PORT), '0.0.0.0', () => {
  console.log(`LL2 Mirror API server running on port ${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});

export default app;