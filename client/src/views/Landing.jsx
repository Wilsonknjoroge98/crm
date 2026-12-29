// Landing.jsx
// Public marketing page at "/". Logged-in agents are sent on to /business.
// Design System v2.0: flat surfaces (no shadows or gradients), 1px hairlines,
// 999px capsules, 8px cards, 4px inputs and keys, a serif title face, Inter
// for UI, JetBrains Mono for phone numbers and dollar figures.
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, Navigate } from 'react-router-dom';
import Box from '@mui/material/Box';
import LeadJourney from './landing/LeadJourney';
import AccessRequestDialog from './landing/AccessRequestDialog';
import LeadRules from './landing/LeadRules';
import HeroConversation from './landing/HeroConversation';
import ResultsSection from './landing/ResultsSection';
import Testimonials from './landing/testimonials/Testimonials';
import {
  WEBSITE_LEAD,
  formatUsd,
  leadsPerSale,
  oneIn,
} from './landing/results';
// Every colour comes from the app theme, by way of landing/tokens.js.
import {
  ACCENT,
  HAIRLINE,
  HAIRLINE_STRONG,
  INK,
  INK_BODY,
  INK_MUTED,
  INK_RULE,
  NEUTRAL,
  ON_INK,
  SLATE_BODY,
  SLATE_MUTED,
  SLATE_NAVY,
  SLATE_REFERENCE,
  WHITE,
} from './landing/tokens';

const SERIF = '"Libre Baskerville", Georgia, serif';
const SANS = '"Inter", -apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

const BRAND = 'FEX Digital';

// Lead access isn't self-serve: the email capture opens a request form, and
// an admin approves each request in the CRM.
const CTA_LABEL = 'Get access';
const CAPTURE_ID = 'get-started';

const CARD = '8px';
const KEY = '4px';

// Hero logo strip. Drop official logo files at these paths; until a file
// exists, the name renders as a plain wordmark in the same muted slate.
const STACK = [
  { name: 'HighLevel', src: '/integrations/gohighlevel.svg' },
  { name: 'Ringy', src: '/integrations/ringy.svg' },
  { name: 'Sendblue', src: '/integrations/sendblue.svg' },
];

// The email box that starts an access request: submitting it opens the
// request dialog with the email filled in. It sits in the hero (with `id`,
// so in-page links can jump to it) and again in the footer.
function CaptureForm({ id, sx }) {
  const [email, setEmail] = useState('');

  const [open, setOpen] = useState(false);

  // The email is step one; the dialog asks for the rest and sends it.
  const onSubmit = (e) => {
    e.preventDefault();
    setOpen(true);
  };

  return (
    <>
      <Box
        component='form'
        id={id}
        onSubmit={onSubmit}
        sx={{
          width: '100%',
          maxWidth: 520,
          mx: { xs: 'auto', md: 0 },
          mb: 2.5,
          ...sx,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: 'stretch',
            bgcolor: WHITE,
            border: `1px solid ${HAIRLINE_STRONG}`,
            borderRadius: CARD,
            height: { sm: 52 },
            p: '4px',
            gap: '4px',
            transition: 'border-color 0.15s',
            '&:focus-within': { borderColor: ACCENT },
          }}
        >
          <Box
            component='label'
            sx={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              px: 1.5,
              py: { xs: 1, sm: 0 },
            }}
          >
            <Box
              component='svg'
              viewBox='0 0 24 24'
              aria-hidden='true'
              sx={{
                width: 18,
                height: 18,
                mr: 1.25,
                flexShrink: 0,
                fill: 'none',
                stroke: SLATE_MUTED,
                strokeWidth: 2,
              }}
            >
              <path d='M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z' />
              <polyline points='22,6 12,13 2,6' />
            </Box>
            <Box
              component='input'
              type='email'
              required
              aria-label='Your email'
              placeholder='Your email'
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              sx={{
                width: '100%',
                border: 'none',
                outline: 'none',
                bgcolor: 'transparent',
                fontFamily: SANS,
                fontSize: '0.95rem',
                color: INK,
                '&::placeholder': { color: SLATE_MUTED, opacity: 1 },
              }}
            />
          </Box>
          <Box
            component='button'
            type='submit'
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 1,
              border: `1px solid ${INK}`,
              bgcolor: INK,
              color: WHITE,
              fontFamily: SANS,
              fontSize: '0.875rem',
              fontWeight: 700,
              px: 2.5,
              py: { xs: 1.5, sm: 0 },
              height: { sm: '100%' },
              borderRadius: KEY,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'background-color 0.15s',
              '&:hover': { bgcolor: SLATE_NAVY, borderColor: SLATE_NAVY },
              '&:focus-visible': {
                outline: `2px solid ${INK}`,
                outlineOffset: 2,
              },
            }}
          >
            {CTA_LABEL}
            <Box
              component='svg'
              viewBox='0 0 24 24'
              aria-hidden='true'
              sx={{
                width: 14,
                height: 14,
                fill: 'none',
                stroke: WHITE,
                strokeWidth: 2.5,
              }}
            >
              <polyline points='9 18 15 12 9 6' />
            </Box>
          </Box>
        </Box>
      </Box>
      {/* Outside the form above: the dialog has a form of its own. */}
      <AccessRequestDialog
        open={open}
        email={email}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

function StackLogo({ name, src }) {
  const [failed, setFailed] = useState(!src);
  const tone = {
    color: SLATE_MUTED,
    transition: 'color 0.15s, filter 0.15s',
    '&:hover': { color: INK },
  };
  if (failed) {
    return (
      <Box
        component='span'
        sx={{
          ...tone,
          fontSize: '0.875rem',
          fontWeight: 700,
          lineHeight: '19px',
        }}
      >
        {name}
      </Box>
    );
  }
  return (
    <Box
      component='img'
      src={src}
      alt={name}
      onError={() => setFailed(true)}
      sx={{
        ...tone,
        height: 19,
        width: 'auto',
        display: 'block',
        // Small enough that all three logos share one row on a 320px phone.
        '@media (max-width: 359px)': { height: 16 },
        filter: 'grayscale(1) opacity(0.75)',
        '&:hover': { filter: 'grayscale(1) brightness(0.3)' },
      }}
    />
  );
}

// "Delivered to your CRM and phone": the CRMs and dialers leads land in.
function StackBar() {
  return (
    <Box sx={{ mb: 3 }}>
      <Box
        sx={{
          fontFamily: MONO,
          fontSize: '0.65rem',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: SLATE_REFERENCE,
          mb: 1,
        }}
      >
        Delivered to your CRM and phone
      </Box>
      <Box
        component='ul'
        sx={{
          listStyle: 'none',
          m: 0,
          p: 0,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: { xs: 'center', md: 'flex-start' },
          alignItems: 'center',
          columnGap: { xs: 2, sm: 3 },
          rowGap: 1.5,
        }}
      >
        {STACK.map((item) => (
          <Box component='li' key={item.name}>
            <StackLogo {...item} />
          </Box>
        ))}
      </Box>
    </Box>
  );
}

// The hero's one number, sized for a single producer: how many Website
// leads it takes to make a sale, and what that sale costs in leads. The
// figures come from landing/results.js, the same module the results table
// reads, so the two can't drift. (The all-time total lives in the results
// footnote, not here.)
function HeroMetric() {
  return (
    <Box
      sx={{
        width: '100%',
        maxWidth: 520,
        pt: 2.5,
        borderTop: `1px solid ${HAIRLINE}`,
      }}
    >
      <Box
        component='p'
        sx={{
          m: 0,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          justifyContent: { xs: 'center', md: 'flex-start' },
          columnGap: 1.25,
          rowGap: 0.25,
          color: INK,
        }}
      >
        <Box
          component='strong'
          sx={{
            fontFamily: MONO,
            fontWeight: 700,
            fontSize: { xs: '1.75rem', md: '2rem' },
            lineHeight: 1.1,
            letterSpacing: '-1px',
            // Mono spaces are wide; pull the three parts together.
            wordSpacing: '-0.3em',
            whiteSpace: 'nowrap',
          }}
        >
          {oneIn(WEBSITE_LEAD.closeRate)}
        </Box>{' '}
        <Box
          component='span'
          sx={{ fontSize: { xs: '1rem', md: '1.0625rem' }, fontWeight: 600 }}
        >
          Website leads becomes a sale.
        </Box>
      </Box>
      <Box
        component='p'
        sx={{
          m: 0,
          mt: 0.75,
          fontSize: '0.875rem',
          lineHeight: 1.6,
          color: SLATE_MUTED,
          '& strong': { fontFamily: MONO, fontWeight: 600, color: SLATE_BODY },
        }}
      >
        {/* The agent's own math: price, leads per sale, what a sale pays. */}
        <strong>{formatUsd(WEBSITE_LEAD.price)}</strong> a lead · about{' '}
        <strong>{leadsPerSale(WEBSITE_LEAD.closeRate)}</strong> leads per sale ·
        each sale averages <strong>{formatUsd(WEBSITE_LEAD.avgPremium)}</strong>{' '}
        a year{' '}
        <Box
          component='a'
          href='#results'
          sx={{
            ml: 0.5,
            color: ACCENT,
            fontWeight: 600,
            textDecoration: 'none',
            whiteSpace: 'nowrap',
            '&:hover': { textDecoration: 'underline' },
          }}
        >
          See results →
        </Box>
      </Box>
    </Box>
  );
}

function Header() {
  return (
    <Box
      component='header'
      sx={{
        position: 'sticky',
        top: 0,
        zIndex: 10,
        bgcolor: WHITE,
        borderBottom: `1px solid ${HAIRLINE}`,
      }}
    >
      <Box
        sx={{
          maxWidth: 1200,
          mx: 'auto',
          px: { xs: 2, sm: 3 },
          height: 64,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Box
          component={RouterLink}
          to='/'
          aria-label={`${BRAND} home`}
          sx={{ display: 'flex', alignItems: 'center' }}
        >
          <Box
            component='img'
            src='/fexdigital-logo-blue.svg'
            alt={BRAND}
            sx={{ height: 30, display: 'block' }}
          />
        </Box>

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: { xs: 1, sm: 1.5 },
          }}
        >
          <Box
            component={RouterLink}
            to='/login'
            sx={{
              fontFamily: SANS,
              fontSize: '0.875rem',
              fontWeight: 600,
              color: INK,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
              px: 1.5,
              py: 1,
              borderRadius: KEY,
              transition: 'background-color 0.15s',
              '&:hover': { bgcolor: NEUTRAL },
            }}
          >
            Sign In
          </Box>
          <Box
            component='a'
            href={`#${CAPTURE_ID}`}
            onClick={focusCapture}
            sx={{
              fontFamily: SANS,
              fontSize: '0.8125rem',
              fontWeight: 700,
              color: WHITE,
              textDecoration: 'none',
              bgcolor: INK,
              border: `1px solid ${INK}`,
              px: 2,
              py: 1,
              borderRadius: KEY,
              whiteSpace: 'nowrap',
              transition: 'background-color 0.15s',
              '&:hover': { bgcolor: SLATE_NAVY, borderColor: SLATE_NAVY },
            }}
          >
            {CTA_LABEL}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

// Land the cursor in the hero email box after an in-page jump to it.
function focusCapture() {
  setTimeout(
    () => document.querySelector(`#${CAPTURE_ID} input`)?.focus(),
    300,
  );
}

// Footer link columns. Every entry is a real route or an in-page section.
// The footer's own email box is the "Get access" path, so it isn't a link.
const FOOTER_COLUMNS = [
  {
    label: '01 / Leads',
    links: [
      { text: 'How it works', href: '#how-it-works' },
      { text: 'Fresh leads', href: '#fresh-leads' },
      { text: 'Aged leads', href: '#aged-leads' },
      { text: 'Lead rules', href: '#rules' },
    ],
  },
  {
    label: '02 / Agents',
    links: [
      { text: 'What agents say', href: '#testimonials' },
      { text: 'Sign in', to: '/login' },
      { text: 'Forgot password', to: '/forgot-password' },
    ],
  },
  {
    label: '03 / Legal',
    links: [
      { text: 'Terms of service', to: '/terms-of-service' },
      { text: 'Privacy policy', to: '/privacy-policy' },
    ],
  },
];

const footerLinkSx = {
  color: INK_BODY,
  textDecoration: 'none',
  textUnderlineOffset: '3px',
  '&:hover': { color: ON_INK, textDecoration: 'underline' },
};

// A route link or an in-page jump, styled the same.
function FooterLink({ text, to, href }) {
  return to ? (
    <Box component={RouterLink} to={to} sx={footerLinkSx}>
      {text}
    </Box>
  ) : (
    <Box component='a' href={href} sx={footerLinkSx}>
      {text}
    </Box>
  );
}

// The page's last word, as one ink footer: the access request leads, the
// link columns share its grid, and the logo signs off in quiet monochrome.
// (It replaces a separate closing band, which read as a second footer.)
function Footer() {
  return (
    <Box component='footer' sx={{ bgcolor: INK, color: ON_INK }}>
      {/* Same 1200 column as the hero: 1248 including the side padding. */}
      <Box
        sx={{
          boxSizing: 'border-box',
          maxWidth: 1248,
          mx: 'auto',
          px: { xs: 2, sm: 3 },
          pt: { xs: 7, md: 10 },
          pb: 3,
        }}
      >
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr) minmax(0, 1fr)',
              md: 'minmax(0, 1.8fr) repeat(3, minmax(0, 1fr))',
            },
            columnGap: { xs: 3, md: 4 },
            rowGap: { xs: 5, md: 4 },
          }}
        >
          <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' }, pr: { md: 4 } }}>
            <Box
              component='h2'
              sx={{
                m: 0,
                mb: 1,
                fontFamily: SERIF,
                fontWeight: 700,
                fontSize: { xs: '1.625rem', md: '2.25rem' },
                lineHeight: 1.2,
                color: ON_INK,
              }}
            >
              <Box component='span' sx={{ display: { md: 'block' } }}>
                Real Intent.
              </Box>{' '}
              Real Results.
            </Box>
            <Box
              component='p'
              sx={{
                m: 0,
                mb: 3,
                fontSize: '1rem',
                lineHeight: 1.6,
                color: INK_MUTED,
              }}
            >
              Tell us where you&apos;re licensed, and we will email you an
              invite.
            </Box>
            <CaptureForm sx={{ mx: 0, mb: 0, maxWidth: 460 }} />
          </Box>

          {FOOTER_COLUMNS.map((column) => (
            <Box component='nav' key={column.label} aria-label={column.label}>
              <Box
                sx={{
                  fontFamily: MONO,
                  fontSize: '0.6875rem',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  color: INK_MUTED,
                  pb: 1.5,
                  mb: 2,
                  borderBottom: `1px solid ${INK_RULE}`,
                }}
              >
                {column.label}
              </Box>
              <Box
                component='ul'
                sx={{
                  listStyle: 'none',
                  m: 0,
                  p: 0,
                  display: 'grid',
                  gap: 1.25,
                  fontSize: '0.9375rem',
                }}
              >
                {column.links.map((link) => (
                  <li key={link.text}>
                    <FooterLink {...link} />
                  </li>
                ))}
              </Box>
            </Box>
          ))}
        </Box>

        {/* The sign-off: the white logo, sunk into the ink so it reads as
            a watermark rather than a second headline. */}
        <Box
          component='img'
          src='/fexdigital-logo-white.svg'
          alt={BRAND}
          width={565}
          height={155}
          sx={{
            display: 'block',
            width: '100%',
            height: 'auto',
            opacity: 0.12,
            mt: { xs: 7, md: 10 },
            mb: { xs: 4, md: 5 },
          }}
        />

        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
            pt: 2.5,
            borderTop: `1px solid ${INK_RULE}`,
            fontFamily: MONO,
            fontSize: '0.75rem',
            color: INK_MUTED,
          }}
        >
          <span>© {new Date().getFullYear()} Final Expense Digital, LLC</span>
          {/* Browsers scroll to the top for "#top" without a target. */}
          <Box
            component='a'
            href='#top'
            sx={{
              color: INK_MUTED,
              textDecoration: 'none',
              '&:hover': { color: ON_INK },
            }}
          >
            Back to top ↑
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

export default function Landing() {
  const { isAuthenticated } = useSelector((state) => state.user);

  // Arriving at /#get-started (the login page's "Request access" link): the
  // page loads lazily, after the browser has given up on the hash, so go to
  // the email box ourselves.
  useEffect(() => {
    if (window.location.hash !== `#${CAPTURE_ID}`) return;
    document.getElementById(CAPTURE_ID)?.scrollIntoView({ block: 'center' });
    focusCapture();
  }, []);

  // Supabase password-recovery links can land on the site root.
  if (window.location.hash.includes('type=recovery')) {
    return <Navigate to='/reset-password' replace />;
  }
  if (isAuthenticated) return <Navigate to='/business' replace />;

  return (
    <Box
      sx={{
        width: '100%',
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: WHITE,
        color: INK,
        fontFamily: SANS,
        // Flat architecture: nothing on this page casts a shadow.
        '& *': { boxShadow: 'none', textShadow: 'none' },
        // In-page links (#results, #get-started) clear the sticky header.
        '& [id]': { scrollMarginTop: '72px' },
      }}
    >
      <Header />

      <Box
        component='main'
        sx={{
          width: '100%',
          boxSizing: 'border-box',
          // 1200 content column plus the side padding (2 x 24).
          maxWidth: 1248,
          mx: 'auto',
          px: { xs: 2, sm: 3 },
          pt: { xs: 5, md: 8 },
          pb: { xs: 4, md: 3 },
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            md: 'minmax(0, 1.1fr) minmax(0, 0.9fr)',
          },
          alignItems: 'center',
          gap: { xs: 5, md: 6 },
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: { xs: 'center', md: 'flex-start' },
            textAlign: { xs: 'center', md: 'left' },
            pb: { md: 4 },
          }}
        >
          <Box
            component='h1'
            sx={{
              m: 0,
              mb: 2.5,
              fontFamily: SERIF,
              fontWeight: 700,
              fontSize: { xs: '2.5rem', sm: '3.25rem', md: '4rem' },
              lineHeight: 1.08,
              letterSpacing: { xs: '-0.5px', md: '-1.5px' },
              color: INK,
            }}
          >
            <Box component='span' sx={{ display: { md: 'block' } }}>
              Know more.
            </Box>{' '}
            Before you call.
          </Box>

          <Box
            component='p'
            sx={{
              m: 0,
              mb: 4,
              maxWidth: 600,
              fontSize: { xs: '1rem', md: '1.125rem' },
              lineHeight: 1.6,
              color: SLATE_BODY,
            }}
          >
            {/* One sentence per line on desktop: who the lead is, then what
                we do for you. */}
            <Box component='span' sx={{ display: { md: 'block' } }}>
              Life insurance shoppers we&apos;ve already quoted.
            </Box>{' '}
            We alert you the moment they ask, come back or call.
          </Box>

          <CaptureForm id={CAPTURE_ID} />
          <StackBar />
          <HeroMetric />
        </Box>

        <HeroConversation />
      </Box>

      {/* Four chapters: how it works, the results (fresh and aged in one
          table), agents in their own words, then the rules that cover both. */}
      <LeadJourney />
      <ResultsSection />
      <Testimonials />
      <LeadRules />

      <Footer />
    </Box>
  );
}
