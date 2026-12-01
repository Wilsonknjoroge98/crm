// Catalog-first Marketplace: new leads, in-stock inventory, then software.
// Uses the shared CRM theme and the existing checkout/cart destinations.
import { Box, Button, Chip, Paper, Skeleton, Stack, Typography } from '@mui/material';
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router-dom';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import WebOutlinedIcon from '@mui/icons-material/WebOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import CallOutlinedIcon from '@mui/icons-material/CallOutlined';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import PageContainer from '../components/PageContainer';
import { storePath, useMarketplaceInventory } from './marketplace/cartState.js';
import { MarketplaceHeader, MONO, formatMoney } from './marketplace/ui.jsx';
import {
  AGED_SEGMENTS,
  BANKED_SEGMENTS,
  LEAD_PRODUCTS,
  SOFTWARE_PRODUCTS,
  purchaseHref,
  summarizeInventory,
} from './marketplace/catalog.js';

const PRODUCT_ICONS = {
  website: WebOutlinedIcon,
  instant: DescriptionOutlinedIcon,
  transfer: CallOutlinedIcon,
  keyley: HomeOutlinedIcon,
};

const surfaceSx = {
  p: { xs: 2, md: 3 },
  borderRadius: 2,
  bgcolor: 'background.paper',
  minWidth: 0,
  boxShadow: '0 2px 8px rgba(5, 17, 24, 0.02)',
};

const focusSx = {
  '&.Mui-focusVisible': {
    outline: '3px solid',
    outlineColor: 'secondary.main',
    outlineOffset: 3,
  },
};

function SectionHeading({ id, title, note }) {
  return (
    <Stack
      direction={{ xs: 'column', md: 'row' }}
      justifyContent='space-between'
      alignItems={{ md: 'baseline' }}
      spacing={0.5}
      sx={{ mb: 2 }}
    >
      <Typography id={id} variant='h6' component='h2' sx={{ fontSize: 20 }}>
        {title}
      </Typography>
      <Typography variant='caption' color='text.secondary'>{note}</Typography>
    </Stack>
  );
}

function ProductPrice({ price, unit, featured }) {
  return (
    <Typography
      component='p'
      sx={{
        fontFamily: MONO,
        fontSize: { xs: 24, md: 28 },
        fontWeight: 600,
        color: featured ? 'common.white' : 'primary.main',
        lineHeight: 1.3,
      }}
    >
      {formatMoney(price).replace(/\.00$/, '')}
      <Typography
        component='span'
        variant='caption'
        sx={{ ml: 0.5, color: featured ? 'rgba(255,255,255,0.7)' : 'text.secondary' }}
      >
        / {unit}
      </Typography>
    </Typography>
  );
}

function LeadProductCard({ product, email }) {
  const Icon = PRODUCT_ICONS[product.id];
  const href = purchaseHref(product, email);
  const unavailable = !href;
  const mutedColor = product.featured ? 'rgba(255,255,255,0.7)' : 'text.secondary';
  const headingId = `product-${product.id}`;
  return (
    <Paper
      component='article'
      aria-labelledby={headingId}
      data-product={product.id}
      elevation={0}
      sx={{
        ...surfaceSx,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        bgcolor: unavailable
          ? 'action.hover'
          : product.featured ? 'primary.main' : 'background.paper',
        ...(unavailable && { boxShadow: 'none' }),
      }}
    >
      <Stack direction='row' justifyContent='space-between' alignItems='center' sx={{ minHeight: 24 }}>
        <Icon sx={{ color: unavailable ? 'text.secondary' : product.featured ? 'common.white' : 'secondary.main' }} />
        {unavailable && (
          <Chip
            size='small'
            label='Coming soon'
            sx={{ bgcolor: 'background.muted', color: 'text.secondary', fontWeight: 500, letterSpacing: 0 }}
          />
        )}
      </Stack>
      <Box>
        <Typography
          variant='caption'
          component='p'
          data-brand-label
          sx={{ color: mutedColor, mb: 1 }}
        >
          {product.brand}
        </Typography>
        <Typography
          id={headingId}
          variant='h6'
          component='h3'
          sx={{
            fontSize: 20,
            lineHeight: 1.4,
            minHeight: { xs: 0, md: 56 },
            color: unavailable ? 'text.secondary' : product.featured ? 'common.white' : 'primary.main',
          }}
        >
          {product.title}
        </Typography>
      </Box>
      <Typography variant='body2' sx={{ color: mutedColor, minHeight: { md: 64 } }}>
        {product.description}
      </Typography>
      <Box sx={{ mt: 'auto' }}>
        {unavailable ? (
          <Typography sx={{ color: 'text.secondary', fontWeight: 600 }}>Coming Monday</Typography>
        ) : (
          <ProductPrice price={product.price} unit={product.unit} featured={product.featured} />
        )}
        <Typography variant='caption' component='p' sx={{ color: mutedColor, mt: 0.5 }}>
          {unavailable ? product.availabilityText : `Pay per ${product.unit}`}
        </Typography>
      </Box>
      <Button
        variant='contained'
        color={product.featured ? 'action' : 'primary'}
        href={href || undefined}
        target={href ? '_blank' : undefined}
        rel={href ? 'noopener noreferrer' : undefined}
        disabled={unavailable}
        aria-describedby={unavailable ? headingId : undefined}
        endIcon={unavailable ? undefined : <ArrowForwardIcon sx={{ fontSize: '16px !important' }} />}
        sx={{
          ...focusSx,
          minHeight: 44,
          justifyContent: 'space-between',
          px: 2,
          fontSize: 13,
          '& .MuiButton-endIcon': { flexShrink: 0 },
        }}
      >
        {product.cta}
      </Button>
    </Paper>
  );
}

function InventoryCard({ id, title, description, summary, Icon }) {
  const empty = summary.available === 0;
  return (
    <Paper
      component='article'
      aria-labelledby={`product-${id}`}
      elevation={0}
      sx={{ ...surfaceSx, display: 'flex', alignItems: 'center', gap: 2 }}
    >
      <Icon sx={{ color: 'secondary.main', display: { xs: 'none', md: 'block' } }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography id={`product-${id}`} variant='h6' component='h3' sx={{ fontSize: 20, mb: 1 }}>
          {title}
        </Typography>
        <Typography variant='caption' color='text.secondary' component='p'>
          {description}
        </Typography>
        <Box sx={{ mt: 1 }}>
          {summary.loading ? (
            <Skeleton width='80%' sx={{ maxWidth: 180 }} />
          ) : (
            <Typography variant='caption' color='text.secondary' component='p' aria-live='polite'>
              {empty
                ? `No ${id} leads are available right now.`
                : summary.available == null
                  ? 'Browse inventory to check availability.'
                  : `${summary.available.toLocaleString()} available${summary.price == null ? '' : ` · From ${formatMoney(summary.price)} / lead`}`}
            </Typography>
          )}
        </Box>
      </Box>
      {!empty && (
        <Button
          component={RouterLink}
          to={storePath(summary.segmentKey)}
          aria-label={`Browse ${title}`}
          sx={{
            ...focusSx,
            minWidth: 44,
            minHeight: 44,
            p: 1,
            bgcolor: 'background.muted',
            color: 'primary.main',
            '&:hover': { bgcolor: 'action.selected' },
          }}
        >
          <ArrowForwardIcon sx={{ fontSize: 20 }} />
        </Button>
      )}
    </Paper>
  );
}

function SoftwareCard({ product, email }) {
  return (
    <Paper
      component='article'
      aria-labelledby={`product-${product.id}`}
      elevation={0}
      sx={{
        ...surfaceSx,
        display: 'flex',
        flexDirection: { xs: 'column', lg: 'row' },
        justifyContent: 'space-between',
        gap: 2,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography id={`product-${product.id}`} variant='h6' component='h3' sx={{ fontSize: 16, mb: 0.5 }}>
          {product.title}
        </Typography>
        <Typography variant='caption' color='text.secondary' component='p'>
          {product.description}
        </Typography>
        <Button
          href={purchaseHref(product, email)}
          target='_blank'
          rel='noopener noreferrer'
          endIcon={<ArrowForwardIcon sx={{ fontSize: '14px !important' }} />}
          sx={{
            ...focusSx,
            mt: 1.5,
            px: 1.5,
            fontSize: 12,
            minHeight: 44,
            bgcolor: 'background.muted',
            '&:hover': { bgcolor: 'action.selected' },
          }}
        >
          {product.cta}
        </Button>
      </Box>
      <Box sx={{ alignSelf: { lg: 'center' }, flexShrink: 0 }}>
        <ProductPrice price={product.price} unit={product.unit} />
      </Box>
    </Paper>
  );
}

export default function Purchase() {
  const email = useSelector((state) => state.user.user?.email);
  const inventory = useMarketplaceInventory();
  const aged = summarizeInventory(inventory.bySegment, AGED_SEGMENTS);
  const banked = summarizeInventory(inventory.bySegment, BANKED_SEGMENTS);

  return (
    <PageContainer
      width='xl'
      sx={{
        py: { xs: 3, md: 4 },
        px: { xs: 2, md: 4 },
        '& h4': { fontSize: { xs: 20, sm: 32 } },
      }}
    >
      <Stack spacing={4}>
        <MarketplaceHeader subtitle='Find your next leads. Keep the conversation going.' />
        <Box component='section' aria-labelledby='new-leads-heading'>
          <SectionHeading id='new-leads-heading' title='New leads & live calls' note='Order your next delivery' />
          <Box sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
            '@media (min-width:1380px)': { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' },
            gap: 2,
          }}>
            {LEAD_PRODUCTS.map((product) => <LeadProductCard key={product.id} product={product} email={email} />)}
          </Box>
        </Box>
        <Box component='section' aria-labelledby='inventory-heading'>
          <SectionHeading id='inventory-heading' title='Shop available inventory' note='Website + Instant Form leads' />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
            <InventoryCard
              id='aged'
              title='Aged Leads'
              description='31–90 and 91–180 day inventory. Website and Instant Form leads.'
              summary={aged}
              Icon={LayersOutlinedIcon}
            />
            <InventoryCard
              id='banked'
              title='Banked Leads'
              description='Never issued to an agent. Up to 72 hours old. Website and Instant Form leads.'
              summary={banked}
              Icon={Inventory2OutlinedIcon}
            />
          </Box>
        </Box>
        <Box component='section' aria-labelledby='software-heading'>
          <SectionHeading id='software-heading' title='Software & automation' note='Monthly subscriptions' />
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
            {SOFTWARE_PRODUCTS.map((product) => <SoftwareCard key={product.id} product={product} email={email} />)}
          </Box>
        </Box>
      </Stack>
    </PageContainer>
  );
}
