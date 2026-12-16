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
import { getAgentOSConfig, patchAgentOSConfig } from '../utils/query';
import { isAgentOSUrl, AGENTOS_URL_PREFIX } from '../utils/crmIntegrations';
import {
  SNACKBAR_SUCCESS_OPTIONS,
  SNACKBAR_ERROR_OPTIONS,
} from '../utils/constants';
import { MONO, SANS } from '../views/marketplace/ui';

// Dialog headings, as in SendblueKeysDialog
const SERIF = '"Libre Baskerville", serif';

// The agent's AgentOS (American First Agency) lead URL. It is a credential:
// the server never sends it back, only the last four characters of its key,
// so this dialog can replace the saved URL but not show it.
const AgentOSDialog = ({ open, onClose, email }) => {
  const [url, setUrl] = useState('');
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!open) setUrl('');
  }, [open]);

  const { data, isLoading } = useQuery({
    queryKey: ['agentOSConfig', email],
    queryFn: getAgentOSConfig,
    enabled: open && !!email,
    staleTime: 0,
    retry: false,
  });

  const { mutate, isPending } = useMutation({
    mutationFn: patchAgentOSConfig,
    onSuccess: () => {
      enqueueSnackbar('AgentOS connected!', SNACKBAR_SUCCESS_OPTIONS);
      queryClient.invalidateQueries({ queryKey: ['agentOSConfig'] });
      queryClient.invalidateQueries({ queryKey: ['account'] });
      onClose();
    },
    onError: (error) => {
      enqueueSnackbar(
        error?.response?.data?.message || 'Could not save your AgentOS URL.',
        SNACKBAR_ERROR_OPTIONS,
      );
    },
  });

  const trimmed = url.trim();
  const valid = isAgentOSUrl(trimmed);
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
        AgentOS Lead URL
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
                'In AgentOS, create a lead source for FEX Digital and paste its lead URL here.'
              )}
            </Typography>
            <TextField
              autoFocus
              fullWidth
              size='small'
              type='password'
              label='Lead URL'
              placeholder={`${AGENTOS_URL_PREFIX}…`}
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              error={showError}
              helperText={
                showError
                  ? `Paste the full URL. It starts with ${AGENTOS_URL_PREFIX}`
                  : ' '
              }
              slotProps={{
                htmlInput: {
                  autoComplete: 'off',
                  spellCheck: false,
                  'aria-label': 'AgentOS lead URL',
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

export default AgentOSDialog;
