import express from 'express';
import cors from 'cors';
import { env, isSupabaseConfigured } from './config/env';
import { bookingRouter } from './routes/booking.routes';
import { contactRouter } from './routes/contact.routes';
import { adminRouter } from './routes/admin.routes';
import { leadsRouter } from './routes/leads.routes';
import { staffRouter } from './routes/staff.routes';

import { supabaseAdmin } from './services/supabase';

const app = express();
app.disable('x-powered-by');
const port = Number(env.PORT) || 5000;

const allowedOrigins = [
  'https://yourstopstudio.netlify.app',
  'http://localhost:3000',
  'http://localhost:3001',
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    console.warn(`[CORS] Blocked origin: ${origin}`);
    return callback(new Error('Not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    status: 'healthy',
    service: 'YourStop Studio Backend API',
    database: isSupabaseConfigured() ? 'Supabase' : 'Local In-Memory Fallback',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/ready', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!supabaseAdmin) {
    res.status(503).json({ success: false, status: 'unavailable' });
    return;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const { error } = await supabaseAdmin.from('bookings').select('id').limit(1).abortSignal(controller.signal);
    res.status(error ? 503 : 200).json({ success: !error, status: error ? 'unavailable' : 'ready' });
  } catch {
    res.status(503).json({ success: false, status: 'unavailable' });
  } finally {
    clearTimeout(timer);
  }
});

app.use('/api/bookings', bookingRouter);
app.use('/api/contacts', contactRouter);
app.use('/api/admin', adminRouter);
app.use('/api/staff', staffRouter);
app.use('/api/leads', leadsRouter);

app.use((req, res) => {
  res.status(404).json({ success: false, error: 'API route not found', path: req.originalUrl });
});

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Global Error]:', err);
  res.status(500).json({
    success: false,
    error: process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message || 'Internal Server Error',
  });
});

app.listen(port, '0.0.0.0', () => {
  console.log('=======================================================');
  console.log('🚀 YourStop Studio API Server');
  console.log(`🌐 Port: ${port}`);
  console.log(`⚡ Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🗄️  Database: ${isSupabaseConfigured() ? '✅ Supabase Live' : '⚠️ Local In-Memory Fallback'}`);
  console.log('🔒 Allowed production origin:');
  console.log('   https://yourstopstudio.netlify.app');
  console.log('=======================================================');
});
