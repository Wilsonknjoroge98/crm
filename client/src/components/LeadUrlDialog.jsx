import { useEffect, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { enqueueSnackbar } from 'notistack';
import {
  getAgentOSConfig,
  getOrionAIConfig,
  patchAgentOSConfig,
  patchOrionAIConfig,
} from '../utils/query';
import {
  AGENTOS_URL_PREFIX,
  isAgentOSUrl,
  isOrionAIUrl,
  ORION_AI_URL_PREFIX,
} from '../utils/crmIntegrations';
import {
  SNACKBAR_SUCCESS_OPTIONS,
  SNACKBAR_ERROR_OPTIONS,
} from '../utils/constants';
import { MONO, SANS } from '../views/marketplace/ui';

// Dialog headings, as in SendblueKeysDialog
const SERIF = '"Libre Baskerville", serif';

// By CRM_INTEGRATIONS key: every integration with hasLeadUrl needs one.
const LEAD_URL_CRMS = {
  agentOS: {
    label: 'AgentOS',
    urlPrefix: AGENTOS_URL_PREFIX,
    isLeadUrl: isAgentOSUrl,
    getConfig: getAgentOSConfig,
    patchConfig: patchAgentOSConfig,
    instructions:
      'In AgentOS, create a lead source for FEX Digital and paste its lead URL here.',
  },
  orionAI: {
    label: 'Orion AI',
    urlPrefix: ORION_AI_URL_PREFIX,
    isLeadUrl: isOrionAIUrl,
    getConfig: getOrionAIConfig,
    patchConfig: patchOrionAIConfig,
    instructions:
      'In Orion AI, create a lead webhook for FEX Digital and paste its lead URL here.',
  },
};

// The agent's private lead URL for the CRM named by crmKey. It is a credential:
// the server never sends it back, only the last four characters of its key,
// so this dialog can replace the saved URL but not show it.
const LeadUrlDialog = ({ crmKey, open, onClose, email }) => {
  const { label, urlPrefix, isLeadUrl, getConfig, patchConfig, instructions } =
    LEAD_URL_CRMS[crmKey];
  const [url, setUrl] = useState('');
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!open) setUrl('');
  }, [open]);

  const { data, isLoading } = useQuery({
    queryKey: ['leadUrlConfig', crmKey, email],
    queryFn: getConfig,
    enabled: open && !!email,
    staleTime: 0,
    retry: false,
  });

  const { mutate, isPending } = useMutation({
    mutationFn: patchConfig,
    onSuccess: () => {
      enqueueSnackbar(`${label} connected!`, SNACKBAR_SUCCESS_OPTIONS);
      queryClient.invalidateQueries({ queryKey: ['leadUrlConfig', crmKey] });
      queryClient.invalidateQueries({ queryKey: ['account'] });
      onClose();
    },
    onError: (error) => {
      enqueueSnackbar(
        error?.response?.data?.message || `Could not save your ${label} URL.`,
        SNACKBAR_ERROR_OPTIONS,
      );
    },
  });

  const trimmed = url.trim();
  const valid = isLeadUrl(trimmed);
  const showError = trimmed.length > 0 && !valid;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth='sm'
      slotProps={{ paper: { sx: { borderRadius: 3, p: 1 } } }}
    >
      <DialogTitle sx={{ fontFamily: SERIF, fontWeight: 700 }}>
        {label} Lead URL
      </DialogTitle>
      <DialogContent>
        {isLoading ? (
          <Skeleton variant='rounded' height={96} sx={{ mt: 1 }} />
        ) : (
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Typography
              variant='body2'
              sx={{ fontFamily: SANS, color: 'text.secondary' }}
            >
              {data?.configured ? (
                <>
                  A lead URL ending in{' '}
                  <Typography
                    component='span'
                    variant='body2'
                    sx={{ fontFamily: MONO, color: 'text.primary' }}
                  >
                    {data.keyHint}
                  </Typography>{' '}
                  is saved. Paste a new one to replace it.
                </>
              ) : (
                instructions
              )}
            </Typography>
            <TextField
              autoFocus
              fullWidth
              size='small'
              type='password'
              label='Lead URL'
              placeholder={`${urlPrefix}…`}
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              error={showError}
              helperText={
                showError
                  ? `Paste the full URL. It starts with ${urlPrefix}`
                  : ' '
              }
              slotProps={{
                htmlInput: {
                  autoComplete: 'off',
                  spellCheck: false,
                  'aria-label': `${label} lead URL`,
                },
              }}
            />
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ pb: 2, px: 3 }}>
        <Button size='small' onClick={onClose} sx={{ color: 'text.secondary' }}>
          Cancel
        </Button>
        <Button
          size='small'
          variant='contained'
          color='action'
          disabled={!valid || isPending}
          onClick={() => mutate({ data: { email, url: trimmed } })}
        >
          {data?.configured ? 'Replace URL' : 'Connect'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default LeadUrlDialog;
