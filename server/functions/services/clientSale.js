const logger = require('firebase-functions/logger');
const { Firestore } = require('firebase-admin/firestore');
const { supabaseService } = require('./supabase');
const { markSoldInGSQ, isLiveTransfer } = require('../integrations/GSQ');
const { getHyrosSource } = require('../integrations/hyros');
const { sendPurchaseToMeta } = require('../integrations/pixel');
const { BRANDS, isBrand, parseLeadSource } = require('../shared/brands');

// The mark-sold flow behind POST /client, shared with sales reported by
// outside CRMs. Resolves to the HTTP status and body the caller should send.
//
// saleSource names the outside CRM reporting the sale ('shepherds' or 'agentos').
// It is stored on the client, and a unique index allows one client per lead
// per source, so a webhook retried while the first request is still running
// can't book the sale twice.
const createClientSale = async ({
  agent,
  // eslint-disable-next-line camelcase
  client: { lead_vendor_id: leadVendorId, brand: chosenBrand, ...client },
  saleSource = null,
}) => {
  // derived from gsq's call logs below; older clients still send the answer
  delete client.live_transfer;

  console.log('Received client creation request', {
    route: '/client',
    method: 'POST',
    brand: chosenBrand,
    lead_vendor_id: leadVendorId,
    client,
  });

  // Where the sale came from when there is no lead to link: one of our
  // brands, or a lead vendor (the Create Client dropdown sends one or the other).
  const { source, error: sourceError } = parseLeadSource({
    brand: chosenBrand,
    lead_vendor_id: leadVendorId,
  });

  // phone is the only identity the pipeline needs (lead lookup + gsq sold
  // flag both key on it); email is nullable in the db and instant form
  // leads may arrive without one
  if (!client?.phone) {
    logger.warn('Missing required client fields in clients.js', {
      route: '/client',
      method: 'POST',
      requesterId: agent?.id,
      hasEmail: !!client?.email,
      hasPhone: !!client?.phone,
    });
    return { status: 400, body: { error: 'Missing required client fields' } };
  }
  client.email = client.email || null;

  let leadId = null;

  // Only a lead issued to the requesting agent can be linked. A phone match
  // on another agent's lead is left alone so one agent's sale never claims,
  // or hides, a lead that belongs to someone else.
  const { data: existingLeads, error: existingLeadError } =
    await supabaseService
      .from('leads')
      .select('id, gsq_source, brand')
      .eq('phone', client.phone)
      .eq('agent_id', agent.id)
      .order('created_at', { ascending: false })
      .limit(1);

  if (existingLeadError) {
    logger.error('Error checking for existing lead in clients.js', {
      route: '/client',
      method: 'POST',
      requesterId: agent?.id,
      email: client.email,
      error: existingLeadError,
    });
    return { status: 500, body: { error: 'Failed to check existing leads' } };
  }

  // Refund state isn't checked here: the business card disables mark-sold
  // while a refund is requested or approved, so a lead in that state never
  // reaches this endpoint.
  const existingLead = existingLeads?.[0] || null;

  if (!existingLead && sourceError) {
    return { status: 400, body: { error: sourceError } };
  }

  // the brand of the sale: the linked lead's, or the one picked for a new lead
  const saleBrand = existingLead
    ? existingLead.brand ?? null
    : source.brand ?? null;

  // Only a house-lead sale flips the phone sold in gsq. An agent's sale on
  // their own lead (Referral, Self Generated, other vendors) must not pull
  // the person off the storefront or out of house leads issued to others.
  if (isBrand(saleBrand)) {
    await markSoldInGSQ(client.phone, client.email);
  }

  let liveTransfer = false;

  if (!existingLead) {
    let hyrosSource = null;
    if (isBrand(saleBrand)) {
      hyrosSource = await getHyrosSource(client.phone);
      // a failed lookup shouldn't block the sale; the lead just lands as a
      // non live transfer
      liveTransfer = await isLiveTransfer(
        client.phone,
        agent?.email,
        saleBrand,
      ).catch((error) => {
        logger.error('Error checking live transfer in clients.js', {
          route: '/client',
          method: 'POST',
          requesterId: agent?.id,
          brand: saleBrand,
          errorMessage: error?.message,
        });
        return false;
      });
    }

    const { data: newLead, error: newLeadError } = await supabaseService
      .from('leads')
      .insert({
        first_name: client.first_name,
        last_name: client.last_name,
        email: client.email,
        phone: client.phone,
        state: client.state,
        date_of_birth: client.date_of_birth,
        agent_id: agent?.id,
        sold: true,
        brand: source.brand ?? null,
        lead_vendor_id: source.lead_vendor_id ?? null,
        gsq_live_transfer: liveTransfer,
        gsq_source: hyrosSource,
        health_class: client.health_class ?? null,
      })
      .select('id')
      .maybeSingle();

    if (newLeadError) {
      logger.error('Error creating new lead in clients.js', {
        route: '/client',
        method: 'POST',
        requesterId: agent?.id,
        email: client.email,
        error: newLeadError,
      });
      return { status: 500, body: { error: 'Failed to create lead' } };
    }

    leadId = newLead?.id || null;
  } else {
    leadId = existingLead?.id || null;

    if (leadId && isBrand(saleBrand) && !existingLead.gsq_source) {
      const hyrosSource = await getHyrosSource(client.phone);
      if (hyrosSource) {
        await supabaseService
          .from('leads')
          .update({ gsq_source: hyrosSource })
          .eq('id', leadId);
      }
    }
  }

  const { data: newClient, error: newClientError } = await supabaseService
    .from('clients')
    .insert({
      ...client,
      lead_id: leadId,
      ...(saleSource ? { sale_source: saleSource } : {}),
    })
    .select('*')
    .maybeSingle();

  // 23505 = unique violation on clients_lead_sale_source_key: a concurrent
  // retry of this same sale already inserted the client. Answer like the
  // caller's own "already recorded" check, before the agent link and the
  // Meta Purchase event, so neither is sent twice.
  if (saleSource && newClientError?.code === '23505') {
    const { data: recorded } = await supabaseService
      .from('clients')
      .select('id')
      .eq('lead_id', leadId)
      .eq('sale_source', saleSource)
      .limit(1);

    logger.log('Sale already recorded', {
      saleSource,
      leadId,
      clientId: recorded?.[0]?.id ?? null,
    });
    return {
      status: 200,
      body: {
        message: 'Sale already recorded',
        clientId: recorded?.[0]?.id ?? null,
      },
    };
  }

  if (newClientError) {
    logger.error('Error creating client in clients.js', {
      route: '/client',
      method: 'POST',
      requesterId: agent?.id,
      email: client.email,
      leadId,
      error: newClientError,
    });
    return { status: 500, body: { error: 'Failed to create client' } };
  }

  if (!newClient?.id) {
    logger.error('Supabase insert did not return an id clients.js', {
      route: '/client',
      method: 'POST',
      requesterId: agent?.id,
      email: client.email,
      leadId,
    });
    return { status: 500, body: { error: 'Failed to create client' } };
  }

  const { error: agentClientError } = await supabaseService
    .from('agent_clients')
    .insert({
      agent_id: agent.id,
      client_id: newClient.id,
    });

  if (agentClientError) {
    logger.error('Error creating agent_clients record in clients.js', {
      route: '/client',
      method: 'POST',
      requesterId: agent?.id,
      clientId: newClient.id,
      leadId,
      error: agentClientError,
    });
    return { status: 500, body: { error: 'Failed to link client to agent' } };
  }

  logger.log('Created client successfully', {
    route: '/client',
    method: 'POST',
    requesterId: agent?.id,
    clientId: newClient.id,
    leadId,
    liveTransfer,
  });

  try {
    const ap = Number(newClient.monthly_premium) * 12;

    // the Purchase goes to the sale brand's own pixel, matched to that
    // brand's lead doc; an agent's own lead has no pixel
    const pixelCollection = BRANDS[saleBrand]?.pixelCollection;
    if (ap > 0 && newClient.phone && pixelCollection) {
      const gsqDb = new Firestore({
        projectId: process.env.GSQ_PROJECT_ID,
        credentials: JSON.parse(process.env.GSQ_SERVICE_ACCOUNT_KEY),
      });

      const gsqSnapshot = await gsqDb
        .collection(pixelCollection)
        .where('phone', '==', newClient.phone)
        .limit(1)
        .get();

      if (!gsqSnapshot.empty) {
        await sendPurchaseToMeta(
          ap,
          gsqSnapshot.docs[0].data(),
          newClient,
          saleBrand,
        );
      }
    }
  } catch (error) {
    logger.error(
      'Error sending purchase event to Meta in endpoints/clients.js',
      {
        error,
      },
    );
  }

  return { status: 201, body: newClient };
};

module.exports = { createClientSale };
