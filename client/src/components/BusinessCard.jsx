import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Chip,
  Grid,
  IconButton,
  Link,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import CheckIcon from '@mui/icons-material/Check';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import {
  Phone,
  ChatCircle,
  CalendarBlank,
  SealCheck,
  FilePlus,
  Article,
  CaretRight,
  Star,
  Receipt,
} from '@phosphor-icons/react';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import dayjs from 'dayjs';
import { useMutation } from '@tanstack/react-query';
import { enqueueSnackbar } from 'notistack';
import { saveBusinessNotes } from '../utils/query';
import { SEGMENT_CHIPS, SNACKBAR_SUCCESS_OPTIONS } from '../utils/constants';
import { formatLocalTime } from '../utils/stateTimezones';
import { toE164 } from '../utils/helpers';
import { brandLabel, isHouseLead } from '../utils/brands';

const SANS = '"Inter", sans-serif';
const MONO = '"JetBrains Mono", monospace';
const NOTES_DEBOUNCE_MS = 800;

// Call/Text/Appointment aren't built yet, so they stay disabled placeholders
// that route into the "notify me" signup. Mark Sold already has a real flow
// (CreateClientDialog), so it's wired up separately
// below instead of joining this list.
// Policy reference row in the Actions column (see BusinessCard below).
const POLICY_ROW_SX = {
  width: '100%',
  justifyContent: 'flex-start',
  gap: 1,
  px: 1.25,
  py: 0.75,
  borderRadius: 1.5,
  bgcolor: '#FFFFFF',
  border: '1px solid #D1D5DB',
  boxShadow: 'none',
  transition: 'all 0.15s ease',
  '& .caret': { color: 'text.disabled', transition: 'all 0.15s ease' },
  '&:hover': {
    bgcolor: 'secondary.light',
    borderColor: 'secondary.main',
    '& .caret': { color: 'secondary.main', transform: 'translateX(2px)' },
  },
};

const QUICK_ACTIONS = [
  ['Call', Phone],
  ['Text', ChatCircle],
  ['Appointment', CalendarBlank],
];

// Phosphor Light for the action column: heavier than the SidePanel's Thin
// so the icons hold up at 16px inside buttons on a white card.
const ACTION_ICON = { size: 16, weight: 'light' };

// Matches the live Text button: white, grey border, flat. Neutral so
// it sits quietly on the green sold card.
const NEUTRAL_ACTION_SX = {
  justifyContent: 'flex-start',
  textTransform: 'none',
  bgcolor: '#FFFFFF',
  color: 'text.primary',
  borderColor: '#D1D5DB',
  boxShadow: 'none',
  '&:hover': { bgcolor: '#F9FAFB', borderColor: '#9CA3AF' },
};

// Sale amount comes from clients.monthly_premium, the sale value captured
// at close, annualised the same way Total Closed and the leaderboards do
// (a flat monthly figure × 12) — not from the policies rollup, which can
// lag or disagree with what was actually recorded on the sale.
const annualizedSaleAmount = (monthlyPremium) => {
  const monthly = Number(monthlyPremium);
  return monthly > 0 ? monthly * 12 : null;
};

// Display-only: older rows may still carry the "GetSeniorQuotes.com" vendor
// name, but the card's source heading is narrow, so use the short brand.
const formatVendorName = (value) =>
  value === 'GetSeniorQuotes.com' ? 'GSQ' : value;

// The sale type chip (how the lead was sold, from leads.gsq_segment). The
// chip is the app's status chip, like the SALE / LEAD chip and the
// marketplace's lead type badges: theme chip typography, a palette tint and
// a hairline border. Colors live with SEGMENT_CHIPS so the toolbar's Lead Age
// filter matches.
const SegmentChip = ({ segment }) => {
  const { label, description, bgcolor, color } =
    SEGMENT_CHIPS[segment] || SEGMENT_CHIPS.fresh;
  return (
    <Tooltip title={description}>
      <Chip
        label={label}
        size='small'
        sx={{
          bgcolor,
          color,
          border: '1px solid',
          borderColor: 'divider',
          textTransform: 'uppercase',
          // Sits in a heading row, so it's kept to the row's height.
          height: 18,
          fontSize: '0.625rem',
          fontWeight: 700,
          flexShrink: 0,
        }}
      />
    </Tooltip>
  );
};

// Where the lead came from, as column 1's heading: the slot every other
// column uses for its heading, so it lines up with NOTES, LEAD INFO and the
// rest and is the first thing read, before the name. House leads read
// brand then channel (GSQ Website, GSQ Instant Form, Keyley Website), the
// brand in ink so GSQ and Keyley tell apart at a glance. A sale type chip
// follows only for marketplace purchases (Banked, Aged): fresh delivery is
// the norm, and those are the exceptions (final sale, aged not exclusive).
// Outside vendors show their name.
const SourceHeading = ({ person, isInstantForm }) => {
  const isHouse = isHouseLead(person);
  const vendor = isHouse ? null : formatVendorName(person.lead_vendor_name);
  const segment = person.gsq_segment;
  const showSegment = isHouse && SEGMENT_CHIPS[segment] && segment !== 'fresh';
  return (
    <Stack
      direction='row'
      alignItems='center'
      spacing={0.75}
      sx={{ mb: 0.75, minHeight: 20, minWidth: 0 }}
    >
      <Typography
        variant='caption'
        noWrap
        sx={{
          fontFamily: SANS,
          fontWeight: 700,
          letterSpacing: '0.5px',
          textTransform: 'uppercase',
          color: 'text.secondary',
          minWidth: 0,
        }}
      >
        {isHouse ? (
          <>
            <Box component='span' sx={{ color: 'text.primary' }}>
              {brandLabel(person.brand)}
            </Box>{' '}
            {isInstantForm ? 'Instant Form' : 'Website'}
          </>
        ) : (
          vendor
        )}
      </Typography>
      {showSegment && <SegmentChip segment={segment} />}
    </Stack>
  );
};

// How gsq gave a lead no paying agent could take (leads.overflow_type).
const OVERFLOW_NOTES = {
  review: {
    Icon: Star,
    text: 'Earned from a Google review',
    tooltip:
      "Review lead: free, earned from a client's Google review, not the agent's paid balance",
  },
  postpaid: {
    Icon: Receipt,
    text: 'Postpaid, billed weekly',
    tooltip:
      "Postpaid lead: an overflow lead billed weekly, not taken from the agent's paid balance",
  },
};

// A lead given from the agent's overflow leads, not their paid balance. Written as an editorial
// aside under the name, in the theme's heading serif set italic, so it reads
// as provenance and leaves the source heading's sale type chip (Banked, Aged)
// the only badge in the card. Always one line: a narrow column truncates it
// with an ellipsis, and the tooltip carries the whole meaning.
const OverflowLeadNote = ({ note: { Icon, text, tooltip } }) => (
  <Tooltip title={tooltip}>
    <Stack
      direction='row'
      spacing={0.5}
      alignItems='center'
      sx={{
        alignSelf: 'flex-start',
        maxWidth: '100%',
        minWidth: 0,
        pl: 0.25,
        color: 'text.secondary',
      }}
    >
      <Icon size={12} weight='fill' aria-hidden style={{ flexShrink: 0 }} />
      <Typography
        variant='caption'
        noWrap
        sx={{
          fontFamily: '"Libre Baskerville", serif',
          fontStyle: 'italic',
          lineHeight: 1.4,
          minWidth: 0,
        }}
      >
        {text}
      </Typography>
    </Stack>
  </Tooltip>
);

const formatPhone = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 10) return value || '';
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
};

// dayjs parses a bare YYYY-MM-DD as a local date; new Date() would read it
// as UTC midnight and render the previous day in US time zones.
const formatDate = (value) => {
  if (!value) return null;
  const date = dayjs(value);
  return date.isValid() ? date.format('M/D/YYYY') : null;
};

const formatCurrency = (value, fractionDigits = 2) =>
  Number(value || 0).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });

const computeAge = (dateOfBirth) => {
  if (!dateOfBirth) return null;
  const dob = dayjs(dateOfBirth);
  if (!dob.isValid()) return null;
  return dayjs().diff(dob, 'year');
};

const formatBuild = ({
  height_feet: feet,
  height_inches: inches,
  weight_lbs: pounds,
}) => {
  const heightInches = (Number(feet) || 0) * 12 + (Number(inches) || 0);
  const weight = Number(pounds) || 0;
  if (heightInches <= 0 || weight <= 0) return null;
  const bmi = ((weight / (heightInches * heightInches)) * 703).toFixed(1);
  const feetPart = Math.floor(heightInches / 12);
  const inchPart = heightInches % 12;
  return `${feetPart}'${inchPart}" · ${weight} lbs (${bmi})`;
};

const formatBool = (value) =>
  value === true ? 'Yes' : value === false ? 'No' : '—';

// A lead's refund stage, shown as a quiet status line under the name: a
// colored dot and sentence-case text, not a filled chip, so it informs
// without outweighing the name or squeezing it onto more lines. Requesting
// a refund stays an action in Lead Info under Verified. Every outcome is
// terminal: a denied refund can't be re-requested (its reason shows on
// hover).
const REFUND_STATUS_LABELS = {
  requested: 'Refund pending',
  approved: 'Refunded',
  denied: 'Refund denied',
};
// approved is plum (theme palette.refunded), not green, so Refunded does
// not read as fresh, sold or verified
const REFUND_STATUS_COLOR = {
  requested: 'warning',
  approved: 'refunded',
  denied: 'error',
};

const RefundStatus = ({ label, color, reason }) => (
  <Tooltip title={reason ? `Reason: ${reason}` : ''}>
    <Stack
      direction='row'
      spacing={0.75}
      alignItems='center'
      sx={{ alignSelf: 'flex-start', pl: 0.25 }}
    >
      <Box
        sx={{
          width: 7,
          height: 7,
          borderRadius: '50%',
          bgcolor: `${color}.main`,
          flexShrink: 0,
        }}
      />
      <Typography
        variant='caption'
        sx={{ fontFamily: SANS, fontWeight: 600, color: `${color}.dark` }}
      >
        {label}
      </Typography>
    </Stack>
  </Tooltip>
);

// Some funnel submissions send the literal string "None" for an unmade
// selection instead of leaving the field blank — treat it as no value.
const cleanSelection = (value) =>
  value && String(value).trim().toLowerCase() !== 'none' ? value : null;

// The funnel's health-tier codes: PP/P are the better tiers, RP/R the
// lower ones.
const HEALTH_CLASS_LABELS = {
  PP: 'Excellent',
  P: 'Great',
  RP: 'Good',
  R: 'Fair',
};

const healthClassLabel = (code) =>
  code ? `${HEALTH_CLASS_LABELS[code] || code} (${code})` : null;

// The funnel sends a few free-text fields (availability, beneficiary) as
// lowercase from closed dropdown options, unlike name/email/etc. which carry
// whatever casing the person typed. Title-cased for display only — the
// stored value is untouched, so this also fixes historical rows.
const titleCase = (value) =>
  typeof value === 'string' && value
    ? value.replace(/\w\S*/g, (word) => word[0].toUpperCase() + word.slice(1))
    : value;

// meta question keys look like "what_is_your_age?", make them readable for the card
const formQuestionLabel = (key) => {
  const words = key.replace(/\?$/, '').replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// Every closed-option answer, whether from the funnel (availability,
// beneficiary, why) or a Meta form (raw_fields), arrives as a snake_case
// token like "_final_expenses" or "$25_to_$50k". One formatter so they all
// read the same on the card: underscores to spaces, "None" treated as
// unanswered, sentence case. Display only — the stored value is untouched.
const formatAnswer = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text || text.toLowerCase() === 'none') return null;
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// Canonical raw_fields keys written by the crm's inbound handler, which
// folds each form's own question wording (want/need, coverage-for/why, …)
// into these. They fill a standard row (when the typed column is empty)
// instead of appearing as their own question, so an instant form lead reads
// like a funnel lead. Anything not listed is a question we haven't mapped
// yet and renders generically below, with its label truncated. Urgency stays
// mapped only so it's kept off the card rather than shown as a raw question.
const FORM_AGE_KEY = 'age';
const FORM_COVERAGE_KEY = 'coverage';
const FORM_URGENCY_KEY = 'urgency';
const MAPPED_FORM_KEYS = new Set([
  FORM_AGE_KEY,
  FORM_COVERAGE_KEY,
  FORM_URGENCY_KEY,
]);

// Unmapped Meta questions can be a full sentence (or a paragraph); keep
// the bullet on one line and let the tooltip carry the whole question.
const MAX_QUESTION_LABEL = 36;
const truncateLabel = (text) =>
  text.length > MAX_QUESTION_LABEL
    ? `${text.slice(0, MAX_QUESTION_LABEL - 1).trimEnd()}…`
    : text;

const hasValue = (value) =>
  value !== null && value !== undefined && value !== '';

// Mirrors the drawer's premiumLabel: a single amount, or a min/max range,
// whichever the funnel captured.
const premiumLabel = (person) => {
  if (person.premium !== null && person.premium !== undefined) {
    return formatCurrency(person.premium, 0);
  }
  if (person.premium_min != null && person.premium_max != null) {
    return `${formatCurrency(person.premium_min, 0)} – ${formatCurrency(
      person.premium_max,
      0,
    )}`;
  }
  // Open-ended bucket (e.g. GSQ's "100+"): a floor with no known ceiling.
  if (person.premium_min != null) {
    return `${formatCurrency(person.premium_min, 0)}+`;
  }
  return null;
};

// Collapsed Funnel Data shows this many rows regardless of how many the
// lead answered, so cards don't vary in height on first load.
const COLLAPSED_FUNNEL_ROWS = 7;

// Funnel Data rows in priority order (most useful to the agent first). The
// card shows the answered rows
// first and keeps the rest behind "Show more", so what the lead actually
// told us is never pushed down by a column of dashes.
const buildFunnelRows = (person) => {
  const form = person.raw_fields ?? {};
  const smoker =
    person.smoker === true ? 'Yes' : person.smoker === false ? 'No' : null;
  return [
    { label: 'Availability', value: formatAnswer(person.availability) },
    { label: 'Reason', value: formatAnswer(person.why) },
    { label: 'Monthly budget', value: premiumLabel(person) },
    {
      label: 'Age',
      value:
        computeAge(person.date_of_birth) ?? formatAnswer(form[FORM_AGE_KEY]),
    },
    { label: 'Sex', value: formatAnswer(person.sex) },
    { label: 'Health class', value: healthClassLabel(person.health_class) },
    { label: 'Smoker', value: smoker },
    { label: 'BMI', value: formatBuild(person) },
    {
      label: 'Face amount',
      value: person.face_amount
        ? formatCurrency(person.face_amount, 0)
        : formatAnswer(form[FORM_COVERAGE_KEY]),
    },
    { label: 'Plan', value: cleanSelection(person.selected_plan) },
    { label: 'Carrier', value: cleanSelection(person.selected_carrier) },
    { label: 'Beneficiary', value: formatAnswer(person.beneficiary) },
    ...Object.entries(form)
      .filter(([key]) => !MAPPED_FORM_KEYS.has(key))
      .map(([key, answer]) => {
        const question = formQuestionLabel(key);
        return {
          label: truncateLabel(question),
          title: question,
          value: formatAnswer(answer),
        };
      }),
  ];
};

const yesNo = (value) =>
  value === true ? 'Yes' : value === false ? 'No' : null;

const money = (value) =>
  value === null || value === undefined ? null : formatCurrency(value, 0);

// Keyley's Website Data: the mortgage answers first (what the agent quotes
// from), then the person. The balance notes when the lead corrected the
// county-record estimate; the owner row says whether their name is on the
// deed. The property address shows with the contact details.
const buildMortgageRows = (person) => {
  const owners = (person.record_owners || []).join(', ');
  const ownerMatch = yesNo(person.owner_name_match);
  return [
    {
      label: 'Coverage',
      value: person.face_amount ? formatCurrency(person.face_amount, 0) : null,
    },
    {
      label: 'Term',
      value: person.term_years ? `${person.term_years} years` : null,
    },
    { label: 'Monthly quote', value: premiumLabel(person) },
    {
      label: 'Mortgage balance',
      value:
        money(person.mortgage_balance) &&
        `${money(person.mortgage_balance)}${
          person.mortgage_balance_adjusted ? " (lead's number)" : ''
        }`,
    },
    {
      label: 'Years left',
      value:
        person.mortgage_years_left != null
          ? String(person.mortgage_years_left)
          : null,
    },
    { label: 'Protecting', value: person.beneficiary || null },
    { label: 'Homeowner', value: yesNo(person.homeowner) },
    {
      label: 'Age',
      value: computeAge(person.date_of_birth),
    },
    { label: 'Sex', value: formatAnswer(person.sex) },
    {
      label: 'Smoker',
      value: yesNo(person.smoker),
    },
    { label: 'Home value', value: money(person.home_value) },
    { label: 'Equity', value: money(person.home_equity) },
    {
      label: 'Value confidence',
      value:
        person.home_value_confidence != null
          ? `${person.home_value_confidence}/100`
          : null,
    },
    {
      label: 'Name on deed',
      title: owners ? `Record owners: ${owners}` : undefined,
      value: ownerMatch,
    },
    { label: 'Record owners', value: owners || null },
  ];
};

const copyToClipboard = async (label, value) => {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(String(value));
    enqueueSnackbar(`${label} copied`, SNACKBAR_SUCCESS_OPTIONS);
  } catch {
    // Clipboard access denied (e.g. non-secure context); nothing to surface.
  }
};

const ColumnHeading = ({ children, right }) => (
  <Stack
    direction='row'
    justifyContent='space-between'
    alignItems='center'
    sx={{ mb: 0.75, minHeight: 20 }}
  >
    <Typography
      variant='caption'
      sx={{
        fontFamily: SANS,
        fontWeight: 700,
        letterSpacing: '0.5px',
        textTransform: 'uppercase',
        color: 'text.secondary',
      }}
    >
      {children}
    </Typography>
    {right}
  </Stack>
);

const Bullet = ({ children }) => (
  <Typography
    variant='caption'
    component='li'
    sx={{
      color: 'text.primary',
      lineHeight: 1.7,
      listStyle: 'disc',
      overflowWrap: 'anywhere',
    }}
  >
    {children}
  </Typography>
);

const LabeledValue = ({ label, value, mono }) => (
  <Typography
    variant='caption'
    sx={{ display: 'block', lineHeight: 1.8, overflowWrap: 'anywhere' }}
  >
    <Box component='span' sx={{ color: 'text.secondary' }}>
      {label}:{' '}
    </Box>
    <Box
      component='span'
      sx={{ fontWeight: 600, fontFamily: mono ? MONO : 'inherit' }}
    >
      {value ?? '—'}
    </Box>
  </Typography>
);

// One caption-sized line, at the line height of the real text it stands in
// for, so the skeleton rows stack to the card's own height.
const SkeletonLine = ({ width, lineHeight = 1.8 }) => (
  <Typography
    variant='caption'
    component='div'
    sx={{ display: 'block', lineHeight }}
  >
    <Skeleton variant='text' width={width} />
  </Typography>
);

// A row whose height is set by a control (checkbox, chip, copy button), not
// by its text.
const SkeletonControlRow = ({ width, height = 24 }) => (
  <Box sx={{ height, display: 'flex', alignItems: 'center' }}>
    <Skeleton variant='rounded' width={width} height={height - 6} />
  </Box>
);

// BusinessCard's loading stand-in: the same Paper, grid and columns, each
// filled at the size of what loads into it, so the page doesn't shift when
// the records arrive.
export const BusinessCardSkeleton = () => (
  <Paper
    variant='outlined'
    sx={{ p: 2, borderRadius: 2, borderColor: '#E0E0E0', bgcolor: '#FFFFFF' }}
  >
    <Grid container columns={20} spacing={2}>
      <Grid size={{ xs: 20, md: 4 }}>
        <ColumnHeading>
          <Skeleton variant='text' width={90} />
        </ColumnHeading>
        <Stack spacing={0.25}>
          <SkeletonControlRow width='75%' />
          <SkeletonControlRow width='55%' />
          <SkeletonControlRow width='80%' />
          <SkeletonLine width='20%' lineHeight={1.43} />
          <SkeletonLine width='60%' />
          <SkeletonLine width='65%' />
        </Stack>
      </Grid>

      <Grid size={{ xs: 20, md: 6 }}>
        <ColumnHeading>
          <Skeleton variant='text' width={48} />
        </ColumnHeading>
        {/* A small three-row multiline TextField is 86px tall. */}
        <Skeleton variant='rounded' height={86} sx={{ borderRadius: 1 }} />
      </Grid>

      <Grid size={{ xs: 20, md: 3 }}>
        <ColumnHeading>
          <Skeleton variant='text' width={56} />
        </ColumnHeading>
        <Stack spacing={1}>
          {QUICK_ACTIONS.map(([label]) => (
            <Skeleton
              key={label}
              variant='rounded'
              height={34}
              sx={{ borderRadius: 1.5 }}
            />
          ))}
          {/* Mark Sold keeps the theme's 8px button padding (the quick
              actions above override it), so it's the taller one. */}
          <Skeleton variant='rounded' height={41} sx={{ borderRadius: 1.5 }} />
        </Stack>
      </Grid>

      <Grid size={{ xs: 20, md: 4 }}>
        <ColumnHeading>
          <Skeleton variant='text' width={96} />
        </ColumnHeading>
        <Box sx={{ pl: 2 }}>
          {['80%', '65%', '75%', '60%', '85%', '55%', '70%'].map(
            (width, index) => (
              <SkeletonLine key={index} width={width} lineHeight={1.7} />
            ),
          )}
        </Box>
        <Box
          sx={{ mt: 0.5, height: 18, display: 'flex', alignItems: 'center' }}
        >
          <Skeleton variant='text' width={90} />
        </Box>
      </Grid>

      <Grid size={{ xs: 20, md: 3 }}>
        <ColumnHeading>
          <Skeleton variant='text' width={64} />
        </ColumnHeading>
        <Stack spacing={0.25}>
          <SkeletonLine width='90%' />
          <SkeletonLine width='50%' />
          <SkeletonLine width='60%' />
        </Stack>
      </Grid>
    </Grid>
  </Paper>
);

// One expanded row per lead/client, matching BUSINESS_VIEW.png: identity,
// auto-saving notes, quick-action placeholders, funnel data with a
// show-more, and lead info with the sale readout.
const BusinessCard = ({
  person,
  now,
  isAdmin,
  selected,
  selectionDisabled = false,
  onToggleSelect,
  releaseNotificationSeen,
  onQuickAction,
  textEnabled = false,
  onText,
  onMarkSold,
  onAddPolicy,
  onEditPolicy,
  onEditClient,
  onRequestRefund,
}) => {
  const [notes, setNotes] = useState(person.notes || '');
  const [noteStatus, setNoteStatus] = useState('idle');
  const [showMore, setShowMore] = useState(false);
  const debounceRef = useRef(null);
  // Saves are serialized: at most one PATCH in flight, and when it settles
  // any newer text is sent next. Concurrent saves could otherwise land out
  // of order and persist stale notes.
  const latestNotesRef = useRef(person.notes || '');
  const inFlightRef = useRef(false);

  // only text goes live, call and appointment stay coming soon
  const isLiveText = (label) => label === 'Text' && textEnabled;

  const canText = Boolean(toE164(person.phone));
  console.log(person.phone, toE164(person.phone));

  // Reset when pagination swaps a different person into this card slot.
  useEffect(() => {
    setNotes(person.notes || '');
    setNoteStatus('idle');
    setShowMore(false);
    latestNotesRef.current = person.notes || '';
    inFlightRef.current = false;
  }, [person.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const { mutate: persistNotes } = useMutation({
    mutationFn: saveBusinessNotes,
    onSettled: (data, error, variables) => {
      if (latestNotesRef.current !== variables.notes) {
        persistNotes({ personId: person.id, notes: latestNotesRef.current });
        return;
      }
      inFlightRef.current = false;
      setNoteStatus(error ? 'error' : 'saved');
    },
  });

  const handleNotesChange = (event) => {
    const value = event.target.value;
    setNotes(value);
    setNoteStatus('saving');
    latestNotesRef.current = value;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      // An in-flight save re-sends the latest text when it settles.
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      persistNotes({ personId: person.id, notes: latestNotesRef.current });
    }, NOTES_DEBOUNCE_MS);
  };

  useEffect(
    () => () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    },
    [],
  );

  const isSale = person.lifecycle_status === 'SALE';
  // Authoritative product-origin flag written by the crm's GSQ inbound
  // handler; drives the column heading and the source line below.
  const isInstantForm = person.gsq_instant_form === true;
  // Policy upload is optional as of the sale-value-at-close change — carrier
  // policy details typically aren't available until well after the client
  // record exists, so most SALE clients will sit here with no policy for a
  // while. Surface a way to add one whenever it's ready.
  const hasNoPolicies = (person.policies || []).length === 0;
  // Policies are ordered most-recent-first by the view; that's the one
  // worth surfacing prominently when there's more than one.
  const latestPolicy = person.policies?.[0] || null;
  const addressLine =
    [person.address, person.city, person.zip].filter(Boolean).join(', ') ||
    null;
  const hasIdentityFields = Boolean(
    addressLine ||
    person.occupation ||
    person.marital_status ||
    person.annual_income,
  );
  const fullName =
    [person.first_name, person.last_name].filter(Boolean).join(' ') || '—';
  const localTime = formatLocalTime(person.state, now);
  const receivedAt = person.lead_created_at || person.created_at;
  const saleAmount = annualizedSaleAmount(person.monthly_premium);
  const isKeyley = person.brand === 'keyley';
  const funnelRows = isKeyley
    ? buildMortgageRows(person)
    : buildFunnelRows(person);
  // Answered rows bubble to the top, then blanks fill out the remainder, so
  // the collapsed column is always exactly COLLAPSED_FUNNEL_ROWS tall and
  // every card opens at the same height.
  const sortedFunnelRows = [
    ...funnelRows.filter((row) => hasValue(row.value)),
    ...funnelRows.filter((row) => !hasValue(row.value)),
  ];
  const hiddenFunnelCount = Math.max(
    sortedFunnelRows.length - COLLAPSED_FUNNEL_ROWS,
    0,
  );
  const visibleFunnelRows = showMore
    ? sortedFunnelRows
    : sortedFunnelRows.slice(0, COLLAPSED_FUNNEL_ROWS);
  const canToggleFunnel = hiddenFunnelCount > 0;
  // Only the admin needs to see who else's lead this is — but for every
  // vendor and lifecycle stage, not just house leads. Creative (the ad
  // source) only ever exists for house leads (GSQ, Keyley), so it stays
  // scoped.
  const showAgentAttribution = isAdmin;
  const isHouse = isHouseLead(person);
  const showCreativeAttribution = isAdmin && isHouse;
  // Refunds only exist for house leads — crediting one means crediting the
  // agent's counters in GSQ's own Firestore. strict false, null means a lead
  // that was never verified either way. The server refuses Keyley refunds
  // for now (refund_eligible stays false). Once sold (converted to a client,
  // or a policy attached directly) the lead is no longer eligible even if
  // it was never marked verified. This gates showing a prior refund's status
  // badge, independent of the cutoff — a lead already carrying refund
  // history should still show it even if that history predates the cutoff.
  const isRefundRelevant =
    isHouse && person.verified === false && !isSale && !person.sold;
  // The server decides whether a refund can be requested (refund_eligible),
  // using the refunds route's own rules: the cutoff date, no prior refund,
  // and not a final-sale marketplace purchase.
  const canRequestRefund = isRefundRelevant && person.refund_eligible === true;
  const refundStatusLabel = REFUND_STATUS_LABELS[person.refund_status] || null;
  const refundStatusColor = REFUND_STATUS_COLOR[person.refund_status];
  const isRefundDenied = person.refund_status === 'denied';
  // Pending or approved refunds are conceptually still "the client backed
  // out" — selling a lead that's mid-refund would credit the agent in GSQ
  // and simultaneously log a sale on the same lead. A denied refund clears
  // this since the lead is confirmed to still be theirs to sell.
  const isRefundLocked =
    person.refund_status === 'requested' || person.refund_status === 'approved';
  // An approved refund is a bad number the agent was already credited a
  // replacement for: nothing left to work. Like a voided transaction, the
  // card recedes (muted fill, faded content) rather than turning plum, so
  // live leads keep the eye. The name row and its Refunded status line stay
  // at full strength, and hover or focus brings the rest back for notes.
  const isRefunded = isRefundRelevant && person.refund_status === 'approved';
  const dimClass = isRefunded ? 'refunded-dim' : undefined;

  const notesStatusIndicator = (
    <Typography
      variant='caption'
      sx={{
        fontFamily: SANS,
        color:
          noteStatus === 'error'
            ? 'error.main'
            : noteStatus === 'saved'
              ? 'success.main'
              : 'text.disabled',
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
      }}
    >
      {noteStatus === 'idle' && 'Autosaves as you type'}
      {noteStatus === 'saving' && 'Saving…'}
      {noteStatus === 'saved' && (
        <>
          <CheckIcon sx={{ fontSize: 14 }} /> Saved
        </>
      )}
      {noteStatus === 'error' && 'Failed to save'}
    </Typography>
  );

  return (
    <Paper
      variant='outlined'
      sx={{
        p: 2,
        borderRadius: 2,
        borderColor: isSale ? 'success.main' : '#E0E0E0',
        borderWidth: isSale ? 1.5 : 1,
        bgcolor: isSale
          ? '#FBFDFC'
          : isRefunded
            ? 'background.muted'
            : '#FFFFFF',
        '& .refunded-dim': { opacity: 0.5, transition: 'opacity 0.15s' },
        '&:hover .refunded-dim, &:focus-within .refunded-dim': { opacity: 1 },
      }}
    >
      <Grid container columns={20} spacing={2}>
        {/* Column 1: source, then identity & local time */}
        <Grid size={{ xs: 20, md: 4 }}>
          <Box className={dimClass}>
            <SourceHeading person={person} isInstantForm={isInstantForm} />
          </Box>
          <Stack spacing={0.25}>
            <Stack
              direction='row'
              spacing={0.75}
              alignItems='center'
              sx={{ minWidth: 0 }}
            >
              <Checkbox
                size='small'
                checked={selected}
                disabled={selectionDisabled}
                onChange={() => onToggleSelect(person)}
                sx={{ p: 0.25, ml: -0.5 }}
                inputProps={{ 'aria-label': `Select ${fullName}` }}
              />
              <Typography
                sx={{
                  fontWeight: 700,
                  fontSize: '1rem',
                  minWidth: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {fullName}
              </Typography>
              {/* Edit trigger anchored to the name it modifies. Policy edits
                  keep their own pill in the lead-info column. */}
              {person.client_id && (
                <Tooltip title='Edit client details'>
                  <IconButton
                    size='small'
                    onClick={() => onEditClient?.(person)}
                    aria-label='Edit client'
                    sx={{
                      p: 0.25,
                      flexShrink: 0,
                      color: 'text.disabled',
                      '&:hover': {
                        color: 'text.primary',
                        bgcolor: 'transparent',
                      },
                    }}
                  >
                    <EditOutlinedIcon sx={{ fontSize: '0.8rem' }} />
                  </IconButton>
                </Tooltip>
              )}
              <Chip
                label={person.lifecycle_status}
                size='small'
                sx={{
                  bgcolor: isSale ? '#E6F1EC' : 'secondary.light',
                  color: isSale ? 'success.main' : 'secondary.main',
                  border: '1px solid',
                  borderColor: 'divider',
                  fontWeight: 700,
                  fontSize: '0.675rem',
                  flexShrink: 0,
                }}
              />
            </Stack>

            {OVERFLOW_NOTES[person.overflow_type] && (
              <OverflowLeadNote note={OVERFLOW_NOTES[person.overflow_type]} />
            )}

            {/* Outside the faded block, so Refunded stays legible. */}
            {isRefundRelevant && refundStatusLabel && (
              <RefundStatus
                label={refundStatusLabel}
                color={refundStatusColor}
                reason={isRefundDenied ? person.refund_denial_reason : null}
              />
            )}

            {/* Everything under the name row fades on a refunded lead. */}
            <Stack spacing={0.25} className={dimClass}>
              {person.phone && (
                <Stack direction='row' spacing={0.5} alignItems='center'>
                  <Typography variant='body2' sx={{ fontFamily: MONO }}>
                    {formatPhone(person.phone)}
                  </Typography>
                  {person.verified === true && (
                    <Tooltip title='Verified'>
                      <CheckCircleOutlinedIcon
                        sx={{ fontSize: 16, color: 'success.main' }}
                      />
                    </Tooltip>
                  )}
                  <IconButton
                    size='small'
                    aria-label='Copy phone'
                    onClick={() => copyToClipboard('Phone', person.phone)}
                  >
                    <ContentCopyOutlinedIcon sx={{ fontSize: 14 }} />
                  </IconButton>
                </Stack>
              )}

              {person.email && (
                <Stack direction='row' spacing={0.5} alignItems='center'>
                  <Typography
                    variant='body2'
                    sx={{
                      fontFamily: MONO,
                      fontSize: '0.8rem',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {person.email}
                  </Typography>
                  <IconButton
                    size='small'
                    aria-label='Copy email'
                    onClick={() => copyToClipboard('Email', person.email)}
                  >
                    <ContentCopyOutlinedIcon sx={{ fontSize: 14 }} />
                  </IconButton>
                </Stack>
              )}

              {person.state && (
                <Typography variant='body2'>{person.state}</Typography>
              )}
              <LabeledValue
                label='Birthday'
                value={formatDate(person.date_of_birth)}
                mono
              />
              <LabeledValue label='Local time' value={localTime} mono />

              {/* Client profile fields are no longer collected on new records
            (the dialog fields were removed), but agents filled these in for
            older ones — show only what's actually there instead of a wall
            of dashes. */}
              {hasIdentityFields && (
                <Box
                  sx={{
                    mt: 1,
                    pt: 1,
                    borderTop: '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  {addressLine && (
                    <LabeledValue label='Address' value={addressLine} />
                  )}
                  {person.occupation && (
                    <LabeledValue
                      label='Occupation'
                      value={person.occupation}
                    />
                  )}
                  {person.marital_status && (
                    <LabeledValue
                      label='Marital status'
                      value={titleCase(person.marital_status)}
                    />
                  )}
                  {person.annual_income && (
                    <LabeledValue
                      label='Annual income'
                      value={formatCurrency(person.annual_income, 0)}
                    />
                  )}
                </Box>
              )}
            </Stack>
          </Stack>
        </Grid>

        {/* Column 2: inline auto-saving notes */}
        <Grid size={{ xs: 20, md: 6 }} className={dimClass}>
          <ColumnHeading right={notesStatusIndicator}>Notes</ColumnHeading>
          <TextField
            multiline
            rows={3}
            fullWidth
            size='small'
            placeholder='Start typing — notes save automatically…'
            value={notes}
            onChange={handleNotesChange}
          />
        </Grid>

        {/* Column 3: quick-action placeholders */}
        <Grid size={{ xs: 20, md: 3 }} className={dimClass}>
          <ColumnHeading>Actions</ColumnHeading>
          <Stack spacing={1}>
            {QUICK_ACTIONS.map(([label, Icon]) => {
              const isTextAction = isLiveText(label);
              const isEnabled = isTextAction && canText;

              return (
                <Tooltip
                  key={label}
                  title={
                    isTextAction
                      ? canText
                        ? ''
                        : 'No valid phone number on this record'
                      : releaseNotificationSeen
                        ? ''
                        : 'Integrated sendblue texter / dialer coming soon - click to get notified'
                  }
                >
                  <Box
                    component='span'
                    onClick={
                      isTextAction || releaseNotificationSeen
                        ? undefined
                        : onQuickAction
                    }
                    sx={{
                      display: 'flex',
                      width: '100%',
                      cursor:
                        isTextAction || releaseNotificationSeen
                          ? 'default'
                          : 'pointer',
                    }}
                  >
                    <Button
                      fullWidth
                      size='small'
                      variant='outlined'
                      disabled={!isEnabled}
                      onClick={
                        isTextAction ? () => onText?.(person) : undefined
                      }
                      startIcon={
                        <Box
                          component='span'
                          sx={{
                            display: 'flex',
                            color: isEnabled
                              ? '#007AFF' // Signature iMessage blue icon
                              : 'text.disabled',
                            transition: 'color 0.15s ease',
                          }}
                        >
                          <Icon {...ACTION_ICON} />
                        </Box>
                      }
                      sx={{
                        justifyContent: 'flex-start',
                        textTransform: 'none',
                        fontSize: '0.8125rem',
                        fontWeight: isEnabled ? 600 : 500,
                        py: 0.6,
                        px: 1.25,
                        borderRadius: 1.5,
                        pointerEvents: isEnabled ? 'auto' : 'none',

                        // --- Enabled Active Text Button ---
                        ...(isEnabled && {
                          bgcolor: '#FFFFFF',
                          color: 'text.primary',
                          borderColor: '#D1D5DB',
                          boxShadow: 'none',
                          '&:hover': {
                            bgcolor: '#F0F7FF',
                            borderColor: '#007AFF',
                            color: '#007AFF',
                            '& .MuiButton-startIcon svg': {
                              color: '#007AFF',
                            },
                          },
                        }),

                        // --- Disabled / Coming Soon Buttons ---
                        ...(!isEnabled && {
                          '&.Mui-disabled': {
                            bgcolor: 'transparent',
                            borderColor: '#E5E7EB',
                            color: releaseNotificationSeen
                              ? 'text.disabled'
                              : 'text.secondary',
                            opacity: releaseNotificationSeen ? 0.6 : 0.85,
                          },
                        }),
                      }}
                    >
                      {label}
                    </Button>
                  </Box>
                </Tooltip>
              );
            })}
            {isSale ? (
              <>
                {/* The card's green border and SALE chip already say sold,
                    so this stays neutral with only the seal in green. */}
                <Button
                  fullWidth
                  size='small'
                  variant='outlined'
                  disabled
                  startIcon={
                    <Box
                      component='span'
                      sx={{ display: 'flex', color: 'success.main' }}
                    >
                      <SealCheck size={ACTION_ICON.size} weight='fill' />
                    </Box>
                  }
                  sx={{
                    justifyContent: 'flex-start',
                    textTransform: 'none',
                    '&.Mui-disabled': {
                      bgcolor: '#FFFFFF',
                      color: 'text.secondary',
                      borderColor: '#E5E7EB',
                    },
                  }}
                >
                  Sold
                </Button>
                {/* Optional, and most agents never add one, so neutral
                    rather than a warning. Once a policy exists its pill
                    takes this slot. */}
                {hasNoPolicies ? (
                  <Button
                    fullWidth
                    size='small'
                    variant='outlined'
                    startIcon={
                      <Box
                        component='span'
                        sx={{ display: 'flex', color: 'text.secondary' }}
                      >
                        <FilePlus {...ACTION_ICON} />
                      </Box>
                    }
                    onClick={() => onAddPolicy?.(person)}
                    sx={NEUTRAL_ACTION_SX}
                  >
                    Add Policy
                  </Button>
                ) : (
                  // A record to open, like an account number in a banking
                  // app: white and bordered like its neighbours, slate on
                  // hover.
                  <ButtonBase
                    onClick={() => onEditPolicy?.(person, latestPolicy)}
                    aria-label='View or edit policy'
                    sx={POLICY_ROW_SX}
                  >
                    <Box
                      component='span'
                      sx={{ display: 'flex', color: 'secondary.main' }}
                    >
                      <Article {...ACTION_ICON} />
                    </Box>
                    <Typography
                      component='span'
                      sx={{
                        fontSize: '0.66rem',
                        fontWeight: 600,
                        letterSpacing: '0.12em',
                        textTransform: 'uppercase',
                        color: 'text.secondary',
                        flexShrink: 0,
                      }}
                    >
                      Policy
                    </Typography>
                    <Typography
                      component='span'
                      noWrap
                      sx={{
                        fontFamily: MONO,
                        fontSize: '0.8rem',
                        color: 'text.primary',
                        minWidth: 0,
                        flex: 1,
                        textAlign: 'left',
                      }}
                    >
                      #{latestPolicy.policy_number}
                    </Typography>
                    {person.policies.length > 1 && (
                      <Typography
                        component='span'
                        aria-label={`${person.policies.length - 1} more policies`}
                        sx={{
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          color: 'secondary.main',
                          flexShrink: 0,
                        }}
                      >
                        +{person.policies.length - 1}
                      </Typography>
                    )}
                    <Box
                      component='span'
                      className='caret'
                      sx={{ display: 'flex' }}
                    >
                      <CaretRight size={12} weight='bold' />
                    </Box>
                  </ButtonBase>
                )}
              </>
            ) : (
              <Tooltip
                title={
                  isRefundLocked
                    ? 'A refund is pending or approved for this lead — resolve it before marking sold'
                    : ''
                }
              >
                <span>
                  <Button
                    fullWidth
                    size='small'
                    variant='outlined'
                    disabled={isRefundLocked}
                    startIcon={<SealCheck {...ACTION_ICON} />}
                    onClick={() => onMarkSold?.(person)}
                    sx={{ justifyContent: 'flex-start', textTransform: 'none' }}
                  >
                    Mark Sold
                  </Button>
                </span>
              </Tooltip>
            )}
          </Stack>
        </Grid>

        {/* Column 4: funnel data — answered rows first, blanks behind show-more */}
        <Grid size={{ xs: 20, md: 4 }} className={dimClass}>
          <ColumnHeading>
            {isInstantForm ? 'Form Responses' : 'Website Data'}
          </ColumnHeading>
          <Box component='ul' sx={{ m: 0, pl: 2 }}>
            {visibleFunnelRows.map((row) => (
              <Bullet key={row.title ?? row.label}>
                <Box
                  component='span'
                  title={row.title}
                  sx={{ color: 'text.secondary' }}
                >
                  {row.label}:{' '}
                </Box>
                <b>{hasValue(row.value) ? row.value : '—'}</b>
              </Bullet>
            ))}
          </Box>
          {canToggleFunnel && (
            <Link
              component='button'
              underline='none'
              onClick={() => setShowMore((current) => !current)}
              sx={{
                fontSize: '0.75rem',
                fontWeight: 700,
                color: 'text.secondary',
                display: 'inline-flex',
                alignItems: 'center',
                mt: 0.5,
              }}
            >
              {showMore ? 'Show less' : `Show ${hiddenFunnelCount} more`}
              {showMore ? (
                <ExpandLessIcon sx={{ fontSize: 16 }} />
              ) : (
                <ExpandMoreIcon sx={{ fontSize: 16 }} />
              )}
            </Link>
          )}
        </Grid>

        {/* Column 5: lead info */}
        <Grid size={{ xs: 20, md: 3 }} className={dimClass}>
          <ColumnHeading>Lead Info</ColumnHeading>
          <Stack spacing={0.25}>
            <LabeledValue
              label='Received'
              value={receivedAt ? new Date(receivedAt).toLocaleString() : null}
              mono
            />
            <LabeledValue
              label='Verified'
              value={formatBool(person.verified)}
            />
            {!refundStatusLabel && canRequestRefund ? (
              <Link
                component='button'
                type='button'
                onClick={() => onRequestRefund?.(person)}
                underline='hover'
                sx={{
                  alignSelf: 'flex-start',
                  mt: 0.25,
                  mb: 0.25,
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: 'warning.main',
                  cursor: 'pointer',
                  '&:hover': { color: 'warning.main' },
                }}
              >
                Request Refund
              </Link>
            ) : null}
            <LabeledValue
              label='Sale amount'
              value={saleAmount ? formatCurrency(saleAmount) : null}
              mono={Boolean(saleAmount)}
            />
            {showAgentAttribution && (
              <Box
                sx={{
                  mt: 1,
                  pt: 0.75,
                  borderTop: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <LabeledValue
                  label='Agent'
                  value={person.agent_name || 'Unassigned'}
                />
                {showCreativeAttribution && (
                  <LabeledValue
                    label='Creative'
                    value={person.gsq_source || '—'}
                  />
                )}
              </Box>
            )}
          </Stack>
        </Grid>
      </Grid>
    </Paper>
  );
};

export default BusinessCard;
