// ResultsSection.jsx
// "Results · 2026": fresh and aged leads in one chapter. One comparison
// table (grouped Fresh / Aged) answers the question an agent actually has,
// what one sale costs in leads; the all-time totals close it out below.
// Every figure comes from landing/results.js, which the hero also reads.
// #fresh-leads and #aged-leads (footer links) land on their table groups.
import { useQuery } from '@tanstack/react-query';
import Box from '@mui/material/Box';
import { getPublicStats } from '../../utils/query';
import {
  Caption,
  ACCENT_TINT,
  HAIRLINE,
  INK,
  MONO,
  SLATE_BODY,
  SLATE_MUTED,
  Section,
  eyebrowSx,
} from './blocks';
import {
  RESULTS_DISCLAIMER,
  RESULT_GROUPS,
  formatTotal,
  formatUsd,
  oneIn,
} from './results';

const COLUMNS = [
  { key: 'product', label: 'Product' },
  { key: 'price', label: 'Price' },
  { key: 'closes', label: 'Close rate' },
  { key: 'cost', label: 'Cost per sale' },
  { key: 'premium', label: 'Premium per sale' },
];

const srOnly = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  m: '-1px',
  p: 0,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};

const cellSx = {
  py: 2,
  px: 1.5,
  borderBottom: `1px solid ${HAIRLINE}`,
  verticalAlign: 'top',
  textAlign: 'right',
  '&:first-child': { textAlign: 'left', pl: { sm: 2 } },
  '&:last-child': { pr: { sm: 2 } },
  // Phones: each row is a compact card, the four figures in a 2×2 grid,
  // each under its label.
  '@media (max-width: 599.95px)': {
    display: 'block',
    p: 0,
    border: 'none',
    textAlign: 'left',
    '&::before': {
      content: 'attr(data-label)',
      display: 'block',
      fontSize: '0.75rem',
      color: SLATE_MUTED,
    },
    '&:first-child': {
      gridColumn: '1 / -1',
      p: 0,
      '&::before': { content: 'none' },
    },
  },
};

function ResultRow({ row }) {
  const fresh = row.group === 'fresh';
  return (
    <Box
      component='tr'
      sx={{
        bgcolor: row.highlight ? ACCENT_TINT : 'transparent',
        '@media (max-width: 599.95px)': {
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          columnGap: 2,
          rowGap: 1.25,
          border: `1px solid ${row.highlight ? ACCENT_TINT : HAIRLINE}`,
          borderRadius: '8px',
          px: 2,
          py: 1.5,
          mb: 1.5,
        },
      }}
    >
      <Box component='th' scope='row' data-label='Product' sx={cellSx}>
        <Box
          component='span'
          sx={{ fontWeight: 600, color: INK, fontSize: '0.9375rem' }}
        >
          {row.product}
        </Box>
      </Box>
      <Box component='td' data-label='Price' sx={cellSx}>
        <Box component='span' sx={{ fontFamily: MONO, color: SLATE_BODY }}>
          {formatUsd(row.price)}
          <Box component='span' sx={{ color: SLATE_MUTED }}>
            /{row.unit}
          </Box>
        </Box>
      </Box>
      <Box component='td' data-label='Close rate' sx={cellSx}>
        <Box component='span'>
          <Box component='span' sx={{ fontFamily: MONO, color: SLATE_BODY }}>
            {row.closeRate}%
          </Box>
          {fresh && (
            <Box
              component='span'
              sx={{
                display: { sm: 'block' },
                ml: { xs: 1, sm: 0 },
                fontSize: '0.75rem',
                color: SLATE_MUTED,
                whiteSpace: 'nowrap',
              }}
            >
              {oneIn(row.closeRate)}
            </Box>
          )}
        </Box>
      </Box>
      <Box component='td' data-label='Cost per sale' sx={cellSx}>
        <Box
          component='span'
          sx={{ fontFamily: MONO, fontWeight: 700, color: INK }}
        >
          {formatUsd(row.costPerSale)}
        </Box>
      </Box>
      <Box component='td' data-label='Premium per sale' sx={cellSx}>
        <Box component='span' sx={{ fontFamily: MONO, color: SLATE_BODY }}>
          {formatUsd(row.avgPremium)}
        </Box>
      </Box>
    </Box>
  );
}

function ResultsTable() {
  return (
    <Box
      component='table'
      sx={{
        width: '100%',
        borderCollapse: 'collapse',
        fontSize: '0.9375rem',
        fontVariantNumeric: 'tabular-nums',
        '@media (max-width: 599.95px)': { display: 'block' },
      }}
    >
      <Box component='caption' sx={srOnly}>
        Average price, close rate, cost per sale and annual premium per sale, by
        product
      </Box>
      <Box component='thead' sx={{ '@media (max-width: 599.95px)': srOnly }}>
        <tr>
          {COLUMNS.map((c, i) => (
            <Box
              component='th'
              scope='col'
              key={c.key}
              sx={{
                pb: 1.25,
                px: 1.5,
                pl: i === 0 ? { sm: 2 } : 1.5,
                pr: i === COLUMNS.length - 1 ? { sm: 2 } : 1.5,
                width: i === 0 ? '28%' : '18%',
                textAlign: i === 0 ? 'left' : 'right',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: SLATE_MUTED,
                borderBottom: `1px solid ${INK}`,
                whiteSpace: 'nowrap',
              }}
            >
              {c.label}
            </Box>
          ))}
        </tr>
      </Box>
      {RESULT_GROUPS.map((group) => (
        <Box
          component='tbody'
          key={group.key}
          sx={{ '@media (max-width: 599.95px)': { display: 'block' } }}
        >
          <Box
            component='tr'
            id={group.id}
            sx={{ '@media (max-width: 599.95px)': { display: 'block' } }}
          >
            <Box
              component='th'
              scope='colgroup'
              colSpan={COLUMNS.length}
              sx={{
                pt: 3,
                pb: 1,
                px: { xs: 0, sm: 2 },
                textAlign: 'left',
                borderBottom: `1px solid ${HAIRLINE}`,
                '@media (max-width: 599.95px)': {
                  display: 'block',
                  border: 'none',
                  pt: 2,
                },
              }}
            >
              <Box component='span' sx={{ ...eyebrowSx, color: INK }}>
                {group.label}
              </Box>
              <Box
                component='span'
                sx={{
                  ml: 1.25,
                  fontSize: '0.8125rem',
                  fontWeight: 400,
                  color: SLATE_MUTED,
                }}
              >
                {group.note}
              </Box>
            </Box>
          </Box>
          {group.rows.map((row) => (
            <ResultRow key={row.key} row={row} />
          ))}
        </Box>
      ))}
    </Box>
  );
}

// Label first in the markup (dt before dd), the figure shown on top.
function Figure({ value, label }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column-reverse' }}>
      <Box
        component='dt'
        sx={{ mt: 0.5, fontSize: '0.875rem', color: SLATE_BODY }}
      >
        {label}
      </Box>
      <Box
        component='dd'
        sx={{
          m: 0,
          fontFamily: MONO,
          fontWeight: 700,
          fontSize: { xs: '1.5rem', md: '1.75rem' },
          lineHeight: 1.2,
          color: INK,
        }}
      >
        {value}
      </Box>
    </Box>
  );
}

// The all-time totals (the admin's Total Closed and Closed Sales cards), set
// as the table's closing figures rather than a footnote. Hidden if the public
// stats can't be loaded. The label says "all-time" because the rest of the
// section is 2026 only, and "our leads" because other vendors' are left out.
function AllTimeTotals() {
  const { data: stats } = useQuery({
    queryKey: ['public-stats'],
    queryFn: getPublicStats,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  if (!(stats?.totalClosed > 0)) return null;
  return (
    <Box sx={{ mt: { xs: 4, md: 5 } }}>
      <Box sx={{ ...eyebrowSx, color: SLATE_MUTED, mb: 1.5 }}>
        All-time sales on our leads
      </Box>
      <Box
        component='dl'
        sx={{
          m: 0,
          display: 'flex',
          flexWrap: 'wrap',
          columnGap: { xs: 5, md: 8 },
          rowGap: 2.5,
        }}
      >
        <Figure
          value={formatTotal(stats.totalClosed)}
          label='Annual premium'
        />
        {stats.closedSales > 0 && (
          <Figure
            value={stats.closedSales.toLocaleString('en-US')}
            label='Sales closed'
          />
        )}
      </Box>
    </Box>
  );
}

export default function ResultsSection() {
  return (
    <Box sx={{ width: '100%', borderTop: `1px solid ${HAIRLINE}` }}>
      <Section
        id='results'
        eyebrow='Results · 2026'
        title='What a sale costs you'
        intro='Averages per sale from 2026 agent results. Premium is annual.'
      >
        <ResultsTable />
        <AllTimeTotals />
        <Caption>{RESULTS_DISCLAIMER}</Caption>
      </Section>
    </Box>
  );
}
