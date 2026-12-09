import {
  Box,
  TextField,
  Button,
  Typography,
  CircularProgress,
  Alert,
  Chip,
  Autocomplete,
  Divider,
  Link,
  Stack,
} from '@mui/material';
import { useState, useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { postAgent, validateInvite } from '../utils/query';
import { enqueueSnackbar } from 'notistack';
import { formatPhone, toE164, toTitleCase } from '../utils/helpers';
import {
  NPN_HELP,
  NPN_PATTERN,
  STATE_OPTIONS,
  SNACKBAR_SUCCESS_OPTIONS,
  SNACKBAR_ERROR_OPTIONS,
} from '../utils/constants';
import { supabase } from '../utils/supabase';
import PageLoader from '../components/PageLoader';

export default function SignUp() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [npn, setNpn] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  // Licensed states, as STATE_OPTIONS entries. Every lead type except aged
  // leads only reaches agents with states set, so they're asked for here.
  const [states, setStates] = useState([]);
  // Rings for live transfers and gets new-lead texts. Leads never see it:
  // the producer page's Call Now uses the central line.
  const [phone, setPhone] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const {
    data: tokenValidation,
    isLoading: tokenLoading,
    isError: tokenError,
    error: tokenErrorData,
  } = useQuery({
    queryKey: ['invite-validate', token],
    queryFn: () => validateInvite(token),
    enabled: !!token,
    retry: false,
  });

  useEffect(() => {
    if (!token) {
      enqueueSnackbar(
        'An invite link is required to sign up.',
        SNACKBAR_ERROR_OPTIONS,
      );
    }
  }, []);

  // An invite that came from an approved access request carries the
  // applicant's details; start the form with them, without overwriting
  // anything already typed.
  useEffect(() => {
    const prefill = tokenValidation?.prefill;
    if (!prefill) return;
    setFirstName((v) => v || prefill.first_name || '');
    setLastName((v) => v || prefill.last_name || '');
    setEmail((v) => v || prefill.email || '');
    setNpn((v) => v || (prefill.npn || '').replace(/\D/g, ''));
    setPhone((v) => v || formatPhone(prefill.phone || ''));
    setStates((v) =>
      v.length > 0
        ? v
        : STATE_OPTIONS.filter(({ code }) => prefill.states?.includes(code)),
    );
  }, [tokenValidation]);

  useEffect(() => {
    if (tokenErrorData) {
      enqueueSnackbar(
        tokenErrorData?.response?.data?.error ||
          'Failed to validate invite token.',
        SNACKBAR_ERROR_OPTIONS,
      );
    }
  }, [tokenErrorData]);

  const { mutateAsync: createAgent } = useMutation({
    mutationFn: postAgent,
    onError: (error) => {
      console.error('Error creating agent:', error);
      setErrorMsg('Failed to create account. Please try again.');
    },
  });

  const phoneValid = toE164(phone) !== null;

  const tokenInvalid =
    !token || tokenError || (tokenValidation && !tokenValidation.valid);

  const handleSignUp = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (tokenInvalid) {
      enqueueSnackbar(
        'A valid invite link is required to sign up.',
        SNACKBAR_ERROR_OPTIONS,
      );
      return;
    }

    if (password !== confirmPass) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const {
        data: { user },
        error: signUpError,
      } = await supabase.auth.signUp({ email, password });
      if (signUpError) throw signUpError;

      await createAgent({
        data: {
          userId: user.id,
          first_name: firstName,
          last_name: lastName,
          email,
          npn,
          phone: toE164(phone),
          states: states.map(({ code }) => code),
          role: 'agent',
          level: 80,
          token,
        },
      });

      enqueueSnackbar('Account created!', SNACKBAR_SUCCESS_OPTIONS);
      navigate('/clients');
    } catch (error) {
      console.error(error);
      setErrorMsg('Sign up failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (tokenLoading) {
    return <PageLoader />;
  }

  if (tokenInvalid) {
    return (
      <Box
        sx={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Stack spacing={2} sx={{ width: '100%', maxWidth: 360, px: 2 }}>
          <Stack spacing={0.5}>
            <Typography variant='h5' fontWeight={600}>
              Invalid Invite
            </Typography>
            <Typography variant='body2' color='text.secondary'>
              This invite link is invalid, expired, or has already been used.
            </Typography>
          </Stack>
          <Alert severity='error' sx={{ py: 0.5 }}>
            Please request a new invite link from your upline.
          </Alert>
          <Divider />
          <Typography
            variant='caption'
            color='text.secondary'
            textAlign='center'
          >
            Already have an account?{' '}
            <Link
              href='/login'
              underline='hover'
              color='text.primary'
              fontWeight={500}
            >
              Sign in
            </Link>
          </Typography>
        </Stack>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Stack spacing={4} sx={{ width: '100%', maxWidth: 360, px: 2 }}>
        <Stack spacing={0.5}>
          <Typography variant='h5' fontWeight={600}>
            Create your account
          </Typography>
          <Typography variant='body2' color='text.secondary'>
            You&apos;ve been invited to join the platform.
          </Typography>
        </Stack>

        <form onSubmit={handleSignUp}>
          <Stack spacing={2}>
            <TextField
              label='First Name'
              type='text'
              fullWidth
              size='small'
              value={firstName}
              onChange={(e) => setFirstName(toTitleCase(e.target.value))}
            />
            <TextField
              label='Last Name'
              type='text'
              fullWidth
              size='small'
              value={lastName}
              onChange={(e) => setLastName(toTitleCase(e.target.value))}
            />

            <TextField
              label='Email'
              type='email'
              fullWidth
              size='small'
              value={email}
              onChange={(e) => setEmail(e.target.value.toLowerCase())}
              required
            />
            <TextField
              label='Mobile phone'
              type='tel'
              fullWidth
              size='small'
              inputProps={{ inputMode: 'tel', autoComplete: 'tel' }}
              value={phone}
              onChange={(e) => setPhone(formatPhone(e.target.value))}
              error={phone.length > 0 && !phoneValid}
              helperText={
                <>
                  New-lead texts and live transfer calls come to this number.
                  Leads never see it.{' '}
                  <Link
                    href='/privacy-policy'
                    target='_blank'
                    rel='noopener noreferrer'
                    underline='hover'
                    color='inherit'
                    fontWeight={500}
                  >
                    Privacy Policy
                  </Link>
                </>
              }
              required
            />
            <TextField
              label='NPN'
              type='text'
              fullWidth
              size='small'
              inputProps={{ inputMode: 'numeric', maxLength: 10 }}
              value={npn}
              onChange={(e) => setNpn(e.target.value.replace(/\D/g, ''))}
              error={npn.length > 0 && !NPN_PATTERN.test(npn)}
              helperText={
                npn.length > 0 && !NPN_PATTERN.test(npn) ? NPN_HELP : ''
              }
              required
            />
            <Autocomplete
              multiple
              size='small'
              disableCloseOnSelect
              options={STATE_OPTIONS}
              getOptionLabel={(option) => option.name}
              isOptionEqualToValue={(a, b) => a.code === b.code}
              value={states}
              onChange={(_, value) => setStates(value)}
              renderTags={(value, getTagProps) =>
                value.map((option, index) => {
                  const { key, ...tag } = getTagProps({ index });
                  return (
                    <Chip key={key} size='small' label={option.code} {...tag} />
                  );
                })
              }
              renderInput={(params) => (
                <TextField
                  {...params}
                  label='Licensed states'
                  helperText='You only receive leads from these states.'
                  required={states.length === 0}
                />
              )}
            />
            <TextField
              label='Password'
              type='password'
              fullWidth
              size='small'
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <TextField
              label='Confirm Password'
              type='password'
              fullWidth
              size='small'
              value={confirmPass}
              onChange={(e) => setConfirmPass(e.target.value)}
              required
            />
            {errorMsg && (
              <Alert severity='error' sx={{ py: 0.5 }}>
                {errorMsg}
              </Alert>
            )}
            <Button
              type='submit'
              variant='contained'
              color='primary'
              fullWidth
              disabled={
                loading ||
                !NPN_PATTERN.test(npn) ||
                !phoneValid ||
                states.length === 0
              }
              sx={{ mt: 1 }}
            >
              {loading ? <CircularProgress size={20} /> : 'Create Account'}
            </Button>
          </Stack>
        </form>

        <Stack spacing={1.5}>
          <Divider />
          <Typography
            variant='caption'
            color='text.secondary'
            textAlign='center'
          >
            Already have an account?{' '}
            <Link href='/login' underline='hover' color='text.primary'>
              <Typography component='span' variant='caption' fontWeight={500}>
                Sign in
              </Typography>
            </Link>
          </Typography>
        </Stack>
      </Stack>
    </Box>
  );
}
