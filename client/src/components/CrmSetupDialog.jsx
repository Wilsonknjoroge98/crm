import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';

// Opened by a Leads row's Set up when states are selected and only a CRM is
// missing. Every lead lands in FEX Digital anyway, so the agent can either
// connect a CRM or start receiving leads in FEX Digital only
// (agents/{email}.fexDigitalOnly, which lifts the CRM requirement in gsq).
// Same layout as UpdateStatesDialog.
//
//   connectProps: props for the Connect a CRM button, e.g. an onClick that
//                 opens Integrations, or an href to a setup guide.
const CrmSetupDialog = ({
  open,
  onClose,
  onUseFexDigitalOnly,
  isPending,
  connectProps,
}) => (
  <Dialog open={open} onClose={onClose} maxWidth='sm' fullWidth>
    <DialogTitle>Set Up Lead Delivery</DialogTitle>

    <DialogContent>
      <Typography variant='body2' color='text.secondary'>
        New leads always arrive in FEX Digital. Connect a CRM to also send them
        there, or start receiving leads in FEX Digital only.
      </Typography>
    </DialogContent>

    <DialogActions>
      <Button onClick={onClose}>Cancel</Button>
      <Button disabled={isPending} onClick={onUseFexDigitalOnly}>
        {isPending ? 'Saving…' : 'Use FEX Digital Only'}
      </Button>
      <Button variant='contained' color='action' {...connectProps}>
        Connect a CRM
      </Button>
    </DialogActions>
  </Dialog>
);

export default CrmSetupDialog;
