const express = require('express');
const logger = require('firebase-functions/logger');
const { supabaseService } = require('../services/supabase');
const dayjs = require('dayjs');
const { Firestore } = require('firebase-admin/firestore');
const STATE_ABBREV_MAP = require('../shared/constants/state_abbrev_map');
const { normalizeAgentPhone } = require('../shared/agent_phone');

// eslint-disable-next-line new-cap
const publicRouter = express.Router();

const STATE_CODES = new Set(Object.values(STATE_ABBREV_MAP));

// Unique upper-case postal codes, or null when any entry isn't one.
const parseStates = (value) => {
  if (!Array.isArray(value)) return null;
  const states = [
    ...new Set(
      value.map((s) => (typeof s === 'string' ? s.trim().toUpperCase() : '')),
    ),
  ];
  return states.every((s) => STATE_CODES.has(s)) ? states : null;
};

// Every lead pool in gsq (GSQ Website, Instant Form, Keyley Website, live transfers)
// only issues to agents whose agents/{email}.states covers the lead's state,
// and live transfers ring agents/{email}.phone, which also gets new-lead
// texts. So both are written there at sign-up. A merge write: gsq's
// ensureAgentDoc backfills the other fields on first purchase and keeps
// these. A value an existing gsq agent already has is left alone. Returns
// the fields written.
const seedAgentDelivery = async (email, { states, phone }) => {
  const db = new Firestore({
    projectId: process.env.GSQ_PROJECT_ID,
    credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
  });
  const ref = db.doc(`agents/${email.toLowerCase()}`);
  const existing = (await ref.get()).data() || {};
  const update = {};
  if (!Array.isArray(existing.states) || existing.states.length === 0) {
    update.states = states;
  }
  if (!existing.phone) update.phone = phone;
  if (Object.keys(update).length > 0) {
    await ref.set(update, { merge: true });
  }
  return Object.keys(update);
};

// True when the auth user is the owner of `email`. False on any mismatch
// or lookup failure, which only skips the gsq write.
const ownsEmail = async (userId, email) => {
  if (typeof email !== 'string' || !email) return false;
  const { data, error } = await supabaseService.auth.admin.getUserById(userId);
  const authEmail = data?.user?.email;
  const owns =
    !error &&
    typeof authEmail === 'string' &&
    authEmail.toLowerCase() === email.toLowerCase();
  if (!owns) {
    logger.warn('Sign-up email does not match its auth user; gsq not written', {
      userId,
      email,
      lookupError: error?.message,
    });
  }
  return owns;
};

publicRouter.get('/invite/validate', async (req, res) => {
  const { token } = req.query;

  if (!token) {
    return res
      .status(400)
      .json({ valid: false, error: 'Missing invite token' });
  }

  try {
    const { data, error } = await supabaseService
      .from('invites')
      .select('id, used, expires_at')
      .eq('token', token)
      .maybeSingle();

    if (error) {
      logger.error('Error validating invite in endpoints/public.js', { error });
      return res
        .status(500)
        .json({ valid: false, error: 'Failed to validate invite' });
    }

    if (!data) {
      return res
        .status(404)
        .json({ valid: false, error: 'Invalid invite token' });
    }

    if (data.used) {
      return res
        .status(410)
        .json({ valid: false, error: 'This invite has already been used' });
    }

    if (dayjs().isAfter(dayjs(data.expires_at))) {
      return res
        .status(410)
        .json({ valid: false, error: 'This invite has expired' });
    }

    // An invite minted by approving an access request carries the
    // applicant's details, so the sign-up form can start filled in. Any
    // other invite (or a failed lookup) just has no prefill.
    const { data: request } = await supabaseService
      .from('access_requests')
      .select('first_name, last_name, email, npn, states, phone')
      .eq('invite_token', token)
      .maybeSingle();

    return res
      .status(200)
      .json({ valid: true, ...(request && { prefill: request }) });
  } catch (error) {
    logger.error('Unexpected error validating invite in endpoints/public.js', {
      error,
    });
    return res
      .status(500)
      .json({ valid: false, error: 'Internal server error' });
  }
});

publicRouter.post('/agent', async (req, res) => {
  try {
    const { agent } = req.body;

    if (!agent?.userId) {
      return res.status(400).json({ error: 'Missing userId' });
    }

    const states = parseStates(agent.states);
    if (!states || states.length === 0) {
      return res
        .status(400)
        .json({ error: 'Pick the states you are licensed in' });
    }

    const phone = normalizeAgentPhone(agent.phone);
    if (!phone) {
      return res.status(400).json({ error: 'Enter a 10-digit US phone number' });
    }

    let uplineAgentId = null;
    let orgId = agent.orgId ?? null;
    let inviteUnused = false;

    if (agent.token) {
      const { data: invite, error: inviteError } = await supabaseService
        .from('invites')
        .select('used, upline_agent_id, agents ( org_id, level )')
        .eq('token', agent.token)
        .maybeSingle();

      if (inviteError) {
        logger.error(
          'Error fetching invite for upline resolution:',
          inviteError,
        );
        return res
          .status(500)
          .json({ error: 'Failed to resolve upline from invite' });
      }

      inviteUnused = !!invite && !invite.used;
      uplineAgentId = invite?.upline_agent_id ?? null;
      orgId = invite?.agents?.org_id ?? null;
      agent.level = invite?.agents?.level - 5 ?? agent.level;
    }

    const payload = {
      first_name: agent.first_name,
      last_name: agent.last_name,
      npn: agent.npn,
      org_id: orgId,
      upline_agent_id: uplineAgentId,
      email: agent.email,
      level: agent.level,
      id: agent.userId,
    };

    logger.log('Agent creation payload:', payload);

    const { data, error } = await supabaseService
      .from('agents')
      .insert([payload])
      .select('*');

    if (error) {
      logger.error('Error creating agent:', error);
      return res.status(500).json({ error: 'Failed to create agent' });
    }

    logger.log('Agent created successfully:', data[0]);

    // This route is public, so gsq is only written for a sign-up that came
    // through an unused invite, and only for the email of the auth user
    // just created: otherwise anyone with an invite could put their phone on
    // another agent's gsq doc and get their new-lead texts. The account
    // already exists by now: a failed write is logged, and the Leads page's
    // Set up still asks for states and a phone.
    if (inviteUnused) {
      try {
        if (await ownsEmail(agent.userId, agent.email)) {
          const written = await seedAgentDelivery(agent.email, {
            states,
            phone,
          });
          logger.log('Delivery details at sign-up', {
            email: agent.email,
            states,
            written,
          });
        }
      } catch (seedError) {
        logger.error('Failed to write delivery details to gsq at sign-up', {
          email: agent.email,
          errorMessage: seedError?.message,
        });
      }
    }

    if (agent.token) {
      await supabaseService
        .from('invites')
        .update({ used: true })
        .eq('token', agent.token);
    }

    return res.status(201).json(data[0]);
  } catch (error) {
    logger.error('Error creating agent:', error);
    return res.status(500).json({ error: 'Failed to create agent' });
  }
});

publicRouter.get('/organizations', async (req, res) => {
  logger.log('Getting organizations');
  try {
    const { data: organizations, error: organizationsError } =
      await supabaseService.from('organizations').select('*');
    if (organizationsError) {
      logger.error('Error fetching organizations:', organizationsError);
      res.status(500).send({ error: 'Failed to fetch organizations' });
    } else {
      logger.log('Fetched organizations:', organizations);
      res.status(200).json(organizations);
    }
  } catch (error) {
    logger.error('Error fetching organizations:', error);
    res.status(500).send({ error: 'Failed to fetch organizations' });
  }
});
module.exports = publicRouter;
