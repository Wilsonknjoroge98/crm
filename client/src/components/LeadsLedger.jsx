import { useState } from 'react';
import {
  Box,
  Button,
  Paper,
  FormControlLabel,
  Switch,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { enqueueSnackbar } from 'notistack';
import { patchAccount } from '../utils/query';
import {
  SNACKBAR_SUCCESS_OPTIONS,
  SNACKBAR_ERROR_OPTIONS,
} from '../utils/constants';
import {
  MONO,
  BORDER,
  DIVIDER,
  INK,
  HEADER_SHADE,
  labelSx,
  StatusChip,
} from '../views/marketplace/ui';
import { isFexDigitalOnly, KEYLEY_RINGY_SETUP_URL } from '../utils/crmIntegrations';
import { LEAD_PRODUCTS, purchaseHref } from '../views/marketplace/catalog';

// Built like the marketplace's tier tables (Store.jsx GroupCard): one
// outlined card per source, a shaded header row, rules that run the full
// width of a row.

// Green only for a product that has leads and is delivering them; amber
// for one that would deliver but is held up; grey for one with nothing
// left to deliver.
const STATUS = {
  active: { label: 'Active', tone: 'success' },
  paused: { label: 'Paused', tone: 'warning' },
  setup: { label: 'Needs setup', tone: 'warning' },
  empty: { label: 'Empty', tone: 'neutral' },
};

const statusOf = ({ needsSetup, paused, balance }) => {
  if (needsSetup) return 'setup';
  if (paused) return 'paused';
  return balance > 0 ? 'active' : 'empty';
};

// Fixed tracks after the first, so the GSQ and Keyley cards line up with
// each other, not just within themselves.
const COLUMNS = {
  display: 'grid',
  gridTemplateColumns: {
    xs: 'minmax(0, 1fr) 48px 104px',
    sm: 'minmax(0, 1fr) 112px 64px 136px 104px',
  },
  columnGap: { xs: 2, sm: 3 },
  alignItems: 'center',
  px: { xs: 2, sm: 3 },
};
const WIDE_ONLY = { display: { xs: 'none', sm: 'block' } };
const CARD_SX = { borderRadius: 2, borderColor: BORDER, overflow: 'hidden' };

const Num = ({ children, sx }) => (
  <Box component='span' sx={{ fontFamily: MONO, ...sx }}>
    {children}
  </Box>
);

// "Dec 4, 3:12 PM" this year, "Dec 4, 2025" before it. The tooltip has the
// full timestamp in the viewer's timezone.
const shortTimestamp = (seconds) => {
  const date = dayjs.unix(seconds);
  return date.year() === dayjs().year()
    ? date.format('MMM D, h:mm A')
    : date.format('MMM D, YYYY');
};

const fullTimestamp = (seconds) => {
  const date = dayjs.unix(seconds).toDate();
  const tzAbbr = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
    .formatToParts(date)
    .find((part) => part.type === 'timeZoneName')?.value;
  const formatted = dayjs(date).format('MMM D, YYYY h:mm A');
  return tzAbbr ? `${formatted} ${tzAbbr}` : formatted;
};

// +15125550134 → (512) 555-0134
const formatPhone = (phone) => {
  const digits = String(phone ?? '')
    .replace(/\D/g, '')
    .slice(-10);
  return digits.length === 10
    ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
    : phone || '';
};

// Same as the marketplace's secondary buttons (Cart's Continue Shopping);
// `primary` is the dark fill for the step that gets delivery moving again.
const ActionButton = ({ primary, sx, ...props }) => (
  <Button
    size='small'
    variant={primary ? 'contained' : 'outlined'}
    color='primary'
    disableElevation
    {...props}
    sx={{
      width: '100%',
      whiteSpace: 'nowrap',
      ...(!primary && { borderColor: BORDER }),
      ...sx,
    }}
  />
);

// What the action column says when there's nothing for the agent to do.
const ActionNote = ({ children }) => (
  <Typography
    sx={{
      fontSize: '0.75rem',
      color: 'text.secondary',
      textAlign: 'center',
      lineHeight: 1.3,
    }}
  >
    {children}
  </Typography>
);

const productById = (id) => LEAD_PRODUCTS.find((product) => product.id === id);

// The outlined card, title and shaded header row both ledgers use.
const LedgerCard = ({ title, columns, headers, children }) => (
  <Paper
    variant='outlined'
    sx={{
      ...CARD_SX,
      borderTop: '3px solid',
      borderTopColor: 'secondary.main',
    }}
  >
    <Typography
      component='h3'
      sx={{
        ...labelSx,
        fontSize: '0.8rem',
        color: INK,
        px: { xs: 2, sm: 3 },
        py: 2,
      }}
    >
      {title}
    </Typography>

    <Box
      sx={{
        ...columns,
        py: 1.25,
        bgcolor: HEADER_SHADE,
        borderTop: `1px solid ${DIVIDER}`,
        borderBottom: `1px solid ${DIVIDER}`,
      }}
    >
      {headers}
    </Box>

    {children}
  </Paper>
);

const SourceCard = ({ title, rows }) => (
  <LedgerCard
    title={title}
    columns={COLUMNS}
    headers={
      <>
        <Typography sx={labelSx}>Product</Typography>
        <Typography sx={{ ...labelSx, ...WIDE_ONLY }}>Status</Typography>
        <Typography sx={labelSx}>Balance</Typography>
        <Typography sx={{ ...labelSx, ...WIDE_ONLY }}>
          Last delivered
        </Typography>
        <span />
      </>
    }
  >
    {rows.map((row, i) => {
      // Empty rows step back to secondary text so funded ones stand out;
      // colour rather than opacity, so the text keeps its contrast.
      const muted = row.status === 'empty';
      return (
        <Box
          key={row.name}
          sx={{
            ...COLUMNS,
            py: 2,
            ...(i > 0 && { borderTop: `1px solid ${DIVIDER}` }),
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography
              sx={{
                fontWeight: 600,
                color: muted ? 'text.secondary' : 'text.primary',
              }}
            >
              {row.name}
            </Typography>
            <Typography
              component='div'
              sx={{
                fontSize: '0.8125rem',
                color:
                  row.status === 'setup' ? 'warning.main' : 'text.secondary',
              }}
            >
              {row.detail}
            </Typography>
          </Box>
          <Box sx={WIDE_ONLY}>
            <StatusChip
              label={STATUS[row.status].label}
              tone={STATUS[row.status].tone}
            />
          </Box>
          <Num
            sx={{
              fontWeight: muted ? 500 : 700,
              color: muted ? 'text.secondary' : 'text.primary',
            }}
          >
            {row.balance}
          </Num>
          <Box sx={WIDE_ONLY}>
            {row.lastSeconds ? (
              <Tooltip title={fullTimestamp(row.lastSeconds)}>
                <Box
                  component='span'
                  sx={{
                    fontFamily: MONO,
                    fontSize: '0.8125rem',
                    color: 'text.secondary',
                  }}
                >
                  {shortTimestamp(row.lastSeconds)}
                </Box>
              </Tooltip>
            ) : (
              <Num sx={{ fontSize: '0.8125rem', color: 'text.disabled' }}>
                —
              </Num>
            )}
          </Box>
          <Box>{row.action}</Box>
        </Box>
      );
    })}
  </LedgerCard>
);

const AgentLedger = ({
  data,
  email,
  states,
  hasCrm,
  hasKeyleyCrm,
  deliver,
  onToggleDeliver,
  isDeliverPending,
  onEditStates,
  onManageCrms,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState('');

  const fexDigitalOnly = isFexDigitalOnly(data);
  const gsqDeliveryReady = fexDigitalOnly || hasCrm;
  const keyleyDeliveryReady = fexDigitalOnly || hasKeyleyCrm;
  const { mutate: saveDeliveryMode, isPending: isDeliveryModePending } = useMutation({
    mutationFn: patchAccount,
    onSuccess: (_, { data: saved }) => {
      queryClient.setQueriesData({ queryKey: ['account'] }, (account) =>
        account ? { ...account, fexDigitalOnly: saved.fexDigitalOnly } : account,
      );
      queryClient.invalidateQueries({ queryKey: ['account'] });
      enqueueSnackbar('Delivery preference saved', SNACKBAR_SUCCESS_OPTIONS);
    },
    onError: (error) => {
      enqueueSnackbar(
        error?.response?.data?.message || 'Failed to save delivery preference.',
        SNACKBAR_ERROR_OPTIONS,
      );
    },
  });

  const phone = data?.phone;
  const startPhoneEdit = () => {
    setPhoneDraft(formatPhone(phone));
    setEditingPhone(true);
  };

  const { mutate: savePhone, isPending: isPhonePending } = useMutation({
    mutationFn: patchAccount,
    onSuccess: () => {
      enqueueSnackbar('Phone number updated', SNACKBAR_SUCCESS_OPTIONS);
      setEditingPhone(false);
      queryClient.invalidateQueries({ queryKey: ['account'] });
    },
    onError: (error) => {
      enqueueSnackbar(
        error?.response?.data?.message || 'Failed to update phone number.',
        SNACKBAR_ERROR_OPTIONS,
      );
    },
  });
  const submitPhone = () => {
    if (phoneDraft.trim()) {
      savePhone({ data: { email, phone: phoneDraft.trim() } });
    }
  };

  // Straight to that product's Stripe checkout, the same link the
  // Marketplace uses; the Marketplace itself for a product without one.
  const purchaseAction = (product) => {
    const href = product && purchaseHref(product, email);
    return href ? (
      <Button
        size='small'
        href={href}
        target='_blank'
        rel='noopener noreferrer'
        sx={{ width: '100%' }}
      >
        Purchase
      </Button>
    ) : (
      <Button
        size='small'
        onClick={() => navigate('/purchase-leads')}
        sx={{ width: '100%' }}
      >
        Purchase
      </Button>
    );
  };

  // One action per row, in this order: the blocking setup step, the
  // agent's own pause (GSQ Web only), a pause only admins can lift, a
  // top-up when it's empty, otherwise nothing to do.
  const buildRow = ({
    name,
    detail,
    balance,
    lastSeconds,
    productId,
    needsSetup,
    setupAction,
    agentPaused,
    pausable,
    adminPaused,
  }) => {
    const paused = agentPaused || adminPaused;
    let action;
    if (needsSetup) action = setupAction;
    else if (pausable && agentPaused) {
      action = (
        <ActionButton
          primary
          disabled={isDeliverPending}
          onClick={() => onToggleDeliver(true)}
        >
          Resume
        </ActionButton>
      );
    } else if (adminPaused) action = <ActionNote>Paused by admin</ActionNote>;
    else if (balance === 0) action = purchaseAction(productById(productId));
    else if (pausable) {
      action = (
        <ActionButton
          disabled={isDeliverPending}
          onClick={() => onToggleDeliver(false)}
        >
          Pause
        </ActionButton>
      );
    } else action = <ActionNote>Automatic</ActionNote>;

    return {
      name,
      detail,
      balance,
      lastSeconds,
      action,
      status: statusOf({ needsSetup, paused, balance }),
    };
  };

  // Instant Form and Keyley Web start on their own once states and a CRM
  // are set. Instant Form opens the first missing local setting; Keyley
  // opens its dedicated onboarding guide.
  const hasStates = states.length > 0;
  const crmSetupDetail = ({ crmConnected, ringyNote }) => {
    if (crmConnected && hasStates)
      return fexDigitalOnly ? 'Delivers to FEX Digital only' : 'Delivers automatically';
    if (!crmConnected && !hasStates)
      return 'Select states and choose FEX Digital only or connect a CRM';
    if (!hasStates) return 'Select your licensed states';
    return ringyNote
      ? 'Choose FEX Digital only or connect a CRM. Ringy needs its own Keyley connection.'
      : 'Choose FEX Digital only or connect a CRM';
  };
  const deliverySetup = (
    <ActionButton
      primary
      onClick={() => (states.length === 0 ? onEditStates() : onManageCrms())}
    >
      Set up
    </ActionButton>
  );
  const keyleySetup = (
    <ActionButton
      primary
      href={KEYLEY_RINGY_SETUP_URL}
      target='_blank'
      rel='noopener noreferrer'
    >
      Set up
    </ActionButton>
  );
  const phoneSetup = (
    <ActionButton primary onClick={startPhoneEdit}>
      Set up
    </ActionButton>
  );

  // A live transfer pool's deliver flag is admin-only. "Last delivered" is
  // lastBridgedDate: the last call the agent accepted, whether or not it ran
  // past the 90 seconds that use up a transfer.
  // The dialer only rings agents licensed in the caller's state
  // (isLicensedForCaller in gsq). An empty list matches no one; a missing
  // one, on older docs, matches everyone, so only empty counts as unset.
  const transferStatesMissing =
    Array.isArray(data?.states) && data.states.length === 0;
  const liveTransferDetail = () => {
    if (!phone && transferStatesMissing) {
      return 'Add a phone number and select your states';
    }
    if (!phone) return 'Add a phone number to receive calls';
    if (transferStatesMissing) return 'Select your licensed states';
    return 'Rings your phone';
  };
  const liveTransferRow = ({ productId, adminPaused, balance, lastSeconds }) =>
    buildRow({
      name: 'Live Transfer',
      detail: liveTransferDetail(),
      balance,
      lastSeconds,
      productId,
      needsSetup: !phone || transferStatesMissing,
      // The phone first: it's edited right here; states open their dialog.
      setupAction: phone ? (
        <ActionButton primary onClick={onEditStates}>
          Set up
        </ActionButton>
      ) : (
        phoneSetup
      ),
      adminPaused,
    });

  const sources = [
    {
      title: 'GSQ',
      rows: [
        buildRow({
          name: 'Web',
          detail: (
            <>
              <Num>{data?.verified ?? 0}</Num> verified ·{' '}
              <Num>{data?.unverified ?? 0}</Num> unverified
              {!(hasStates && gsqDeliveryReady) && (
                <Box component='span' sx={{ display: 'block' }}>
                  {crmSetupDetail({ crmConnected: gsqDeliveryReady })}
                </Box>
              )}
            </>
          ),
          balance: data?.outstandingLeads ?? 0,
          lastSeconds: data?.lastIssuedDate?._seconds,
          productId: 'website',
          needsSetup: !(hasStates && gsqDeliveryReady),
          setupAction: deliverySetup,
          pausable: true,
          agentPaused: !deliver,
        }),
        buildRow({
          name: 'Instant Form',
          detail: crmSetupDetail({ crmConnected: gsqDeliveryReady }),
          balance: data?.instantForms ?? 0,
          lastSeconds: data?.instantFormsLastIssuedDate?._seconds,
          productId: 'instant',
          needsSetup: !(hasStates && gsqDeliveryReady),
          setupAction: deliverySetup,
        }),
        liveTransferRow({
          productId: 'transfer',
          adminPaused: data?.liveTransfersPaused,
          balance: data?.liveTransfers ?? 0,
          lastSeconds: data?.lastBridgedDate?._seconds,
        }),
      ],
    },
    {
      title: 'Keyley',
      rows: [
        buildRow({
          name: 'Web',
          // The Ringy note only helps an agent who has Ringy on for GSQ:
          // Keyley needs its own Ringy connection (keyleyRingyEnabled).
          detail: crmSetupDetail({
            crmConnected: keyleyDeliveryReady,
            ringyNote: data?.ringyEnabled === true,
          }),
          balance: data?.keyleyLeads ?? 0,
          lastSeconds: data?.keyleyLastIssuedDate?._seconds,
          productId: 'keyley',
          needsSetup: !(hasStates && keyleyDeliveryReady),
          setupAction: fexDigitalOnly ? deliverySetup : keyleySetup,
        }),
        liveTransferRow({
          productId: 'keyley_transfer',
          adminPaused: data?.keyleyLiveTransfersPaused,
          balance: data?.keyleyLiveTransfers ?? 0,
          lastSeconds: data?.keyleyLastBridgedDate?._seconds,
        }),
      ],
    },
  ];

  const totalBalance = sources
    .flatMap(({ rows }) => rows)
    .reduce((sum, row) => sum + row.balance, 0);

  const panelSx = {
    px: { xs: 2, sm: 3 },
    py: 2.5,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
    minWidth: 0,
  };

  return (
    <Stack spacing={2.5} sx={{ maxWidth: 880 }}>
      <Paper variant='outlined' sx={{ ...CARD_SX, px: { xs: 2, sm: 3 }, py: 2.5 }}>
        <Typography component='h3' sx={{ ...labelSx, mb: 1 }}>
          Lead delivery
        </Typography>
        <FormControlLabel
          sx={{ ml: 0, mr: 0, gap: 1 }}
          label='Use FEX Digital only'
          control={
            <Switch
              checked={fexDigitalOnly}
              disabled={isDeliveryModePending || !email}
              slotProps={{ input: { 'aria-describedby': 'fex-digital-only-description' } }}
              onChange={(event) => saveDeliveryMode({
                data: { email, fexDigitalOnly: event.target.checked },
              })}
            />
          }
        />
        <Typography id='fex-digital-only-description' variant='body2' color='text.secondary' sx={{ mt: 1 }}>
          Applies to GSQ Website, GSQ Instant Forms and Keyley. New leads go to FEX
          Digital, not external CRMs or their SMS bots. Saved integrations, balances,
          licensed states and pause controls are kept. Live transfers and existing
          bot automations are unchanged.
        </Typography>
        <Typography variant='body2' sx={{ mt: 1, fontWeight: 600 }} role='status'>
          {isDeliveryModePending ? 'Saving delivery preference…' : fexDigitalOnly
            ? 'FEX Digital only is on. No external CRM connection required.'
            : 'FEX Digital only is off. An enabled external integration is required.'}
        </Typography>
      </Paper>
      {/* Account-level summary: what's left to deliver, and the number
          live transfers and new-lead texts go to. */}
      <Paper
        variant='outlined'
        sx={{
          ...CARD_SX,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
        }}
      >
        <Box sx={panelSx}>
          <Box>
            <Typography sx={{ ...labelSx, mb: 0.5 }}>Total balance</Typography>
            <Stack direction='row' spacing={1} alignItems='baseline'>
              <Num sx={{ fontSize: '2rem', fontWeight: 700, lineHeight: 1 }}>
                {totalBalance}
              </Num>
              <Typography color='text.secondary' sx={{ fontSize: '0.875rem' }}>
                {totalBalance === 1 ? 'lead' : 'leads'}
              </Typography>
            </Stack>
          </Box>
        </Box>

        {/* agents/{email} plus every live transfer pool the agent is in,
            written together server-side. */}
        <Box
          sx={{
            ...panelSx,
            borderTop: { xs: `1px solid ${BORDER}`, md: 'none' },
            borderLeft: { md: `1px solid ${BORDER}` },
            ...(editingPhone && { alignItems: 'flex-start' }),
          }}
        >
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography
              component='label'
              htmlFor='agent-phone'
              sx={{ ...labelSx, mb: 0.5 }}
            >
              Phone
            </Typography>
            {editingPhone ? (
              <TextField
                id='agent-phone'
                size='small'
                type='tel'
                autoFocus
                fullWidth
                value={phoneDraft}
                onChange={(event) => setPhoneDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submitPhone();
                  if (event.key === 'Escape') setEditingPhone(false);
                }}
                slotProps={{
                  htmlInput: { style: { fontFamily: MONO } },
                  formHelperText: { sx: { mx: 0 } },
                }}
              />
            ) : (
              <>
                {phone ? (
                  <Num
                    sx={{
                      display: 'block',
                      fontSize: '1.25rem',
                      fontWeight: 700,
                      lineHeight: 1.6,
                    }}
                  >
                    {formatPhone(phone)}
                  </Num>
                ) : (
                  <Typography color='text.secondary' sx={{ lineHeight: 2 }}>
                    No number on file
                  </Typography>
                )}
                <Typography
                  color='text.secondary'
                  sx={{ fontSize: '0.8125rem', mt: 0.5 }}
                >
                  Receives live transfers and new-lead texts.
                </Typography>
              </>
            )}
          </Box>
          {editingPhone ? (
            <Stack spacing={1} sx={{ width: 88, pt: 3 }}>
              <ActionButton
                primary
                disabled={isPhonePending || !phoneDraft.trim()}
                onClick={submitPhone}
              >
                {isPhonePending ? 'Saving…' : 'Save'}
              </ActionButton>
              <ActionButton
                disabled={isPhonePending}
                onClick={() => setEditingPhone(false)}
              >
                Cancel
              </ActionButton>
            </Stack>
          ) : (
            <Box sx={{ width: 88 }}>
              <ActionButton onClick={startPhoneEdit}>
                {phone ? 'Edit' : 'Add'}
              </ActionButton>
            </Box>
          )}
        </Box>
      </Paper>

      {sources.map((source) => (
        <SourceCard key={source.title} {...source} />
      ))}
    </Stack>
  );
};

// Admins see what's owed across every agent, by product, rather than an
// agent's own delivery status. Same cards; Agents counts the agents holding
// a balance of that product.
const ADMIN_COLUMNS = {
  ...COLUMNS,
  gridTemplateColumns: {
    xs: 'minmax(0, 1fr) 64px 88px',
    sm: 'minmax(0, 1fr) 112px 136px',
  },
};

const AdminLedger = ({ data }) => {
  const counts = data?.agentCounts || {};
  const sources = [
    {
      title: 'GSQ',
      rows: [
        {
          name: 'Web',
          detail: (
            <>
              <Num>{data?.verified ?? 0}</Num> verified ·{' '}
              <Num>{data?.unverified ?? 0}</Num> unverified
            </>
          ),
          total: data?.outstandingLeads ?? 0,
          agents: counts.web ?? 0,
        },
        {
          name: 'Instant Form',
          total: data?.instantForms ?? 0,
          agents: counts.instant ?? 0,
        },
        {
          name: 'Live Transfer',
          total: data?.liveTransfers ?? 0,
          agents: counts.transfer ?? 0,
        },
      ],
    },
    {
      title: 'Keyley',
      rows: [
        {
          name: 'Web',
          total: data?.keyleyLeads ?? 0,
          agents: counts.keyley ?? 0,
        },
        {
          name: 'Live Transfer',
          total: data?.keyleyLiveTransfers ?? 0,
          agents: counts.keyley_transfer ?? 0,
        },
      ],
    },
  ];
  const total = sources
    .flatMap(({ rows }) => rows)
    .reduce((sum, row) => sum + row.total, 0);

  return (
    <Stack spacing={2.5} sx={{ maxWidth: 880 }}>
      <Paper
        variant='outlined'
        sx={{ ...CARD_SX, px: { xs: 2, sm: 3 }, py: 2.5 }}
      >
        <Typography sx={{ ...labelSx, mb: 0.5 }}>Total outstanding</Typography>
        <Stack direction='row' spacing={1} alignItems='baseline'>
          <Num sx={{ fontSize: '2rem', fontWeight: 700, lineHeight: 1 }}>
            {total.toLocaleString()}
          </Num>
          <Typography color='text.secondary' sx={{ fontSize: '0.875rem' }}>
            {total === 1 ? 'lead' : 'leads'} owed across all agents
          </Typography>
        </Stack>
      </Paper>

      {sources.map(({ title, rows }) => (
        <LedgerCard
          key={title}
          title={title}
          columns={ADMIN_COLUMNS}
          headers={
            <>
              <Typography sx={labelSx}>Product</Typography>
              <Typography sx={labelSx}>Agents</Typography>
              <Typography sx={labelSx}>Outstanding</Typography>
            </>
          }
        >
          {rows.map((row, i) => {
            const muted = row.total === 0;
            return (
              <Box
                key={row.name}
                sx={{
                  ...ADMIN_COLUMNS,
                  py: 2,
                  ...(i > 0 && { borderTop: `1px solid ${DIVIDER}` }),
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography
                    sx={{
                      fontWeight: 600,
                      color: muted ? 'text.secondary' : 'text.primary',
                    }}
                  >
                    {row.name}
                  </Typography>
                  {row.detail && (
                    <Typography
                      component='div'
                      sx={{ fontSize: '0.8125rem', color: 'text.secondary' }}
                    >
                      {row.detail}
                    </Typography>
                  )}
                </Box>
                <Num sx={{ color: 'text.secondary' }}>
                  {row.agents.toLocaleString()}
                </Num>
                <Num
                  sx={{
                    fontWeight: muted ? 500 : 700,
                    color: muted ? 'text.secondary' : 'text.primary',
                  }}
                >
                  {row.total.toLocaleString()}
                </Num>
              </Box>
            );
          })}
        </LedgerCard>
      ))}
    </Stack>
  );
};

// The super-admin account's profile data is the all-agent totals (GET /gsq
// sets aggregate), so it gets the totals view instead of its own ledger.
const LeadsLedger = (props) =>
  props.data?.aggregate ? (
    <AdminLedger data={props.data} />
  ) : (
    <AgentLedger {...props} />
  );

export default LeadsLedger;
