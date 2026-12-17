import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { enqueueSnackbar } from 'notistack';

import { getAgents, getFreeLeads, giveFreeLeads } from '../utils/query';
import {
  DEFAULT_REASON,
  OTHER,
  REASONS,
  REVIEWS,
  REVIEW_QUANTITY,
  gaveReviewLeads,
  reasonText,
} from '../utils/freeLeads';
import {
  SNACKBAR_ERROR_OPTIONS,
  SNACKBAR_SUCCESS_OPTIONS,
} from '../utils/constants';

// Free leads an admin gives an agent. The server adds them to the agent's
// GSQ balance and keeps a record (endpoints/free_leads.js).

// Keep the keys in step with LEAD_TYPES in server/functions/endpoints/free_leads.js
// and the lead_type check in server/sql/add_free_leads.sql.
const LEAD_TYPES = {
  gsq_verified: 'GSQ Website - verified',
  gsq_unverified: 'GSQ Website - unverified',
  keyley_verified: 'Keyley Website - verified',
  gsq_instant_form: 'GSQ Instant Form',
  gsq_live_transfer: 'GSQ Live Transfer',
};

// Pick one, like the Producer Page bio presets; Other takes typed text.
// The codes and labels live in utils/freeLeads.js.

const EMPTY_FORM = {
  agent: null,
  leadType: 'gsq_verified',
  quantity: '',
  reasonChoice: DEFAULT_REASON,
  otherReason: '',
};

// the app's admin table look, as on Refunds and Access Requests
const MONO = '"JetBrains Mono", monospace';
const HEAD_CELL_SX = {
  fontWeight: 600,
  color: 'text.secondary',
  fontSize: '.75rem',
  letterSpacing: 1,
};
const formatDate = (value) =>
  value ? dayjs(value).format('MMM D, YYYY') : '—';

const fullName = (person) =>
  [person?.first_name, person?.last_name].filter(Boolean).join(' ') ||
  person?.email ||
  '—';

// a Reviews giving is review leads, whatever lead type rode along with it
const leadTypeLabel = (leadType, reason) =>
  reason === REVIEWS ? 'Review' : LEAD_TYPES[leadType] || leadType;

const describe = ({ quantity, leadType, reason }) =>
  `${quantity} ${leadTypeLabel(leadType, reason)} lead${quantity === 1 ? '' : 's'}`;

// Free leads that were sent but got no final answer (network error, timeout, 5xx,
// tab closed). It keeps its id in localStorage, so it survives reloads and
// browser restarts on this browser, and Retry sends the same id: the server
// never adds the leads twice for one id (endpoints/free_leads.js).
const PENDING_KEY = 'freeLeads.pending';
const loadPending = () => {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY)) || null;
  } catch {
    return null;
  }
};
const savePending = (freeLeads) => {
  if (freeLeads) localStorage.setItem(PENDING_KEY, JSON.stringify(freeLeads));
  else localStorage.removeItem(PENDING_KEY);
};

const FreeLeads = () => {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(EMPTY_FORM);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPendingState] = useState(loadPending);
  const setPending = (freeLeads) => {
    savePending(freeLeads);
    setPendingState(freeLeads);
  };

  const { data: agents = [] } = useQuery({
    queryKey: ['agents'],
    queryFn: getAgents,
  });
  const { data: recentFreeLeads = [], isError: recentFailed } = useQuery({
    queryKey: ['free-leads'],
    queryFn: getFreeLeads,
  });

  const set = (field) => (value) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const isReview = form.reasonChoice === REVIEWS;
  const quantity = isReview ? REVIEW_QUANTITY : Number(form.quantity);
  const reasonNote = form.reasonChoice === OTHER ? form.otherReason.trim() : '';
  const reason = reasonText(form.reasonChoice, reasonNote);
  const isValid =
    Boolean(form.agent?.email) &&
    Number.isInteger(quantity) &&
    quantity >= 1 &&
    quantity <= 100 &&
    Boolean(REASONS[form.reasonChoice]) &&
    (form.reasonChoice !== OTHER ||
      (reasonNote.length >= 1 && reasonNote.length <= 500));
  const name = form.agent ? fullName(form.agent) : '';
  const what = describe({
    quantity,
    leadType: form.leadType,
    reason: form.reasonChoice,
  });

  // agentName rides along for the pending notice; the server ignores it
  const { mutate: send, isPending } = useMutation({
    mutationFn: ({ agentName, ...freeLeads }) => giveFreeLeads(freeLeads),
    onSuccess: (_, freeLeads) => {
      enqueueSnackbar(
        `Gave ${freeLeads.agentName} ${describe(freeLeads)}`,
        SNACKBAR_SUCCESS_OPTIONS,
      );
      setPending(null);
      setForm(EMPTY_FORM);
      queryClient.invalidateQueries({ queryKey: ['free-leads'] });
    },
    onError: (error) => {
      // a 4xx is a final answer and nothing was added, so they are
      // dropped and the form kept to fix it. No response or a 5xx is no
      // final answer: they stay pending for Retry.
      const status = error?.response?.status;
      if (status >= 400 && status < 500) setPending(null);
      enqueueSnackbar(
        error?.response?.data?.error || 'Could not reach the server',
        SNACKBAR_ERROR_OPTIONS,
      );
    },
    onSettled: () => setConfirming(false),
  });

  // the id is made once, here, and saved before the request goes out
  const give = () => {
    const freeLeads = {
      id: crypto.randomUUID(),
      agentId: form.agent.id,
      agentName: name,
      leadType: form.leadType,
      quantity,
      reason: form.reasonChoice,
      ...(form.reasonChoice === OTHER && { reasonNote }),
    };
    setPending(freeLeads);
    send(freeLeads);
  };

  return (
    <Stack spacing={3}>
      {pending && (
        <Alert
          severity='warning'
          sx={{ maxWidth: 560 }}
          action={
            <Stack direction='row' spacing={1}>
              <Button
                color='inherit'
                size='small'
                disabled={isPending}
                onClick={() => setPending(null)}
              >
                Discard
              </Button>
              <Button
                color='inherit'
                size='small'
                variant='outlined'
                disabled={isPending}
                onClick={() => send(pending)}
              >
                Retry
              </Button>
            </Stack>
          }
        >
          {isPending
            ? `Giving ${pending.agentName} ${describe(pending)}…`
            : `Giving ${pending.agentName} ${describe(pending)} did not finish. Retry is safe: it never adds the leads twice. Discard only if you are sure it is not needed.`}
        </Alert>
      )}

      {/* the settings card (AgentCardSettings), kept form-width */}
      <Paper
        variant='outlined'
        sx={{
          maxWidth: 560,
          p: { xs: 3, md: 4 },
          borderRadius: 1,
          border: 'none',
          bgcolor: 'background.paper',
        }}
      >
        <Typography variant='h6' fontWeight={600}>
          Give Free Leads
        </Typography>
        <Typography variant='body2' color='text.secondary' sx={{ mb: 3 }}>
          The leads are added to the agent&apos;s balance right away.
        </Typography>
        <Stack spacing={2}>
          <Autocomplete
            options={agents}
            value={form.agent}
            onChange={(_, value) => set('agent')(value)}
            getOptionLabel={(agent) =>
              `${fullName(agent)} (${agent.email || 'no email'})`
            }
            getOptionDisabled={(agent) => !agent.email}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label='Agent' />}
          />
          {isReview ? (
            <TextField
              disabled
              label='Lead Type'
              value='Review Leads'
              helperText='Sent from any lead no paying agent can take: GSQ Website, Instant Form or Keyley.'
            />
          ) : (
            <TextField
              select
              label='Lead Type'
              value={form.leadType}
              onChange={(e) => set('leadType')(e.target.value)}
            >
              {Object.entries(LEAD_TYPES).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
          )}
          <TextField
            label='Quantity'
            type='number'
            disabled={isReview}
            value={isReview ? REVIEW_QUANTITY : form.quantity}
            onChange={(e) => set('quantity')(e.target.value)}
            helperText={isReview ? 'A review is always 2 leads.' : undefined}
            slotProps={{ htmlInput: { min: 1, max: 100, step: 1 } }}
          />
          {/* labelled like Invite Agent's sections, radios like the bio picker */}
          <div>
            <Typography variant='subtitle2' fontWeight={600}>
              Reason
            </Typography>
            <RadioGroup
              value={form.reasonChoice}
              onChange={(e) => set('reasonChoice')(e.target.value)}
            >
              {Object.entries(REASONS).map(([code, label]) => (
                <FormControlLabel
                  key={code}
                  value={code}
                  control={<Radio size='small' />}
                  sx={{ mr: 0 }}
                  label={<Typography variant='body2'>{label}</Typography>}
                />
              ))}
            </RadioGroup>
            {form.reasonChoice === OTHER && (
              <TextField
                autoFocus
                fullWidth
                size='small'
                placeholder='e.g. 2 leads over age 85'
                value={form.otherReason}
                onChange={(e) => set('otherReason')(e.target.value)}
                slotProps={{ htmlInput: { maxLength: 500 } }}
                sx={{ mt: 0.5 }}
              />
            )}
          </div>
          <Button
            variant='contained'
            disabled={!isValid || isPending || Boolean(pending)}
            onClick={() => setConfirming(true)}
            sx={{ alignSelf: 'flex-end' }}
          >
            Give Leads
          </Button>
        </Stack>
      </Paper>

      {/* the app's confirm dialog (Invite Agent, Choose Your Bio) */}
      <Dialog
        open={confirming}
        onClose={() => !isPending && setConfirming(false)}
        fullWidth
        maxWidth='xs'
      >
        <DialogTitle>Give Free Leads</DialogTitle>
        <DialogContent>
          <Typography variant='body2'>
            Give {name} {what}?
          </Typography>
          <Typography variant='body2' color='text.secondary' sx={{ mt: 1 }}>
            Reason: {reason}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfirming(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button variant='contained' onClick={give} disabled={isPending}>
            {isPending ? 'Giving…' : 'Give Leads'}
          </Button>
        </DialogActions>
      </Dialog>

      <Typography variant='h6' fontWeight={600}>
        Recent Free Leads
      </Typography>
      {/* the admin table (Refunds, Access Requests, Agents) */}
      {recentFailed ? (
        <Alert severity='error'>
          Failed to load free leads. Please refresh or try again later.
        </Alert>
      ) : recentFreeLeads.length === 0 ? (
        <Alert severity='info'>No free leads given yet.</Alert>
      ) : (
        <TableContainer
          component={Paper}
          variant='outlined'
          sx={{ boxShadow: 0, border: 'none', backgroundColor: 'transparent' }}
        >
          <Table>
            <TableHead sx={{ bgcolor: 'grey.50' }}>
              <TableRow>
                <TableCell sx={HEAD_CELL_SX}>AGENT</TableCell>
                <TableCell sx={HEAD_CELL_SX}>LEADS</TableCell>
                <TableCell sx={HEAD_CELL_SX}>REASON</TableCell>
                <TableCell sx={HEAD_CELL_SX}>GIVEN BY</TableCell>
                <TableCell sx={HEAD_CELL_SX}>GIVEN</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {recentFreeLeads.map((row) => (
                <TableRow
                  key={row.id}
                  hover
                  sx={{ '&:last-child td': { border: 0 } }}
                >
                  <TableCell>
                    <Typography variant='subtitle2' fontWeight={600}>
                      {row.agent ? fullName(row.agent) : '—'}
                    </Typography>
                    <Typography variant='caption' sx={{ fontFamily: MONO }}>
                      {row.agent_email}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Box component='span' sx={{ fontFamily: MONO }}>
                      {row.quantity}
                    </Box>{' '}
                    {gaveReviewLeads(row)
                      ? 'Review Leads'
                      : LEAD_TYPES[row.lead_type] || row.lead_type}
                  </TableCell>
                  <TableCell sx={{ maxWidth: 260 }}>
                    {reasonText(row.reason, row.reason_note)}
                  </TableCell>
                  <TableCell>
                    {row.given_by_agent ? fullName(row.given_by_agent) : '—'}
                  </TableCell>
                  <TableCell sx={{ fontFamily: MONO, whiteSpace: 'nowrap' }}>
                    {formatDate(row.created_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Stack>
  );
};

export default FreeLeads;
