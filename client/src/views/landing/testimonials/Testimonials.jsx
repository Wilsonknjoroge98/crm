// Testimonials.jsx
// "From agents who work these leads": one short quote set large, then the
// rest in a ruled two-column grid. No cards: the type and the hairlines do
// the work, like the results table above it. Quotes come from
// testimonials.js; every style is here, built from the shared landing tokens.
import Box from '@mui/material/Box';
import {
  ACCENT,
  HAIRLINE,
  INK,
  NEUTRAL,
  SERIF,
  SLATE_MUTED,
  Section,
} from '../blocks';
import { TESTIMONIALS, quoteParts } from './testimonials';

function Attribution({ name, photo, disclosure, large }) {
  const size = large ? 56 : 44;
  return (
    <Box
      component='figcaption'
      sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}
    >
      {/* Greyscale, so five different snapshots read as one set. */}
      <Box
        component='img'
        src={photo}
        alt=''
        width={size}
        height={size}
        loading='lazy'
        sx={{
          flexShrink: 0,
          borderRadius: '50%',
          objectFit: 'cover',
          bgcolor: NEUTRAL,
          filter: 'grayscale(1)',
        }}
      />
      <Box>
        <Box sx={{ fontSize: '0.9375rem', fontWeight: 600, color: INK }}>
          {name}
        </Box>
        <Box sx={{ fontSize: '0.8125rem', color: SLATE_MUTED }}>
          Licensed agent
        </Box>
        {disclosure && (
          <Box sx={{ fontSize: '0.8125rem', color: SLATE_MUTED }}>
            {disclosure}
          </Box>
        )}
      </Box>
    </Box>
  );
}

function LeadQuote({ testimonial }) {
  return (
    <Box component='figure' sx={{ m: 0, pb: { xs: 5, md: 7 } }}>
      <Box
        component='blockquote'
        sx={{
          m: 0,
          mb: { xs: 3, md: 3.5 },
          maxWidth: 860,
          fontFamily: SERIF,
          fontWeight: 400,
          fontSize: { xs: '1.375rem', md: '2rem' },
          lineHeight: 1.45,
          textWrap: 'pretty',
          color: INK,
          // The opening mark hangs in the margin so the text stays aligned.
          textIndent: '-0.45em',
        }}
      >
        “{testimonial.quote}”
      </Box>
      <Attribution {...testimonial} large />
    </Box>
  );
}

function Quote({ testimonial }) {
  const { before, strong, after } = quoteParts(testimonial);
  return (
    <Box
      component='figure'
      sx={{
        m: 0,
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 3,
        borderTop: `1px solid ${HAIRLINE}`,
        pt: { xs: 3, md: 3.5 },
        pb: { xs: 4, md: 5 },
      }}
    >
      <Box
        component='blockquote'
        sx={{
          m: 0,
          fontSize: '1rem',
          lineHeight: 1.7,
          textWrap: 'pretty',
          color: SLATE_MUTED,
        }}
      >
        “{before}
        {strong && (
          <Box component='span' sx={{ color: INK }}>
            {strong}
          </Box>
        )}
        {after}”
      </Box>
      <Attribution {...testimonial} />
    </Box>
  );
}

export default function Testimonials() {
  const [lead, ...rest] = TESTIMONIALS;
  return (
    <Box sx={{ width: '100%', borderTop: `1px solid ${HAIRLINE}` }}>
      <Section
        id='testimonials'
        eyebrow='In their words'
        title='From agents who work these leads'
      >
        <LeadQuote testimonial={lead} />
        <Box
          component='ul'
          sx={{
            listStyle: 'none',
            m: 0,
            p: 0,
            display: 'grid',
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr)',
              md: 'repeat(2, minmax(0, 1fr))',
            },
            columnGap: 7,
          }}
        >
          {rest.map((t) => (
            <li key={t.id}>
              <Quote testimonial={t} />
            </li>
          ))}
        </Box>
        <Box
          component='p'
          sx={{
            m: 0,
            pt: 2.5,
            borderTop: `1px solid ${HAIRLINE}`,
            fontSize: '0.8125rem',
            lineHeight: 1.6,
            color: SLATE_MUTED,
          }}
        >
          Each agent&apos;s own experience, not a typical result. Yours will
          depend on your states, products and follow-up.{' '}
          <Box
            component='a'
            href='#results'
            sx={{
              color: ACCENT,
              textDecoration: 'underline',
              textUnderlineOffset: '3px',
            }}
          >
            See the averages
          </Box>
        </Box>
      </Section>
    </Box>
  );
}
