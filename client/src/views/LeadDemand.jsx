import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { CheckCircle, XCircle } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';

import { getLeadDemand } from '../utils/query';
import {
  LEAD_DEMAND_KEY,
  PAGE_REFRESH_MS,
  actionFor,
  adsLabel,
  checkLabel,
  isStale,
} from '../utils/leadDemand';
import PageContainer from '../components/PageContainer';
import PageLoader from '../components/PageLoader';

const MONO = '"JetBrains Mono", monospace';
const HEAD_CELL_SX = {
  fontWeight: 600,
  color: 'text.secondary',
  fontSize: '.75rem',
  letterSpacing: 1,
  px: 0,
};
const CELL_SX = { px: 0 };
const NUMBER_SX = { fontFamily: MONO, fontVariantNumeric: 'tabular-nums' };
const SHOWN = 6;

const SectionTitle = ({ children }) => (
  <Typography variant='body2' fontWeight={600} sx={{ mb: 0.5 }}>
    {children}
  </Typography>
);

const More = ({ total }) =>
  total > SHOWN ? (
    <Typography variant='caption' color='text.secondary'>
      and {total - SHOWN} more
    </Typography>
  ) : null;

const Check = ({ check, demand }) => {
  const Icon = check.pass ? CheckCircle : XCircle;
  return (
    <Stack
      direction='row'
      alignItems='center'
      spacing={1}
      sx={{ py: 1, borderBottom: '1px solid', borderColor: 'divider' }}
    >
      <Box sx={{ width: 18, display: 'flex', flexShrink: 0 }}>
        {check.pass !== null && (
          <Box
            component={Icon}
            size={18}
            weight='fill'
            aria-label={check.pass ? 'Passes' : 'Falls short'}
            sx={{ color: check.pass ? 'success.main' : 'error.main' }}
          />
        )}
      </Box>
      <Typography variant='body2' sx={{ flexGrow: 1 }}>
        {checkLabel(check, demand)}
      </Typography>
      {check.needs !== null && (
        <Typography variant='caption' color='text.secondary'>
          needs {check.needs}%
        </Typography>
      )}
      <Typography
        variant='body2'
        fontWeight={600}
        sx={{ ...NUMBER_SX, minWidth: 44, textAlign: 'right' }}
      >
        {check.value}%
      </Typography>
    </Stack>
  );
};

const AgentTable = ({ agents, showStates }) => (
  <>
    <Table size='small'>
      <TableHead>
        <TableRow>
          <TableCell sx={HEAD_CELL_SX}>AGENT</TableCell>
          {showStates && (
            <TableCell sx={HEAD_CELL_SX} align='right'>
              STATES
            </TableCell>
          )}
          <TableCell sx={HEAD_CELL_SX} align='right'>
            OWED
          </TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {agents.slice(0, SHOWN).map((agent) => (
          <TableRow key={agent.id}>
            <TableCell sx={CELL_SX}>{agent.name}</TableCell>
            {showStates && (
              <TableCell sx={{ ...CELL_SX, ...NUMBER_SX }} align='right'>
                {agent.states ?? 'All'}
              </TableCell>
            )}
            <TableCell sx={{ ...CELL_SX, ...NUMBER_SX }} align='right'>
              {agent.owed}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
    <More total={agents.length} />
  </>
);

const DemandCard = ({ demand, stale }) => {
  if (demand.error) {
    return (
      <Paper variant='outlined' sx={{ p: 3 }}>
        <Typography variant='h6'>{demand.label}</Typography>
        <Alert severity='error' sx={{ mt: 2 }}>
          Couldn&apos;t check {demand.label} demand. Trying again shortly.
        </Alert>
      </Paper>
    );
  }

  const yes = demand.answer === 'yes';
  const tone = demand.thin ? 'warning' : yes ? 'success' : 'error';
  const owedOff = demand.switchedOff.reduce((sum, a) => sum + a.owed, 0);

  return (
    <Paper variant='outlined' sx={{ overflow: 'hidden' }}>
      <Box
        role='status'
        sx={{ p: 3, bgcolor: stale ? 'background.muted' : `${tone}.light` }}
      >
        <Stack
          direction='row'
          justifyContent='space-between'
          alignItems='baseline'
          spacing={2}
        >
          <Typography variant='body2' fontWeight={600}>
            Run {demand.label} ads?
          </Typography>
          <Typography variant='caption' color='text.secondary'>
            {adsLabel(demand.ads)}
          </Typography>
        </Stack>
        <Typography
          variant='h2'
          component='p'
          sx={{
            mt: 1,
            lineHeight: 1.15,
            color: stale ? 'text.disabled' : `${tone}.dark`,
          }}
        >
          {stale ? '–' : yes ? 'Yes' : 'No'}
        </Typography>
        <Typography variant='body1' sx={{ mt: 0.5 }}>
          {stale ? 'Waiting for a fresh check.' : actionFor(demand)}
        </Typography>
      </Box>

      <Stack spacing={3} sx={{ p: 3 }}>
        <Box>
          <SectionTitle>Leads that would have a buyer</SectionTitle>
          {demand.checks.map((check) => (
            <Check key={check.key} check={check} demand={demand} />
          ))}
          <Typography
            variant='caption'
            color='text.secondary'
            component='p'
            sx={{ mt: 1 }}
          >
            At about {demand.leadsPerHour} leads an hour
            {demand.ads.on === false ? ' once ads are on' : ''}, weighted by
            where recent leads came from.
          </Typography>
        </Box>

        <Box>
          <SectionTitle>
            Buying now: {demand.owed.toLocaleString()} leads owed
          </SectionTitle>
          {demand.buyers.length > 0 ? (
            <AgentTable agents={demand.buyers} showStates />
          ) : (
            <Typography variant='body2' color='text.secondary'>
              No one can take a lead right now.
            </Typography>
          )}
        </Box>

        <Box>
          <SectionTitle>States with no buyer</SectionTitle>
          {demand.uncoveredStates.length > 0 ? (
            <Stack
              direction='row'
              flexWrap='wrap'
              alignItems='baseline'
              columnGap={2}
              rowGap={0.5}
            >
              {demand.uncoveredStates.slice(0, SHOWN).map((s) => (
                <Typography key={s.state} variant='body2' sx={NUMBER_SX}>
                  {s.state}{' '}
                  <Box component='span' sx={{ color: 'text.secondary' }}>
                    {s.share}%
                  </Box>
                </Typography>
              ))}
              <More total={demand.uncoveredStates.length} />
            </Stack>
          ) : (
            <Typography variant='body2' color='text.secondary'>
              Every recent state has a buyer.
            </Typography>
          )}
        </Box>

        {demand.switchedOff.length > 0 && (
          <Box>
            <SectionTitle>
              Switched off: {owedOff.toLocaleString()} leads owed
            </SectionTitle>
            <AgentTable agents={demand.switchedOff} />
          </Box>
        )}
      </Stack>
    </Paper>
  );
};

// Should ads be running right now? One yes or no per product, and why.
const LeadDemand = () => {
  const { data, isLoading, isError } = useQuery({
    queryKey: LEAD_DEMAND_KEY,
    queryFn: getLeadDemand,
    refetchInterval: PAGE_REFRESH_MS,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
  // Ages the answer even when no new one arrives.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10 * 1000);
    return () => clearInterval(timer);
  }, []);

  if (isLoading) return <PageLoader />;

  const stale = isStale(data, now);

  return (
    <PageContainer>
      <Stack
        direction='row'
        justifyContent='space-between'
        alignItems='baseline'
        mb={3}
      >
        <Typography variant='h4'>Lead Demand</Typography>
        {data && (
          <Typography variant='caption' color='text.secondary'>
            {stale ? 'Last checked' : 'Live, checked'}{' '}
            {dayjs(data.checkedAt).format('h:mm:ss A')}
          </Typography>
        )}
      </Stack>

      {isError && (
        <Alert severity='error' sx={{ mb: 2 }}>
          Couldn&apos;t refresh lead demand. Trying again every 30 seconds.
        </Alert>
      )}

      {data && (
        <Box
          sx={{
            display: 'grid',
            gap: 3,
            alignItems: 'start',
            gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          }}
        >
          {Object.entries(data.segments).map(([key, demand]) => (
            <DemandCard key={key} demand={demand} stale={stale} />
          ))}
        </Box>
      )}
    </PageContainer>
  );
};

export default LeadDemand;
