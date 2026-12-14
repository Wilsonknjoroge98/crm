import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Chip,
  Box,
  Stack,
  Typography,
  Select,
  MenuItem,
  InputLabel,
  FormControl,
} from '@mui/material';
import { useEffect, useState } from 'react';
import { useAgent } from '../hooks/useAgent';

export const ALL_STATES = [
  'AL',
  'AK',
  'AZ',
  'AR',
  'CA',
  'CO',
  'CT',
  'DC',
  'DE',
  'FL',
  'GA',
  'HI',
  'ID',
  'IL',
  'IN',
  'IA',
  'KS',
  'KY',
  'LA',
  'ME',
  'MD',
  'MA',
  'MI',
  'MN',
  'MS',
  'MO',
  'MT',
  'NE',
  'NV',
  'NH',
  'NJ',
  'NM',
  'NY',
  'NC',
  'ND',
  'OH',
  'OK',
  'OR',
  'PA',
  'RI',
  'SC',
  'SD',
  'TN',
  'TX',
  'UT',
  'VT',
  'VA',
  'WA',
  'WV',
  'WI',
  'WY',
];

// Edits one list of state codes on agents/{email}: states (licensed states)
// by default, or another field such as liveTransfersStates.
export default function UpdateStatesDialog({
  open,
  onClose,
  states = [],
  mutate,
  field = 'states',
  title = 'Update Licensed States',
  description,
  allowEmpty = true,
}) {
  const [currentStates, setCurrentStates] = useState(states);
  const agent = useAgent();

  // Start from the saved list each time it opens, not the first render's.
  useEffect(() => {
    if (open) setCurrentStates(states);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleAdd = (val) => {
    if (!val) return;
    if (currentStates.includes(val)) return;

    setCurrentStates((prev) => [...prev, val]);
  };

  const handleDelete = (state) => {
    setCurrentStates((prev) => prev.filter((s) => s !== state));
  };

  const handleSave = () => {
    mutate({
      data: {
        email: agent?.email,
        [field]: currentStates,
      },
    });
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth='sm' fullWidth>
      <DialogTitle>{title}</DialogTitle>

      <DialogContent>
        {/* Current States Display */}
        <Stack spacing={2} mt={1}>
          {description && (
            <Typography variant='body2' color='text.secondary'>
              {description}
            </Typography>
          )}
          <Stack direction='row' justifyContent='space-between' alignItems='center'>
            <Typography variant='body2' color='text.secondary'>
              Current States:
            </Typography>
            <Stack direction='row' spacing={1}>
              <Button
                size='small'
                onClick={() => setCurrentStates(ALL_STATES)}
                disabled={currentStates.length === ALL_STATES.length}
              >
                Select all
              </Button>
              <Button
                size='small'
                onClick={() => setCurrentStates([])}
                disabled={currentStates.length === 0}
              >
                Clear
              </Button>
            </Stack>
          </Stack>

          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {currentStates.length === 0 && (
              <Typography variant='body2' color='text.secondary'>
                No states added
              </Typography>
            )}

            {currentStates.map((st) => (
              <Chip key={st} label={st} onDelete={() => handleDelete(st)} />
            ))}
          </Box>

          {/* Add State */}
          <FormControl size='small' fullWidth>
            <InputLabel>Add State</InputLabel>
            <Select label='Add State' value='' onChange={(e) => handleAdd(e.target.value)}>
              {ALL_STATES.map((st) => (
                <MenuItem key={st} value={st} disabled={currentStates.includes(st)}>
                  {st}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant='contained'
          color='action'
          onClick={handleSave}
          disabled={!allowEmpty && currentStates.length === 0}
        >
          Save Changes
        </Button>
      </DialogActions>
    </Dialog>
  );
}
