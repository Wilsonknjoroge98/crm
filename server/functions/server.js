const cors = require('cors');
const express = require('express');
const app = express();

const { authMiddleware } = require('./middleware/auth');
const { requireAdmin } = require('./middleware/requireAdmin');
const { createCashflowRouter } = require('./endpoints/cashflow');
const { Firestore, Timestamp } = require('firebase-admin/firestore');
const admin = require('firebase-admin');
const {
  agentRouter,
  policyRouter,
  leadRouter,
  clientRouter,
  teamLeaderboardRouter,
  summaryRouter,
  hierarchyRouter,
  eventsRouter,
  expensesRouter,
  leaderboardRouter,
  publicRouter,
  inviteRouter,
  leadVendorsRouter,
  carriersRouter,
  insightsRouter,
  gsqRouter,
  bulkUploadRouter,
  businessRouter,
  offersRouter,
  createAdPublishRouter,
  messagesRouter,
  refundsRouter,
  freeLeadsRouter,
  accessRequestsRouter,
  publicAccessRequestRouter,
  publicStatsRouter,
  leadDemandRouter,
} = require('./endpoints');

admin.initializeApp();
app.use(
  cors({
    origin: [
      'https://crm-dev-dde35.web.app',
      'https://fearless-ins.com',
      'https://hourglasslifegroup.com',
      'https://hourglass-ef3ca.web.app',
      'https://fexdigital.com',
      'https://www.fexdigital.com',
      'https://finalexpensedigital.com',
      'https://www.finalexpensedigital.com',
      'http://localhost:5173',
      'http://localhost:5174',
      'http://localhost:4173',
    ],
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  }),
);
app.use(express.json({ limit: '10mb' }));
app.use(publicRouter);
app.use(publicAccessRequestRouter);
app.use(publicStatsRouter);
app.use(authMiddleware);
app.use('/agent', agentRouter);
app.use('/invite', inviteRouter);
app.use('/policy', policyRouter);
app.use('/leads', leadRouter);
app.use('/client', clientRouter);
app.use('/lead-vendors', leadVendorsRouter);
app.use('/carriers', carriersRouter);
app.use('/team-leaderboard', teamLeaderboardRouter);
app.use('/summary', summaryRouter);
app.use('/hierarchy', hierarchyRouter);
app.use('/events', eventsRouter);
app.use('/expenses', expensesRouter);
app.use('/leaderboard', leaderboardRouter);
app.use('/insights', insightsRouter);
app.use('/gsq', gsqRouter);
app.use('/bulk-upload', bulkUploadRouter);
app.use('/business', businessRouter);
app.use('/offers', offersRouter);
app.use('/ad-publish', createAdPublishRouter());
app.use('/messages', messagesRouter);
app.use('/refunds', refundsRouter);
app.use('/free-leads', freeLeadsRouter);
app.use('/access-requests', accessRequestsRouter);
app.use('/lead-demand', leadDemandRouter);
// /ad-spend, /anthropic-spend, /stripe-charges (admin only)
app.use(createCashflowRouter());

// Legacy Firestore expense write; the page now uses /expenses.
app.post('/expense', requireAdmin, async (req, res) => {
  console.log('Creating expense');
  const db = new Firestore();
  const { name, amount, date } = req.body;

  if (!name || !amount || !date) {
    return res.status(400).json({ error: 'Missing name, amount, or date' });
  }

  try {
    const expenseRef = await db.collection('expenses').add({
      name,
      amount: Math.round(Number(amount)),
      date,
      createdAt: Timestamp.now(),
    });
    res.status(201).json({
      id: expenseRef.id,
      name,
      amount: Math.round(Number(amount)),
      date,
    });
  } catch (error) {
    console.error('Error creating expense:', error);
    res.status(500).json({ error: 'Failed to create expense' });
  }
});

app.post('/error', async (req, res) => {
  const { message, stack, route, uid } = req.body;

  if (!message || !stack || !route || !uid) {
    res.status(400).send({ message: 'Invalid request' });
    return;
  }

  const firestore = new Firestore();
  const errorRef = firestore.collection('errors').doc(uid);

  const errorSnapshot = await errorRef.get();

  if (errorSnapshot.exists) {
    console.log('Error already exists:', uid);
    res.status(200).send({ message: 'Error already logged' });
    return;
  }

  const doc = {
    message,
    stack,
    route,
    uid,
    createdAt: Timestamp.now(),
  };

  if (errorSnapshot.exists) {
    await errorRef.update(doc);
  } else {
    await errorRef.set(doc);
  }

  res.status(200).send({ message: 'Error saved successfully' });
});

module.exports = app;
