import { useMutation } from '@tanstack/react-query';
import { postError } from '../utils/query';
import { useEffect, useState } from 'react';
import { useLocation, useRouteError } from 'react-router-dom';

import Typography from '@mui/material/Typography';
import Stack from '@mui/material/Stack';

import PageLoader from '../components/PageLoader';
import { claimRetry, isRetryableError } from '../utils/errorRecovery';

// Longest we wait for the error log before reloading anyway.
const RELOAD_AFTER_MS = 2500;

const newErrorId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const ErrorBoundary = () => {
  const error = useRouteError();
  const location = useLocation();
  const route = location.pathname + location.search;
  const { mutate } = useMutation({
    mutationFn: postError,
  });

  // A transient error gets one silent reload behind the loading screen.
  const [retrying] = useState(
    () => isRetryableError(error) && claimRetry(route),
  );

  useEffect(() => {
    if (!(error instanceof Error)) return undefined;

    let reloaded = false;
    const reload = () => {
      if (!retrying || reloaded) return;
      reloaded = true;
      window.location.reload();
    };
    const timer = retrying ? setTimeout(reload, RELOAD_AFTER_MS) : null;

    mutate(
      {
        message: error.message,
        stack: error.stack || error.message,
        route: location.pathname,
        // The API keys each log entry by this id.
        uid: newErrorId(),
      },
      { onSettled: reload },
    );

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [error, mutate, retrying]);

  if (retrying) return <PageLoader />;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        textAlign: 'center',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem 2rem',
        maxHeight: '99vh',
        minHeight: '98vh',
      }}
    >
      <Stack style={{ maxWidth: '600px', width: '100%' }}>
        <Typography variant='h2'>Scheduled Maintenance</Typography>
        <Typography variant='h5' style={{ fontSize: '1.2rem', lineHeight: 1.6 }}>
          {'Will be back up shortly!'}
        </Typography>
      </Stack>
    </div>
  );
};

export default ErrorBoundary;
