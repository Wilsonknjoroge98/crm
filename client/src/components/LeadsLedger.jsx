import { useState } from 'react';
import {
  Box,
  Button,
  Chip,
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

const SERIF = '"Libre Baskerville", serif';
const SANS = '"Inter", sans-serif';
const MONO = '"JetBrains Mono", monospace';
const RULE = '#EEECE9';

// Every number on this tab is set in JetBrains Mono.
const Num = ({ children, sx }) => (
  <Box component='span' sx={{ fontFamily: MONO, ...sx }}>
    {children}
  </Box>
);

const STATUS = {
  active: {
    label: 'Active',
    bgcolor: 'success.light',
    color: 'success.main',
    border: 'rgba(63, 111, 91, 0.2)',
  },
  paused: {
    label: 'Paused',
    bgcolor: '#F3F2F0',
    color: 'text.secondary',
    border: '#E5E7EB',
  },
  setup: {
    label: 'Needs setup',
    bgcolor: 'warning.light',
    color: 'warning.main',
    border: 'rgba(183, 129, 3, 0.25)',
  },
};

const StatusPill = ({ status }) => {
  const { label, bgcolor, color, border } = STATUS[status];
  return (
    <Chip
      label={label}
      size='small'
      sx={{
        height: 20,
        borderRadius: 10,
        fontFamily: SANS,
        fontSize: '0.65rem',
        fontWeight: 700,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        bgcolor,
        color,
        border: `1px solid ${border}`,
        '& .MuiChip-label': { px: 1 },
      }}
    />
  );
};

const LABEL_SX = {
  fontFamily: SANS,
  fontSize: '0.675rem',
  fontWeight: 700,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  color: 'text.secondary',
};

// "Dec 4 · 3:12 PM" this year, "Dec 4, 2025" before it. The full
// timestamp, with the viewer's timezone, is in the tooltip.
const shortTimestamp = (seconds) => {
  const date = dayjs.unix(seconds);
  return date.year() === dayjs().year()
    ? date.format('MMM D · h:mm A')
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

// The whole table is ONE grid, so every row shares the same column
// tracks; a row's cells sit in it through display: contents. Per-row grids
// drifted whenever one row held a button and another didn't.
const TABLE_COLUMNS = {
  xs: 'minmax(0, 1fr) auto auto',
  sm: 'minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 0.6fr) minmax(0, 1.2fr) 88px',
};
const WIDE_ONLY = { display: { xs: 'none', sm: 'block' } };
const CELL = { py: 1.75, borderTop: `1px solid ${RULE}`, minWidth: 0 };

const ActionButton = ({ children, primary, ...props }) => (
  <Button
    size='small'
    variant={primary ? 'contained' : 'outlined'}
    disableElevation
    {...props}
    sx={{
      minWidth: 0,
      px: 1.5,
      fontFamily: SANS,
      fontWeight: 600,
      textTransform: 'none',
      borderRadius: 1.5,
      ...(primary
        ? {
            bgcolor: 'text.primary',
            color: '#fff',
            '&:hover': { bgcolor: '#000' },
          }
        : {
            color: 'text.primary',
            borderColor: '#D6D3D1',
            '&:hover': { borderColor: 'text.primary', bgcolor: 'transparent' },
          }),
    }}
  >
    {children}
  </Button>
);

// Amounts right-align so digits stack by place value; dates left-align so
// "Dec 4" and "Nov 28" start on the same edge.
const LedgerRow = ({ name, detail, status, balance, lastSeconds, action }) => (
  <Box sx={{ display: 'contents' }}>
    <Box sx={CELL}>
      <Stack direction='row' spacing={1} alignItems='center'>
        <Typography sx={{ fontFamily: SANS, fontWeight: 600, fontSize: 14 }}>
          {name}
        </Typography>
        <Box sx={{ display: { xs: 'inline-flex', sm: 'none' } }}>
          <StatusPill status={status} />
        </Box>
      </Stack>
      <Typography
        component='div'
        sx={{
          fontFamily: SANS,
          fontSize: 12,
          mt: 0.25,
          color: status === 'setup' ? 'warning.main' : 'text.secondary',
        }}
      >
        {detail}
      </Typography>
    </Box>
    <Box sx={{ ...CELL, ...WIDE_ONLY }}>
      <StatusPill status={status} />
    </Box>
    <Box sx={{ ...CELL, textAlign: 'right' }}>
      <Num sx={{ fontWeight: 700, fontSize: 14 }}>{balance}</Num>
    </Box>
    <Box sx={{ ...CELL, ...WIDE_ONLY }}>
      {lastSeconds ? (
        <Tooltip title={fullTimestamp(lastSeconds)}>
          <Box
            component='span'
            sx={{ fontFamily: MONO, fontSize: 12, color: 'text.secondary' }}
          >
            {shortTimestamp(lastSeconds)}
          </Box>
        </Tooltip>
      ) : (
        <Num sx={{ fontSize: 12, color: 'text.disabled' }}>—</Num>
      )}
    </Box>
    <Box sx={{ ...CELL, textAlign: 'right' }}>{action}</Box>
  </Box>
);

const SourceHeading = ({ children }) => (
  <Typography
    component='h3'
    sx={{
      gridColumn: '1 / -1',
      fontFamily: SERIF,
      fontWeight: 700,
      fontSize: 15,
      pt: 2.25,
      pb: 1,
      mt: 1.5,
      borderTop: '1px solid',
      borderColor: 'text.primary',
    }}
  >
    {children}
  </Typography>
);

const TextAction = (props) => (
  <Button
    size='small'
    {...props}
    sx={{
      fontFamily: SANS,
      fontWeight: 600,
      textTransform: 'none',
      color: 'text.primary',
      textDecoration: 'underline',
      textUnderlineOffset: 3,
      minWidth: 0,
      '&:hover': { textDecoration: 'underline', bgcolor: 'transparent' },
    }}
  />
);

const LeadsLedger = ({
  data,
  email,
  states,
  isInstantActive,
  isKeyleyActive,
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

  // Instant Form and Keyley Web start on their own once states and a CRM
  // are set, so their only action is the missing step.
  const setUpDelivery = () =>
    states.length === 0 ? onEditStates() : onManageCrms();
  const setUpAction = (
    <ActionButton primary onClick={setUpDelivery}>
      Set up
    </ActionButton>
  );

  // A live transfer pool's deliver flag is admin-only: agents see the
  // pause but can't lift it.
  const liveTransferRow = ({ paused, balance, lastSeconds }) => ({
    name: 'Live Transfer',
    status: paused ? 'paused' : phone ? 'active' : 'setup',
    detail: paused ? (
      'Paused by our team'
    ) : phone ? (
      <>
        Rings <Num>{formatPhone(phone)}</Num>
      </>
    ) : (
      'Add a phone number to receive calls'
    ),
    balance,
    lastSeconds,
    action:
      !paused && !phone ? (
        <ActionButton primary onClick={startPhoneEdit}>
          Set up
        </ActionButton>
      ) : null,
  });

  const sources = [
    {
      name: 'GSQ',
      rows: [
        {
          name: 'Web',
          status: deliver ? 'active' : 'paused',
          detail: (
            <>
              <Num>{data?.verified ?? 0}</Num> verified ·{' '}
              <Num>{data?.unverified ?? 0}</Num> unverified
            </>
          ),
          balance: data?.outstandingLeads ?? 0,
          lastSeconds: data?.lastIssuedDate?._seconds,
          action: (
            <ActionButton
              disabled={isDeliverPending}
              onClick={() => onToggleDeliver(!deliver)}
            >
              {deliver ? 'Pause' : 'Resume'}
            </ActionButton>
          ),
        },
        {
          name: 'Instant Form',
          status: isInstantActive ? 'active' : 'setup',
          detail: isInstantActive
            ? 'Delivers automatically'
            : 'Waiting on states and a CRM',
          balance: data?.instantForms ?? 0,
          lastSeconds: data?.instantFormsLastIssuedDate?._seconds,
          action: isInstantActive ? null : setUpAction,
        },
        liveTransferRow({
          paused: data?.liveTransfersPaused,
          balance: data?.liveTransfers ?? 0,
          lastSeconds: data?.lastBridgedDate?._seconds,
        }),
      ],
    },
    {
      name: 'Keyley',
      rows: [
        {
          name: 'Web',
          status: isKeyleyActive ? 'active' : 'setup',
          detail: isKeyleyActive
            ? 'Delivers automatically'
            : states.length === 0
              ? 'Waiting on licensed states'
              : 'Waiting on a CRM. Ringy needs its own Keyley connection.',
          balance: data?.keyleyLeads ?? 0,
          lastSeconds: data?.keyleyLastIssuedDate?._seconds,
          action: isKeyleyActive ? null : setUpAction,
        },
        liveTransferRow({
          paused: data?.keyleyLiveTransfersPaused,
          balance: data?.keyleyLiveTransfers ?? 0,
          lastSeconds: data?.keyleyLastBridgedDate?._seconds,
        }),
      ],
    },
  ];

  const totalBalance = sources
    .flatMap(({ rows }) => rows)
    .reduce((sum, row) => sum + row.balance, 0);

  return (
    <Box sx={{ maxWidth: 720 }}>
      <Stack
        direction='row'
        justifyContent='space-between'
        alignItems='flex-end'
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography sx={{ ...LABEL_SX, mb: 0.5 }}>Total balance</Typography>
          <Stack direction='row' spacing={1.25} alignItems='baseline'>
            <Num
              sx={{ fontSize: 40, fontWeight: 700, letterSpacing: '-0.02em' }}
            >
              {totalBalance}
            </Num>
            <Typography
              sx={{ fontFamily: SANS, fontSize: 14, color: 'text.secondary' }}
            >
              {totalBalance === 1 ? 'lead' : 'leads'}
            </Typography>
          </Stack>
        </Box>
        <Button
          variant='contained'
          onClick={() => navigate('/purchase-leads')}
          sx={{
            bgcolor: 'action.main',
            color: 'action.contrastText',
            fontWeight: 600,
            '&:hover': { bgcolor: '#C49F2B' },
          }}
        >
          Purchase Leads
        </Button>
      </Stack>

      <Box
        component='section'
        aria-label='Lead products'
        sx={{
          display: 'grid',
          gridTemplateColumns: TABLE_COLUMNS,
          alignItems: 'center',
          columnGap: 1.5,
        }}
      >
        <Typography sx={{ ...LABEL_SX, pb: 1.25 }}>Product</Typography>
        <Typography sx={{ ...LABEL_SX, ...WIDE_ONLY, pb: 1.25 }}>
          Status
        </Typography>
        <Typography sx={{ ...LABEL_SX, textAlign: 'right', pb: 1.25 }}>
          Balance
        </Typography>
        <Typography sx={{ ...LABEL_SX, ...WIDE_ONLY, pb: 1.25 }}>
          Last delivered
        </Typography>
        <span />
        {sources.map((source) => (
          <Box key={source.name} sx={{ display: 'contents' }}>
            <SourceHeading>{source.name}</SourceHeading>
            {source.rows.map((row) => (
              <LedgerRow key={`${source.name}-${row.name}`} {...row} />
            ))}
          </Box>
        ))}
      </Box>

      {/* The agent's one phone number: agents/{email} plus every live
          transfer pool they're in, written together server-side. */}
      <Box
        sx={{
          mt: 1.5,
          pt: 2,
          borderTop: '1px solid',
          borderColor: 'text.primary',
        }}
      >
        {editingPhone ? (
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems={{ sm: 'flex-start' }}
          >
            <TextField
              id='agent-phone'
              label='Phone'
              size='small'
              type='tel'
              autoFocus
              value={phoneDraft}
              onChange={(event) => setPhoneDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && phoneDraft.trim()) {
                  savePhone({ data: { email, phone: phoneDraft.trim() } });
                }
                if (event.key === 'Escape') setEditingPhone(false);
              }}
              helperText='Updates GSQ and Keyley live transfers and your new-lead texts.'
              slotProps={{
                htmlInput: { style: { fontFamily: MONO } },
                formHelperText: { sx: { mx: 0, fontFamily: SANS } },
              }}
              sx={{ flex: 1 }}
            />
            <Stack direction='row' spacing={1} sx={{ pt: { sm: 0.5 } }}>
              <ActionButton
                disabled={isPhonePending}
                onClick={() => setEditingPhone(false)}
              >
                Cancel
              </ActionButton>
              <ActionButton
                primary
                disabled={isPhonePending || !phoneDraft.trim()}
                onClick={() =>
                  savePhone({ data: { email, phone: phoneDraft.trim() } })
                }
              >
                {isPhonePending ? 'Saving…' : 'Save'}
              </ActionButton>
            </Stack>
          </Stack>
        ) : (
          <Stack direction='row' spacing={2} alignItems='center'>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ ...LABEL_SX, mb: 0.5 }}>Phone</Typography>
              <Typography sx={{ fontFamily: SANS, fontSize: 14 }}>
                {phone ? (
                  <Num sx={{ fontWeight: 600 }}>{formatPhone(phone)}</Num>
                ) : (
                  <Box component='span' sx={{ color: 'text.secondary' }}>
                    No number on file
                  </Box>
                )}
              </Typography>
              <Typography
                sx={{
                  fontFamily: SANS,
                  fontSize: 12,
                  color: 'text.secondary',
                  mt: 0.25,
                }}
              >
                Live transfers ring this number. New-lead texts go here too.
              </Typography>
            </Box>
            <TextAction onClick={startPhoneEdit}>
              {phone ? 'Edit' : 'Add'}
            </TextAction>
          </Stack>
        )}
      </Box>
    </Box>
  );
};

export default LeadsLedger;
