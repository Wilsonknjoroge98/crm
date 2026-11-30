import React from 'react';
import {
  Alert,
  Card,
  CardContent,
  Typography,
  Box,
  Divider,
  Stack,
  TextField,
  Button,
  IconButton,
  Skeleton,
} from '@mui/material';

import { useState } from 'react';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getStripeCharges,
  getAdSpend,
  getAnthropicSpend,
  getAllExpenses,
  postExpense,
  deleteExpense,
} from '../utils/query';
import {
  cashFlowKey,
  computeCashFlow,
  lastThirtyDays,
} from '../utils/cashFlow';

import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';

import { toTitleCase, toUpperCaseLabel } from '../utils/helpers';

import { Add as AddIcon } from '@mui/icons-material';
import DeleteIcon from '@mui/icons-material/Delete';
import RefreshIcon from '@mui/icons-material/Refresh';
import PageContainer from '../components/PageContainer';

// Numbers use JetBrains Mono, like the rest of the app.
const MONO = '"JetBrains Mono", monospace';

const money = (value) => {
  const number = Number(value) || 0;
  const amount = Math.abs(number).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${number < 0 ? '−' : ''}$${amount}`;
};

const SOURCE_LABELS = {
  stripe: 'Stripe',
  adSpend: 'Meta Ads',
  anthropic: 'Anthropic',
  expenses: 'Expenses',
};

// One row: a label on the left, the amount (or its loading / error state)
// on the right. `negative` shows the amount as money going out of the line.
const Line = ({ label, query, value, negative = false, caption }) => {
  let amount;
  if (query.isLoading || query.isFetching) {
    amount = <Skeleton width={80} height={30} />;
  } else if (query.isError) {
    amount = (
      <Typography variant='subtitle1' fontWeight={600} color='error'>
        Couldn&apos;t load
      </Typography>
    );
  } else {
    amount = (
      <Typography variant='subtitle1' fontWeight={600} fontFamily={MONO}>
        {negative && value ? '−' : ''}
        {money(value)}
      </Typography>
    );
  }
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
      <Stack direction='row' alignItems='center' spacing={1}>
        <Typography>{toUpperCaseLabel(label)}</Typography>
        {caption && <Typography variant='caption'>{caption}</Typography>}
      </Stack>
      {amount}
    </Box>
  );
};

const CashFlowSummary = () => {
  const queryClient = useQueryClient();

  const [expenseName, setExpenseName] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  // The pickers edit a draft; Apply makes it the range every card loads.
  const [draftRange, setDraftRange] = useState(() => lastThirtyDays(dayjs()));
  const [range, setRange] = useState(draftRange);
  const [expenseDate, setExpenseDate] = useState(dayjs().format('YYYY-MM-DD'));

  const pickDate = (field) => (newValue) => {
    const formatted =
      newValue && dayjs(newValue).isValid()
        ? dayjs(newValue).format('YYYY-MM-DD')
        : '';
    setDraftRange((current) => ({ ...current, [field]: formatted }));
  };

  // Typed expenses only change the expenses card; its key carries the same
  // applied range as the other cards.
  const refreshExpenses = () =>
    queryClient.invalidateQueries({ queryKey: ['cashflow', 'expenses'] });

  const { mutate: addExpense } = useMutation({
    mutationFn: ({ name, amount, date }) => postExpense({ name, amount, date }),
    onSuccess: refreshExpenses,
  });

  const { mutate: destroyExpense } = useMutation({
    mutationFn: (expenseId) => deleteExpense({ expenseId }),
    onSuccess: refreshExpenses,
  });

  const queryOptions = (source, queryFn) => ({
    queryKey: cashFlowKey(source, range),
    queryFn: () => queryFn(range),
    staleTime: 1000 * 60 * 5,
    retry: 1,
  });

  const expensesQuery = useQuery(queryOptions('expenses', getAllExpenses));
  const stripeQuery = useQuery(queryOptions('stripe', getStripeCharges));
  const adSpendQuery = useQuery(queryOptions('adSpend', getAdSpend));
  const anthropicQuery = useQuery(
    queryOptions('anthropic', getAnthropicSpend),
  );

  const queries = [expensesQuery, stripeQuery, adSpendQuery, anthropicQuery];
  const isLoading = queries.some((q) => q.isLoading || q.isFetching);

  const flow = computeCashFlow({
    stripe: stripeQuery,
    adSpend: adSpendQuery,
    anthropic: anthropicQuery,
    expenses: expensesQuery,
  });

  const sortedExpenses = [...(expensesQuery.data || [])].sort(
    (a, b) => (b?.amount || 0) - (a?.amount || 0),
  );
  // biggest spender first
  const adAccounts = [...(adSpendQuery.data?.accounts || [])].sort(
    (a, b) => (b?.spend || 0) - (a?.spend || 0),
  );

  const isRangeValid = draftRange.startDate && draftRange.endDate;

  const handleApply = () => {
    if (
      draftRange.startDate === range.startDate &&
      draftRange.endDate === range.endDate
    ) {
      // Same range: Apply still means "reload now".
      queries.forEach((q) => q.refetch());
      return;
    }
    setRange(draftRange);
  };

  const handleAddExpense = () => {
    if (expenseName && expenseAmount && expenseDate) {
      addExpense({
        name: expenseName,
        amount: Number(expenseAmount),
        date: expenseDate,
      });
      setExpenseName('');
      setExpenseAmount('');
      setExpenseDate('');
    }
  };

  const handleDeleteExpense = (expenseId) => {
    destroyExpense(expenseId);
  };

  const showSummaryAmount = (value) =>
    isLoading ? <Skeleton width={80} height={30} /> : money(value);

  return (
    <PageContainer>
      <Stack
        direction={{ xs: 'column', sm: 'column' }}
        justifyContent='space-between'
        spacing={2}
        mb={2}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent='space-between'
          spacing={2}
          mb={2}
        >
          <Typography variant='h4'>Cash Flow</Typography>
          <LocalizationProvider dateAdapter={AdapterDayjs}>
            <Box
              display='flex'
              justifyContent='right'
              alignItems='center'
              gap={2}
            >
              <Stack direction={'row'} spacing={1} alignItems='center'>
                <DatePicker
                  label='From'
                  value={
                    draftRange.startDate ? dayjs(draftRange.startDate) : null
                  }
                  onChange={pickDate('startDate')}
                  slotProps={{
                    textField: {
                      size: 'small',
                      variant: 'outlined',
                      sx: { maxWidth: 175 },
                    },
                  }}
                />
                <DatePicker
                  label='To'
                  value={draftRange.endDate ? dayjs(draftRange.endDate) : null}
                  onChange={pickDate('endDate')}
                  slotProps={{
                    textField: {
                      size: 'small',
                      variant: 'outlined',
                      sx: { maxWidth: 175 },
                    },
                  }}
                />
              </Stack>
              <Button
                variant='contained'
                color='action'
                startIcon={<RefreshIcon />}
                onClick={handleApply}
                sx={isLoading ? { opacity: 0.3 } : {}}
                disabled={isLoading || !isRangeValid}
              >
                Apply
              </Button>
            </Box>
          </LocalizationProvider>
        </Stack>
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
          <Card
            elevation={0}
            sx={{
              maxWidth: 1200,
              alignSelf: 'center',
              justifySelf: 'center',
              width: '100%',
              boxShadow: 'none',
            }}
          >
            <CardContent>
              <Typography
                variant='caption'
                color='text.secondary'
                fontFamily={MONO}
              >
                {dayjs(range.startDate).format('MMM D, YYYY')} –{' '}
                {dayjs(range.endDate).format('MMM D, YYYY')}
              </Typography>

              {!isLoading && flow.failed.length > 0 && (
                <Alert severity='error' sx={{ my: 1 }}>
                  Couldn&apos;t load{' '}
                  {flow.failed.map((key) => SOURCE_LABELS[key]).join(', ')}, so
                  net cash flow is left blank. Press Apply to try again.
                </Alert>
              )}
              {!isLoading && flow.failedAdAccounts.length > 0 && (
                <Alert severity='warning' sx={{ my: 1 }}>
                  Meta Ads is missing ad account
                  {flow.failedAdAccounts.length > 1 ? 's' : ''}{' '}
                  {flow.failedAdAccounts.map((a) => a.id).join(', ')}, so the
                  total is too low. Check that the Meta token can read{' '}
                  {flow.failedAdAccounts.length > 1 ? 'them' : 'it'}.
                </Alert>
              )}

              <Typography
                variant='subtitle1'
                fontWeight='bold'
                gutterBottom
                mt={1}
              >
                Inflows
              </Typography>
              <Line label='Stripe sales' query={stripeQuery} value={flow.sales} />
              <Line
                label='Refunds & disputes'
                query={stripeQuery}
                value={flow.refunds}
                negative
              />

              <Divider sx={{ my: 1 }} />

              <Typography variant='subtitle1' fontWeight='bold' gutterBottom>
                Outflows
              </Typography>

              <Line
                label='Stripe fees'
                query={stripeQuery}
                value={flow.stripeFees}
              />
              <Line label='Meta Ads' query={adSpendQuery} value={flow.metaAds} />
              {!adSpendQuery.isFetching &&
                adAccounts.length > 1 &&
                adAccounts.map((account) => (
                  <Box
                    key={account.id}
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      pl: 2,
                    }}
                  >
                    <Typography variant='body2' color='text.secondary'>
                      {account.name || `act_${account.id}`}
                    </Typography>
                    <Typography
                      variant='body2'
                      color='text.secondary'
                      fontFamily={MONO}
                    >
                      {money(account.spend)}
                    </Typography>
                  </Box>
                ))}
              <Line
                label='Anthropic'
                query={anthropicQuery}
                value={flow.anthropicSpend}
              />

              {expensesQuery.isError && (
                <Line label='Expenses' query={expensesQuery} value={0} />
              )}
              {sortedExpenses.map((e) => (
                <Box
                  key={e.id}
                  sx={{ display: 'flex', justifyContent: 'space-between' }}
                >
                  <Stack direction='row' alignItems='center' spacing={1}>
                    <Typography>{toUpperCaseLabel(e.name)}</Typography>
                    <Typography variant='caption' fontFamily={MONO}>
                      {dayjs(e.date).format('MMM D, YYYY')}
                    </Typography>
                    <IconButton
                      aria-label='delete'
                      size='small'
                      onClick={() => handleDeleteExpense(e.id)}
                    >
                      <DeleteIcon fontSize='small' />
                    </IconButton>
                  </Stack>

                  <Typography
                    variant='subtitle1'
                    fontWeight={600}
                    fontFamily={MONO}
                  >
                    {money(e.amount)}
                  </Typography>
                </Box>
              ))}

              <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
                <TextField
                  label='Expense Name'
                  size='small'
                  value={expenseName}
                  slotProps={{ inputLabel: { shrink: true } }}
                  onChange={(e) => setExpenseName(toTitleCase(e.target.value))}
                  fullWidth
                />
                <TextField
                  label='Date'
                  type='date'
                  size='small'
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  sx={{ width: 200 }}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
                <TextField
                  label='Amount'
                  type='number'
                  size='small'
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  sx={{ width: 200 }}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </Box>
              <Stack>
                <Button
                  variant='contained'
                  color='action'
                  onClick={handleAddExpense}
                  startIcon={<AddIcon />}
                  disabled={!expenseName || !expenseAmount || !expenseDate}
                  sx={{ mt: 2, width: 'fit-content', alignSelf: 'flex-end' }}
                >
                  Add Expense
                </Button>
              </Stack>

              <Divider sx={{ my: 2 }} />

              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Typography>Total Inflow:</Typography>
                <Typography
                  variant='subtitle1'
                  fontWeight={600}
                  fontFamily={MONO}
                >
                  {showSummaryAmount(flow.inflow)}
                </Typography>
              </Box>

              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Typography>Total Outflow:</Typography>
                <Typography
                  variant='subtitle1'
                  fontWeight={600}
                  fontFamily={MONO}
                >
                  {showSummaryAmount(flow.outflow)}
                </Typography>
              </Box>

              <Divider sx={{ my: 1 }} />

              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <Stack>
                  <Typography variant='h6'>Net Cash Flow:</Typography>
                  {!isLoading && flow.net !== null && !flow.complete && (
                    <Typography variant='caption' color='warning.main'>
                      Incomplete: some Meta ad accounts are missing
                    </Typography>
                  )}
                </Stack>
                {isLoading ? (
                  <Skeleton width={120} height={40} />
                ) : flow.net === null ? (
                  <Typography
                    p={1}
                    borderRadius={1}
                    fontWeight={600}
                    color='text.secondary'
                  >
                    —
                  </Typography>
                ) : (
                  <Typography
                    p={1}
                    borderRadius={1}
                    textAlign='right'
                    width={'fit-content'}
                    sx={{
                      backgroundColor: flow.net >= 0 ? '#E6F4EA' : '#F8D7DA',
                      color: flow.net >= 0 ? '#1E7E34' : '#B02A37',
                    }}
                    fontWeight={600}
                    fontFamily={MONO}
                  >
                    {money(flow.net)}
                  </Typography>
                )}
              </Box>
            </CardContent>
          </Card>
        </Box>
      </Stack>
    </PageContainer>
  );
};

export default CashFlowSummary;
