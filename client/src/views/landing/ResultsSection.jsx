// ResultsSection.jsx
// "Results · 2026": fresh and aged leads in one chapter. One comparison
// table (grouped Fresh / Aged) answers the question an agent actually has,
// what one sale costs in leads, then a compact strip shows how a lead ages,
// and the footnote carries the all-time total and how it was measured.
// Every figure comes from landing/results.js, which the hero also reads.
// #fresh-leads and #aged-leads (footer links) land on their table groups.
import { useQuery } from '@tanstack/react-query';
import Box from '@mui/material/Box';
import { getPublicStats } from '../../utils/query';
import {
  ACCENT,
  ACCENT_TINT,
  HAIRLINE,
  HAIRLINE_STRONG,
  INK,
  MONO,
  SLATE_BODY,
  SLATE_MUTED,
  SLATE_REFERENCE,
  Section,
  eyebrowSx,
} from './blocks';
import {
  AGED_METHODOLOGY,
  AGED_SPEED_NOTE,
  AGING,
  COST_PER_SALE_NOTE,
  FRESH_METHODOLOGY,
  RESULT_GROUPS,
  TOP_QUARTER_NOTE,
  formatTotal,
  formatUsd,
  oneIn,
} from './results';

const COLUMNS = [
  { key: 'product', label: 'Product' },
  { key: 'price', label: 'Price' },
  { key: 'closes', label: 'Closes' },
  { key: 'cost', label: 'Lead cost per sale' },
  { key: 'premium', label: 'Avg annual premium' },
];

// The stage colours step down from ink to hairline as a lead ages.
const AGING_RULES = [INK, ACCENT, SLATE_REFERENCE, HAIRLINE_STRONG];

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
      <Box component='td' data-label='Closes' sx={cellSx}>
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
              about {oneIn(row.closeRate)}
            </Box>
          )}
        </Box>
      </Box>
      <Box component='td' data-label='Lead cost per sale' sx={cellSx}>
        <Box
          component='span'
          sx={{ fontFamily: MONO, fontWeight: 700, color: INK }}
        >
          {formatUsd(row.costPerSale)}
        </Box>
      </Box>
      <Box component='td' data-label='Avg annual premium' sx={cellSx}>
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
        Lead price, close rate, lead cost per sale and average annual premium,
        by product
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

function AgingStrip() {
  return (
    <Box sx={{ mt: { xs: 5, md: 6 } }}>
      <Box
        component='h3'
        sx={{ ...eyebrowSx, m: 0, mb: 2, color: SLATE_MUTED }}
      >
        How a lead ages
      </Box>
      <Box
        component='ol'
        sx={{
          listStyle: 'none',
          m: 0,
          p: 0,
          display: 'grid',
          gridTemplateColumns: {
            xs: 'repeat(2, minmax(0, 1fr))',
            md: 'repeat(4, minmax(0, 1fr))',
          },
          columnGap: { xs: 2, md: 3 },
          rowGap: 3,
        }}
      >
        {AGING.map((a, i) => (
          <Box
            component='li'
            key={a.stage}
            sx={{ borderTop: `2px solid ${AGING_RULES[i]}`, pt: 1.5 }}
          >
            <Box
              sx={{ fontFamily: MONO, fontSize: '0.75rem', color: SLATE_MUTED }}
            >
              {a.window}
            </Box>
            <Box
              sx={{
                mt: 0.5,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'baseline',
                columnGap: 1,
              }}
            >
              <Box component='span' sx={{ fontWeight: 700, color: INK }}>
                {a.stage}
              </Box>
              {a.price && (
                <Box
                  component='span'
                  sx={{
                    fontFamily: MONO,
                    fontSize: '0.8125rem',
                    color: SLATE_BODY,
                  }}
                >
                  {a.price}
                </Box>
              )}
            </Box>
            <Box
              sx={{
                mt: 0.5,
                fontSize: '0.875rem',
                lineHeight: 1.5,
                color: SLATE_MUTED,
              }}
            >
              {a.body}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

// The all-time total (the admin's Total Closed card). Hidden if the public
// stats can't be loaded.
function TotalLine() {
  const { data: stats } = useQuery({
    queryKey: ['public-stats'],
    queryFn: getPublicStats,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  if (!(stats?.totalClosed > 0)) return null;
  return (
    <Box component='li' sx={{ color: SLATE_BODY }}>
      Since launch, agents have written{' '}
      <Box component='strong' sx={{ fontFamily: MONO, color: INK }}>
        {formatTotal(stats.totalClosed)}
      </Box>{' '}
      in annual premium
      {stats.closedSales > 0 && (
        <>
          {' '}
          across{' '}
          <Box component='strong' sx={{ fontFamily: MONO, color: INK }}>
            {stats.closedSales.toLocaleString('en-US')}
          </Box>{' '}
          sales
        </>
      )}{' '}
      on FEX Digital leads.
    </Box>
  );
}

function Footnotes() {
  return (
    <Box
      sx={{
        mt: { xs: 5, md: 6 },
        pt: 2.5,
        borderTop: `1px solid ${HAIRLINE}`,
        maxWidth: '68ch',
        fontSize: '0.8125rem',
        lineHeight: 1.6,
        color: SLATE_MUTED,
      }}
    >
      <Box
        component='ul'
        sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.75 }}
      >
        <TotalLine />
        <li>{COST_PER_SALE_NOTE}</li>
        <li>
          {TOP_QUARTER_NOTE} {AGED_SPEED_NOTE}
        </li>
      </Box>
      <Box
        component='details'
        sx={{
          mt: 1.5,
          '& summary': {
            cursor: 'pointer',
            color: ACCENT,
            fontWeight: 600,
            width: 'fit-content',
          },
          '& p': { m: 0, mt: 1 },
        }}
      >
        <summary>How we measured it</summary>
        <p>
          <strong>Fresh leads.</strong> {FRESH_METHODOLOGY}
        </p>
        <p>
          <strong>Aged leads.</strong> {AGED_METHODOLOGY}
        </p>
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
        intro='Lead price, close rate and the lead cost of one sale, from 2026 agent results.'
      >
        <ResultsTable />
        <AgingStrip />
        <Footnotes />
      </Section>
    </Box>
  );
}
