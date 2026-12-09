import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { authService } from '../services/authService.js';
import { cloudSalesSyncService } from '../services/cloudSalesSyncService.js';

const router = Router();
router.use(authenticate);
router.use(authorize(['VIEW_BACKUP', 'MANAGE_SETTINGS']));

router.get('/status', (req, res) => {
  try {
    res.json({ success: true, data: cloudSalesSyncService.getStatus() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/sync-now', async (req, res) => {
  try {
    const ok = await cloudSalesSyncService.syncNow();
    res.json({
      success: ok,
      data: cloudSalesSyncService.getStatus()
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/sync-all', async (req, res) => {
  try {
    const result = await cloudSalesSyncService._runFullSyncCycle({ force: true });
    res.json({
      success: result.todayOk,
      backfilled: result.backfilled,
      data: cloudSalesSyncService.getStatus()
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/requeue', (req, res) => {
  try {
    const data = cloudSalesSyncService.requeuePast30Days();
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/clear-queue', (req, res) => {
  try {
    const { pin } = req.body || {};
    if (!pin) {
      return res.status(400).json({ success: false, error: 'Manager/Admin PIN is required' });
    }
    const verified = authService.verifyManagerPin(String(pin));
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Invalid Manager/Admin PIN' });
    }
    const data = cloudSalesSyncService.clearQueue();
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
