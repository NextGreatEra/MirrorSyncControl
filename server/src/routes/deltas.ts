import express from 'express';
import { db } from '../db';
import { ingestDiffLog } from '../../../shared/src/schema';
import { eq, desc } from 'drizzle-orm';

export const deltaRoutes = express.Router();

// GET /api/deltas/slips - Get recent launch net changes (slips)
deltaRoutes.get('/slips', async (req, res) => {
  try {
    const slips = await db
      .select({
        id: ingestDiffLog.id,
        entityId: ingestDiffLog.entityId,
        oldVal: ingestDiffLog.oldVal,
        newVal: ingestDiffLog.newVal,
        changedAt: ingestDiffLog.changedAt,
      })
      .from(ingestDiffLog)
      .where(eq(ingestDiffLog.field, 'net'))
      .orderBy(desc(ingestDiffLog.changedAt))
      .limit(100);

    const response = slips.map(slip => {
      const oldDate = slip.oldVal as string;
      const newDate = slip.newVal as string;
      
      // Calculate delta in days
      const oldTime = oldDate ? new Date(oldDate).getTime() : 0;
      const newTime = newDate ? new Date(newDate).getTime() : 0;
      const deltaDays = Math.round((newTime - oldTime) / (1000 * 60 * 60 * 24));

      return {
        launchId: slip.entityId || '',
        launchName: `Launch ${slip.entityId}`, // Would need to join with launches table for actual name
        oldNet: oldDate || '',
        newNet: newDate || '',
        deltaDays,
        changedAt: slip.changedAt?.toISOString() || '',
      };
    });

    res.json(response);
  } catch (error) {
    console.error('Error fetching slips:', error);
    res.status(500).json({ error: 'Failed to fetch slips' });
  }
});