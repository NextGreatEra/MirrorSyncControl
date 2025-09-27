import express from 'express';
import { db } from '../db';
import { launches, agencies } from '../../../shared/src/schema';
import { sql, desc, eq } from 'drizzle-orm';

export const analyticsRoutes = express.Router();

// GET /api/analytics/launches/monthly - Monthly launch counts with rolling average
analyticsRoutes.get('/launches/monthly', async (req, res) => {
  try {
    // Get monthly launch counts for the last 12 months
    const monthlyData = await db
      .select({
        month: sql<string>`date_trunc('month', ${launches.net})::text`,
        totalLaunches: sql<number>`count(*)`,
        successfulLaunches: sql<number>`count(*) filter (where ${launches.statusId} = 3)`, // Assuming 3 = success
      })
      .from(launches)
      .where(sql`${launches.net} >= now() - interval '12 months'`)
      .groupBy(sql`date_trunc('month', ${launches.net})`)
      .orderBy(sql`date_trunc('month', ${launches.net})`);

    // Calculate rolling average
    const response = monthlyData.map((item, index) => {
      const windowStart = Math.max(0, index - 2);
      const windowData = monthlyData.slice(windowStart, index + 1);
      const rollingAverage = windowData.reduce((sum, d) => sum + d.totalLaunches, 0) / windowData.length;

      return {
        month: item.month.slice(0, 7), // YYYY-MM format
        totalLaunches: item.totalLaunches,
        successfulLaunches: item.successfulLaunches,
        rollingAverage: Math.round(rollingAverage * 100) / 100,
      };
    });

    res.json(response);
  } catch (error) {
    console.error('Error fetching monthly launches:', error);
    res.status(500).json({ error: 'Failed to fetch monthly launches' });
  }
});

// GET /api/analytics/provider/share - Launch counts by provider over a window
analyticsRoutes.get('/provider/share', async (req, res) => {
  try {
    const windowMonths = parseInt(req.query.months as string) || 12;

    const providerData = await db
      .select({
        provider: agencies.name,
        launches: sql<number>`count(${launches.id})`,
      })
      .from(launches)
      .leftJoin(agencies, eq(launches.lspId, agencies.id))
      .where(sql`${launches.net} >= now() - interval '${windowMonths} months'`)
      .groupBy(agencies.name)
      .orderBy(desc(sql`count(${launches.id})`))
      .limit(20);

    const totalLaunches = providerData.reduce((sum, p) => sum + p.launches, 0);

    const response = providerData.map(item => ({
      provider: item.provider || 'Unknown',
      launches: item.launches,
      percentage: totalLaunches > 0 ? Math.round((item.launches / totalLaunches) * 10000) / 100 : 0,
    }));

    res.json(response);
  } catch (error) {
    console.error('Error fetching provider share:', error);
    res.status(500).json({ error: 'Failed to fetch provider share' });
  }
});

// GET /api/analytics/orbit/mix - Stacked counts by orbit over time
analyticsRoutes.get('/orbit/mix', async (req, res) => {
  try {
    const windowMonths = parseInt(req.query.months as string) || 12;

    const orbitData = await db
      .select({
        orbit: launches.orbit,
        count: sql<number>`count(*)`,
      })
      .from(launches)
      .where(sql`${launches.net} >= now() - interval '${windowMonths} months'`)
      .groupBy(launches.orbit)
      .orderBy(desc(sql`count(*)`))
      .limit(15);

    const totalLaunches = orbitData.reduce((sum, o) => sum + o.count, 0);

    const response = orbitData.map(item => ({
      orbit: item.orbit || 'Unknown',
      count: item.count,
      percentage: totalLaunches > 0 ? Math.round((item.count / totalLaunches) * 10000) / 100 : 0,
    }));

    res.json(response);
  } catch (error) {
    console.error('Error fetching orbit mix:', error);
    res.status(500).json({ error: 'Failed to fetch orbit mix' });
  }
});

// GET /api/analytics/mass/share - Provider share of known mass
analyticsRoutes.get('/mass/share', async (req, res) => {
  try {
    // This would need payload_flights table to be populated with actual data
    // For now, return placeholder structure
    res.json([
      {
        provider: 'SpaceX',
        totalMass: 50000,
        launchCount: 25,
        averageMass: 2000,
        coverage: 85,
      },
      {
        provider: 'Blue Origin',
        totalMass: 15000,
        launchCount: 10,
        averageMass: 1500,
        coverage: 60,
      },
    ]);
  } catch (error) {
    console.error('Error fetching mass share:', error);
    res.status(500).json({ error: 'Failed to fetch mass share' });
  }
});