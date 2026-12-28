import {
  Stack,
  Box,
  Button,
  Chip,
  Typography,
  Switch,
  Tooltip,
  IconButton,
  Tab,
  Tabs,
  Link,
  Card,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { patchAccount } from '../utils/query';
import { CRM_INTEGRATIONS } from '../utils/crmIntegrations';
import { toStateCodes } from '../utils/stateCodes';

import { useAgent } from '../hooks/useAgent';
import { enqueueSnackbar } from 'notistack';
import {
  SNACKBAR_SUCCESS_OPTIONS,
  SNACKBAR_ERROR_OPTIONS,
} from '../utils/constants';
import UpdateStatesDialog from './UpdateStatesDialog';
import {
  GlobeHemisphereWest,
  Key,
  PencilSimple,
  PhoneCall,
  Question,
  ShareNetwork,
} from '@phosphor-icons/react';
import AgentCardSettings from './AgentCardSettings';
import SendblueKeysDialog from './SendblueKeysDialog';
import LeadUrlDialog from './LeadUrlDialog';
import LeadsLedger from './LeadsLedger';
import { BORDER, INK, MONO, SANS, labelSx } from '../views/marketplace/ui';

const STATUS_PILL_BASE = {
  height: 20,
  borderRadius: 10,
  fontFamily: SANS,
  fontSize: '0.65rem',
  fontWeight: 700,
  letterSpacing: '0.04em',
  textTransform: 'uppercase',
  px: 0.5,
  '& .MuiChip-label': {
    px: 0.75,
  },
};

// One state in a States tab card.
const STATE_CHIP_SX = {
  height: 24,
  borderRadius: 1,
  fontFamily: MONO,
  fontWeight: 700,
  fontSize: '0.75rem',
  bgcolor: '#FFFFFF',
  color: 'text.primary',
  border: `1px solid ${BORDER}`,
  boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
};

const STATES_BOX_SX = {
  p: 2,
  borderRadius: 2,
  bgcolor: '#FBFBFA',
  border: `1px solid ${BORDER}`,
  minHeight: 80,
  display: 'flex',
  flexWrap: 'wrap',
  gap: 1,
  alignItems: 'center',
};

const STATES_BUTTON_SX = {
  borderRadius: 1.5,
  py: 0.5,
  px: 1.75,
  color: 'text.primary',
  borderColor: BORDER,
  textTransform: 'none',
  fontWeight: 600,
  fontSize: '0.8125rem',
  whiteSpace: 'nowrap',
  '&:hover': { borderColor: '#051118', bgcolor: '#F9FAFB' },
};

const AccountDetails = ({ data, defaultTab }) => {
  const [openStatesDlg, setOpenStatesDlg] = useState(false);
  const [openLiveTransfersStatesDlg, setOpenLiveTransfersStatesDlg] =
    useState(false);
  const [openSendblueKeys, setOpenSendblueKeys] = useState(false);
  // CRM_INTEGRATIONS key whose lead URL dialog is open
  const [leadUrlCrm, setLeadUrlCrm] = useState(null);
  const [activeTab, setActiveTab] = useState(defaultTab ?? 0);

  const agent = useAgent();
  const queryClient = useQueryClient();

  const [deliver, setDeliver] = useState(data?.deliver);
  const states = data?.states || [];
  const [crmOverrides, setCrmOverrides] = useState({});

  useEffect(() => {
    setDeliver(data?.deliver);
  }, [data?.deliver]);

  const { mutate, isPending } = useMutation({
    mutationFn: patchAccount,
    onSuccess: () => {
      enqueueSnackbar('Account updated!', SNACKBAR_SUCCESS_OPTIONS);
      if (openStatesDlg) setOpenStatesDlg(false);
      queryClient.invalidateQueries({ queryKey: ['account'] });
    },
    onError: (error) => {
      const message =
        error?.response?.data?.message || 'Failed to update account.';
      enqueueSnackbar(message, SNACKBAR_ERROR_OPTIONS);
      setDeliver(false);
    },
  });

  // agents/{email}.liveTransfersStates: the states GSQ and Keyley live
  // transfers ring for. null (the default) follows licensed states.
  const liveTransfersStates = Array.isArray(data?.liveTransfersStates)
    ? data.liveTransfersStates
    : null;
  const {
    mutate: saveLiveTransfersStates,
    isPending: isLiveTransfersStatesPending,
  } = useMutation({
    mutationFn: patchAccount,
    onSuccess: () => {
      enqueueSnackbar('Account updated!', SNACKBAR_SUCCESS_OPTIONS);
      setOpenLiveTransfersStatesDlg(false);
      queryClient.invalidateQueries({ queryKey: ['account'] });
    },
    onError: (error) => {
      const message =
        error?.response?.data?.message || 'Failed to update account.';
      enqueueSnackbar(message, SNACKBAR_ERROR_OPTIONS);
    },
  });

  const { mutate: updateCrm, isPending: isCrmPending } = useMutation({
    mutationFn: patchAccount,
    onSuccess: (_, variables) => {
      enqueueSnackbar('Account updated!', SNACKBAR_SUCCESS_OPTIONS);
      queryClient.setQueriesData({ queryKey: ['account'] }, (account) => {
        if (!account) return account;
        return { ...account, [variables.field]: variables.value };
      });
      setCrmOverrides((current) => {
        const next = { ...current };
        delete next[variables.crmKey];
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ['account'] });
    },
    onError: (error, variables) => {
      const crm = error?.response?.data?.crm;
      const integration = CRM_INTEGRATIONS.find(({ field }) => field === crm);
      const message =
        crm === 'sendBlueEnabled' ? (
          'Your Sendblue line is still being provisioned.'
        ) : integration?.hasLeadUrl ? (
          `Add your ${integration.label} lead URL to connect.`
        ) : integration?.setupUrl ? (
          <>
            <Link
              href={integration.setupUrl}
              target='_blank'
              rel='noopener noreferrer'
              sx={{ mr: 0.5 }}
            >
              Set up {integration.label}
            </Link>
            before enabling.
          </>
        ) : (
          error?.response?.data?.message || 'Failed to update account.'
        );
      enqueueSnackbar(message, SNACKBAR_ERROR_OPTIONS);
      // Nothing saved to turn on yet: take the agent straight to the URL field.
      if (integration?.hasLeadUrl) setLeadUrlCrm(integration.key);
      setCrmOverrides((current) => {
        const next = { ...current };
        delete next[variables.crmKey];
        return next;
      });
    },
  });

  if (!data) {
    return (
      <Card
        variant='outlined'
        sx={{
          maxWidth: 600,
          p: 3.5,
          mt: 3,
          borderRadius: 3,
          bgcolor: '#FFFFFF',
          borderColor: BORDER,
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        }}
      >
        <Typography variant='h6' sx={{ fontWeight: 700, mb: 1 }}>
          No Account Found
        </Typography>
        <Typography
          variant='body2'
          color='text.secondary'
          sx={{ mb: 2.5, lineHeight: 1.6 }}
        >
          It looks like you haven&apos;t purchased leads yet. Once you complete
          your purchase, your account will be initialized and you can select
          licensed states, connect your CRM, and control your lead flow.
        </Typography>
        <Button
          variant='contained'
          onClick={() =>
            // Lock checkout to the CRM email so the purchase lands on
            // this agent's account.
            window.open(
              `https://buy.stripe.com/8x24gz9KsgUD9gKeKN6Ri0p${
                agent?.email
                  ? `?locked_prefilled_email=${encodeURIComponent(agent.email)}`
                  : ''
              }`,
              '_blank',
            )
          }
          sx={{
            bgcolor: 'action.main',
            color: 'action.contrastText',
            fontWeight: 600,
            '&:hover': { bgcolor: '#C49F2B' },
          }}
        >
          Purchase Leads
        </Button>
      </Card>
    );
  }

  return (
    <>
      <UpdateStatesDialog
        open={openStatesDlg}
        onClose={() => setOpenStatesDlg(false)}
        states={states}
        mutate={mutate}
      />

      <UpdateStatesDialog
        open={openLiveTransfersStatesDlg}
        onClose={() => setOpenLiveTransfersStatesDlg(false)}
        // Codes only: an old NY or full-name entry would block the save.
        states={toStateCodes(liveTransfersStates ?? states)}
        mutate={saveLiveTransfersStates}
        field='liveTransfersStates'
        title='Live Transfer States'
        description='GSQ and Keyley live transfers ring you for callers in these states. Website and Instant Form leads still follow your licensed states.'
        allowEmpty={false}
      />

      <SendblueKeysDialog
        open={openSendblueKeys}
        onClose={() => setOpenSendblueKeys(false)}
        email={agent?.email}
      />

      {CRM_INTEGRATIONS.filter(({ hasLeadUrl }) => hasLeadUrl).map(
        ({ key }) => (
          <LeadUrlDialog
            key={key}
            crmKey={key}
            open={leadUrlCrm === key}
            onClose={() => setLeadUrlCrm(null)}
            email={agent?.email}
          />
        ),
      )}

      {/* Profile Section Navigation */}
      <Box sx={{ borderBottom: `1px solid ${BORDER}`, mb: 3 }}>
        <Tabs
          value={activeTab}
          onChange={(_, value) => setActiveTab(value)}
          sx={{
            '& .MuiTab-root': {
              textTransform: 'none',
              fontFamily: SANS,
              fontSize: '0.9rem',
              fontWeight: 600,
              minWidth: 100,
              color: 'text.secondary',
              '&.Mui-selected': { color: 'text.primary' },
            },
            '& .MuiTabs-indicator': {
              backgroundColor: 'text.primary',
              height: 2.5,
              borderRadius: '2px 2px 0 0',
            },
          }}
        >
          <Tab label='Leads' />
          <Tab label='CRMs' />
          <Tab label='States' />
          <Tab label='Producer Page' />
        </Tabs>
      </Box>

      {/* TAB 0: LEADS */}
      {activeTab === 0 && (
        <LeadsLedger
          data={data}
          email={agent?.email}
          crmOverrides={crmOverrides}
          deliver={Boolean(deliver)}
          isDeliverPending={isPending}
          onToggleDeliver={(newValue) => {
            setDeliver(newValue);
            mutate({ data: { deliver: newValue, email: agent?.email } });
          }}
          onEditStates={() => setOpenStatesDlg(true)}
          onManageCrms={() => setActiveTab(1)}
        />
      )}

      {/* TAB 1: CRMS (Integration Cards Grid) */}
      {activeTab === 1 && (
        <Box sx={{ maxWidth: 860 }}>
          <Stack spacing={2}>
            {CRM_INTEGRATIONS.map(
              ({
                key,
                label,
                field,
                description,
                informational,
                setupUrl,
                hasLeadUrl,
              }) => {
                const connected = (crmOverrides[key] ?? data?.[field]) === true;
                const updatePending = isCrmPending;
                // Sendblue is provisioned by us, not self-serve: agents with a
                // line get a dispatch toggle, everyone else the contact tooltip
                const showHelp =
                  informational &&
                  !(key === 'sendblue' && agent?.sendblue_number);

                return (
                  <Card
                    key={key}
                    variant='outlined'
                    sx={{
                      p: 2.5,
                      borderRadius: 2.5,
                      bgcolor: '#FFFFFF',
                      borderColor: BORDER,
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 2,
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.02)',
                    }}
                  >
                    <Stack direction='row' spacing={2} alignItems='center'>
                      <Box
                        sx={{
                          width: 44,
                          height: 44,
                          borderRadius: 2,
                          bgcolor: '#F8F9FA',
                          border: `1px solid ${BORDER}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: connected ? 'success.main' : 'text.secondary',
                        }}
                      >
                        <ShareNetwork size={22} weight='thin' />
                      </Box>
                      <Box>
                        <Stack
                          direction='row'
                          spacing={1}
                          alignItems='center'
                          useFlexGap
                          sx={{ flexWrap: 'wrap' }}
                        >
                          <Typography
                            variant='subtitle1'
                            sx={{ fontWeight: 600, color: 'text.primary' }}
                          >
                            {label}
                          </Typography>
                          <Chip
                            label={connected ? 'Connected' : 'Not Connected'}
                            size='small'
                            sx={{
                              ...STATUS_PILL_BASE,
                              bgcolor: connected ? 'success.light' : '#F3F4F6',
                              color: connected
                                ? 'success.main'
                                : 'text.secondary',
                              border: `1px solid ${connected ? 'rgba(63, 111, 91, 0.2)' : BORDER}`,
                            }}
                          />
                        </Stack>
                        <Typography
                          variant='caption'
                          sx={{
                            color: 'text.secondary',
                            display: 'block',
                            mt: 0.25,
                          }}
                        >
                          {description}
                        </Typography>
                      </Box>
                    </Stack>

                    <Stack direction='row' spacing={1.5} alignItems='center'>
                      {key === 'sendblue' && agent?.sendblue_number && (
                        <Button
                          size='small'
                          variant='outlined'
                          startIcon={<Key size={14} weight='light' />}
                          onClick={() => setOpenSendblueKeys(true)}
                          sx={{
                            py: 0.4,
                            px: 1.25,
                            fontSize: '0.75rem',
                            borderRadius: 1.5,
                            color: 'text.primary',
                            borderColor: BORDER,
                          }}
                        >
                          API Key
                        </Button>
                      )}

                      {hasLeadUrl && (
                        <Button
                          size='small'
                          variant='outlined'
                          startIcon={<Key size={14} weight='light' />}
                          onClick={() => setLeadUrlCrm(key)}
                          sx={{
                            py: 0.4,
                            px: 1.25,
                            fontSize: '0.75rem',
                            borderRadius: 1.5,
                            color: 'text.primary',
                            borderColor: BORDER,
                          }}
                        >
                          Lead URL
                        </Button>
                      )}

                      {setupUrl && !connected && (
                        <Button
                          size='small'
                          variant='text'
                          href={setupUrl}
                          target='_blank'
                          rel='noopener noreferrer'
                          sx={{ fontSize: '0.75rem', color: 'text.secondary' }}
                        >
                          Docs ↗
                        </Button>
                      )}

                      {showHelp ? (
                        <Tooltip
                          title='Contact info@fexdigital.com for additional information and onboarding instructions.'
                          arrow
                        >
                          <IconButton
                            size='small'
                            sx={{ color: 'text.secondary' }}
                          >
                            <Question size={20} weight='thin' />
                          </IconButton>
                        </Tooltip>
                      ) : (
                        <Switch
                          size='small'
                          slotProps={{
                            input: { 'aria-label': `${label} delivery` },
                          }}
                          checked={connected}
                          disabled={updatePending}
                          onChange={(event) => {
                            if (updatePending) return;
                            const nextConnected = event.target.checked;
                            setCrmOverrides((current) => ({
                              ...current,
                              [key]: nextConnected,
                            }));
                            updateCrm({
                              data: {
                                email: agent?.email,
                                [field]: nextConnected,
                              },
                              crmKey: key,
                              field,
                              value: nextConnected,
                            });
                          }}
                          sx={{
                            '& .MuiSwitch-switchBase.Mui-checked': {
                              color: 'success.main',
                              '& + .MuiSwitch-track': {
                                bgcolor: 'success.main',
                              },
                            },
                          }}
                        />
                      )}
                    </Stack>
                  </Card>
                );
              },
            )}
          </Stack>
        </Box>
      )}

      {/* TAB 2: STATES (Licensed States Card) */}
      {activeTab === 2 && (
        <Box sx={{ maxWidth: 720 }}>
          <Card
            variant='outlined'
            sx={{
              p: 3,
              borderRadius: 3,
              bgcolor: '#FFFFFF',
              borderColor: BORDER,
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.03)',
            }}
          >
            <Stack
              direction='row'
              justifyContent='space-between'
              alignItems='center'
              mb={2.5}
            >
              <Stack direction='row' spacing={1.25} alignItems='center'>
                <Box
                  component={GlobeHemisphereWest}
                  size={20}
                  weight='thin'
                  sx={{ color: 'text.secondary', flexShrink: 0 }}
                />
                <Box>
                  {/* Card titles inside a tab: the CRM's small label, as on the
                      Leads tab; serif is for page and dialog headings. */}
                  <Typography
                    component='h3'
                    sx={{ ...labelSx, fontSize: '0.8rem', color: INK }}
                  >
                    Licensed States
                  </Typography>
                  <Typography
                    variant='caption'
                    sx={{ color: 'text.secondary', display: 'block' }}
                  >
                    For Website and Instant Form leads.
                  </Typography>
                </Box>
              </Stack>
              <Chip
                label={`${states.length} Active`}
                size='small'
                sx={{
                  ...STATUS_PILL_BASE,
                  bgcolor: 'success.light',
                  color: 'success.main',
                  border: '1px solid rgba(63, 111, 91, 0.2)',
                }}
              />
            </Stack>

            <Box sx={STATES_BOX_SX}>
              {states.length > 0 ? (
                states.map((state) => (
                  <Chip
                    key={state}
                    label={state}
                    size='small'
                    sx={STATE_CHIP_SX}
                  />
                ))
              ) : (
                <Typography
                  variant='body2'
                  sx={{ color: 'text.disabled', fontStyle: 'italic' }}
                >
                  No licensed states selected. Add states to enable routing.
                </Typography>
              )}
            </Box>

            <Box sx={{ mt: 2.5, display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                variant='outlined'
                size='small'
                startIcon={<PencilSimple size={14} weight='light' />}
                onClick={() => setOpenStatesDlg(true)}
                sx={{
                  borderRadius: 1.5,
                  py: 0.5,
                  px: 1.75,
                  color: 'text.primary',
                  borderColor: BORDER,
                  textTransform: 'none',
                  fontWeight: 600,
                  fontSize: '0.8125rem',
                  '&:hover': { borderColor: '#051118', bgcolor: '#F9FAFB' },
                }}
              >
                Edit States
              </Button>
            </Box>
          </Card>

          {/* Built like Licensed States. Live transfers only: Website and
              Instant Form leads always follow the licensed states above. */}
          <Card
            variant='outlined'
            sx={{
              mt: 2,
              p: 3,
              borderRadius: 3,
              bgcolor: '#FFFFFF',
              borderColor: BORDER,
              boxShadow: '0 1px 3px rgba(0, 0, 0, 0.03)',
            }}
          >
            <Stack
              direction='row'
              justifyContent='space-between'
              alignItems='center'
              mb={2.5}
            >
              <Stack direction='row' spacing={1.25} alignItems='center'>
                <Box
                  component={PhoneCall}
                  size={20}
                  weight='thin'
                  sx={{ color: 'text.secondary', flexShrink: 0 }}
                />
                <Box>
                  <Typography
                    component='h3'
                    sx={{ ...labelSx, fontSize: '0.8rem', color: INK }}
                  >
                    Live Transfer States
                  </Typography>
                  <Typography
                    variant='caption'
                    sx={{ color: 'text.secondary', display: 'block' }}
                  >
                    For GSQ and Keyley live transfers.
                  </Typography>
                </Box>
              </Stack>
              {liveTransfersStates ? (
                <Chip
                  label={`${liveTransfersStates.length} Active`}
                  size='small'
                  sx={{
                    ...STATUS_PILL_BASE,
                    bgcolor: 'success.light',
                    color: 'success.main',
                    border: '1px solid rgba(63, 111, 91, 0.2)',
                  }}
                />
              ) : (
                <Chip
                  label='Same as licensed'
                  size='small'
                  sx={{
                    ...STATUS_PILL_BASE,
                    bgcolor: '#F3F4F6',
                    color: 'text.secondary',
                    border: `1px solid ${BORDER}`,
                  }}
                />
              )}
            </Stack>

            <Box sx={STATES_BOX_SX}>
              {liveTransfersStates ? (
                liveTransfersStates.map((state) => (
                  <Chip
                    key={state}
                    label={state}
                    size='small'
                    sx={STATE_CHIP_SX}
                  />
                ))
              ) : (
                <Typography variant='body2' sx={{ color: 'text.secondary' }}>
                  Calls come from your licensed states.
                </Typography>
              )}
            </Box>

            <Stack
              direction='row'
              spacing={1}
              justifyContent='flex-end'
              sx={{ mt: 2.5 }}
            >
              {liveTransfersStates && (
                <Button
                  size='small'
                  variant='text'
                  disabled={isLiveTransfersStatesPending}
                  onClick={() =>
                    saveLiveTransfersStates({
                      data: { email: agent?.email, liveTransfersStates: null },
                    })
                  }
                  sx={{ ...STATES_BUTTON_SX, color: 'text.secondary' }}
                >
                  Use licensed states
                </Button>
              )}
              <Button
                variant='outlined'
                size='small'
                startIcon={<PencilSimple size={14} weight='light' />}
                onClick={() => setOpenLiveTransfersStatesDlg(true)}
                sx={STATES_BUTTON_SX}
              >
                {liveTransfersStates ? 'Edit States' : 'Customize'}
              </Button>
            </Stack>
          </Card>
        </Box>
      )}

      {/* TAB 3: PRODUCER PAGE */}
      {activeTab === 3 && (
        <AgentCardSettings accountData={data} agentData={agent} />
      )}
    </>
  );
};

export default AccountDetails;
