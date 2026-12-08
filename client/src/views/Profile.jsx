import { useState } from 'react';
import { Alert, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import AccountDetails from '../components/AccountDetails';
import AgentCardIntroDialog, {
  STORAGE_KEY as AGENT_CARD_INTRO_STORAGE_KEY,
} from '../components/AgentCardIntroDialog';
import { useAgent } from '../hooks/useAgent';
import { getAccount } from '../utils/query';
import PageContainer from '../components/PageContainer';
import PageLoader from '../components/PageLoader';

const PRODUCER_PAGE_TAB_INDEX = 3;

const Profile = () => {
  const { user, isAuthenticated } = useSelector((state) => state.user);
  const agent = useAgent();
  const displayName = agent?.name?.trim();
  const [introOpen, setIntroOpen] = useState(
    () => localStorage.getItem(AGENT_CARD_INTRO_STORAGE_KEY) !== 'true',
  );
  const { data, isPending, isSuccess, isError, error } = useQuery({
    queryKey: ['account', user?.email, isAuthenticated],
    queryFn: () => getAccount({ email: user?.email }),
    staleTime: 1000 * 60 * 5,
    refetchOnMount: false,
    enabled: !!user?.email && isAuthenticated,
  });
  const accountNotFound = isError && error?.response?.status === 404;

  return (
    <PageContainer>
      <AgentCardIntroDialog open={introOpen} setOpen={setIntroOpen} />
      <Stack spacing={0.25} mb={3}>
        <Typography variant='h4'>
          {displayName || user?.email || 'Agent Profile'}
        </Typography>
        {displayName && user?.email && (
          <Typography variant='body2' color='text.secondary'>
            {user.email}
          </Typography>
        )}
      </Stack>

      {/* isPending, not isLoading: a disabled query (no user yet, or just
          signed out) isn't fetching, so isLoading is false and the page would
          wrongly show "No Account Found" before the lookup has even run. */}
      {isPending && <PageLoader inline />}
      {isError && !accountNotFound && (
        <Alert severity='error'>
          Failed to load your account. Please refresh or try again later.
        </Alert>
      )}
      {(isSuccess || accountNotFound) && (
        <AccountDetails
          data={data}
          defaultTab={introOpen ? PRODUCER_PAGE_TAB_INDEX : undefined}
        />
      )}
    </PageContainer>
  );
};

export default Profile;
