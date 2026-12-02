// Marketplace hub: one list of every product, so agents can compare price
// and purchase model without opening each one. Lead checkouts and software
// subscriptions go to Stripe; inventory opens the in-app inventory browser.
// A white block on the grey Marketplace canvas, no outline: uppercase
// section labels, hairline rows, mono money. Unavailable products grey out
// edge to edge.
import {
  Box,
  Button,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Typography,
} from '@mui/material';
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router-dom';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import WebOutlinedIcon from '@mui/icons-material/WebOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import CallOutlinedIcon from '@mui/icons-material/CallOutlined';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import ChatOutlinedIcon from '@mui/icons-material/ChatOutlined';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import { storePath, useMarketplaceInventory } from './marketplace/cartState.js';
import {
  DIVIDER,
  MONO,
  MarketplaceHeader,
  MarketplacePage,
  StatusChip,
  formatMoney,
  labelSx,
} from './marketplace/ui.jsx';
import {
  INVENTORY_PRODUCTS,
  LEAD_PRODUCTS,
  SOFTWARE_PRODUCTS,
  purchaseHref,
  summarizeInventory,
} from './marketplace/catalog.js';

const ICONS = {
  website: WebOutlinedIcon,
  instant: DescriptionOutlinedIcon,
  transfer: CallOutlinedIcon,
  keyley: HomeOutlinedIcon,
  aged: LayersOutlinedIcon,
  banked: Inventory2OutlinedIcon,
  line: ChatOutlinedIcon,
  bot: AutoAwesomeOutlinedIcon,
};

const PURCHASE_MODEL = {
  lead: 'Pay per lead',
  transfer: 'Pay per transfer',
  month: 'Monthly subscription',
};

// Product, price, purchase model, next step. No header row: each column
// reads on its own, so the widths are set on the table's columns instead.
const COLUMNS = ['36%', '18%', '20%', '26%'];

const focusSx = {
  '&.Mui-focusVisible': {
    outline: '3px solid',
    outlineColor: 'secondary.main',
    outlineOffset: 2,
  },
};

// Every row's next step is the same shape; only the fill changes.
const ctaSx = {
  ...focusSx,
  width: '100%',
  minHeight: 40,
  justifyContent: 'space-between',
  textAlign: 'left',
  px: 1.5,
  fontSize: 13,
  '& .MuiButton-endIcon': { flexShrink: 0 },
};
const quietCtaSx = {
  ...ctaSx,
  bgcolor: 'background.muted',
  color: 'primary.main',
  '&:hover': { bgcolor: 'action.selected' },
};
const arrow = <ArrowForwardIcon sx={{ fontSize: '16px !important' }} />;

// Whole dollars read cleaner in a price list; cents still show when present.
const money = (amount) => formatMoney(amount).replace(/\.00$/, '');

const cellSx = { py: 2, px: 2.5, borderBottom: `1px solid ${DIVIDER}` };
// Section labels open each group with space above instead of a shaded band.
const sectionSx = { ...cellSx, pt: 3, pb: 1 };

// Section label row, like the cart's age headings.
function SectionRow({ label }) {
  return (
    <TableRow>
      <TableCell colSpan={COLUMNS.length} sx={sectionSx}>
        <Typography component='span' sx={labelSx}>
          {label}
        </Typography>
      </TableCell>
    </TableRow>
  );
}

// Title, then what the product is, then its purchase terms on a line of
// their own, so every row breaks in the same place.
function ProductCell({ id, title, subtitle, terms, muted }) {
  const Icon = ICONS[id];
  return (
    <TableCell component='th' scope='row' sx={cellSx}>
      <Stack direction='row' spacing={2} alignItems='center'>
        <Icon
          aria-hidden
          sx={{
            fontSize: 20,
            color: muted ? 'text.disabled' : 'secondary.main',
          }}
        />
        <Box sx={{ minWidth: 0 }}>
          <Typography
            sx={{
              fontWeight: 700,
              color: muted ? 'text.secondary' : 'text.primary',
            }}
          >
            {title}
          </Typography>
          <Typography variant='caption' color='text.secondary' component='p'>
            {subtitle}
          </Typography>
          {terms && (
            <Typography variant='caption' color='text.secondary' component='p'>
              {terms}
            </Typography>
          )}
        </Box>
      </Stack>
    </TableCell>
  );
}

// "$39 / lead", or "From $4 / lead" for inventory, or a plain note when
// there is no price to show.
// `detail` is an optional line under the price, e.g. the stock count.
function PriceCell({ price, unit, from, note, loading, detail }) {
  return (
    <TableCell sx={cellSx}>
      {loading ? (
        <Skeleton width={96} />
      ) : price == null ? (
        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
          {note}
        </Typography>
      ) : (
        <Typography sx={{ whiteSpace: 'nowrap' }}>
          {from && (
            <Typography
              component='span'
              variant='caption'
              color='text.secondary'
              sx={{ mr: 0.5 }}
            >
              From
            </Typography>
          )}
          <Box component='span' sx={{ fontFamily: MONO, fontWeight: 700 }}>
            {money(price)}
          </Box>
          <Typography
            component='span'
            variant='caption'
            color='text.secondary'
            sx={{ ml: 0.5 }}
          >
            / {unit}
          </Typography>
        </Typography>
      )}
      {!loading && detail && (
        <Typography
          variant='caption'
          color='text.secondary'
          component='p'
          sx={{ whiteSpace: 'nowrap' }}
        >
          {detail}
        </Typography>
      )}
    </TableCell>
  );
}

function ModelCell({ label }) {
  return (
    <TableCell sx={cellSx}>
      <StatusChip label={label} />
    </TableCell>
  );
}

// Website, Instant Form, Live Transfers, Keyley and the software products:
// all checkouts are Stripe links, matched to the agent's CRM email.
function CheckoutRow({ product, email }) {
  const href = purchaseHref(product, email);
  const unavailable = !href;
  return (
    <TableRow
      data-product={product.id}
      // full-bleed grey: the row fill runs to the block's edges
      sx={unavailable ? { bgcolor: 'background.muted' } : undefined}
    >
      <ProductCell
        id={product.id}
        title={product.listTitle || product.title}
        subtitle={product.subtitle}
        terms={product.terms}
        muted={unavailable}
      />
      <PriceCell
        price={unavailable ? null : product.price}
        unit={product.unit}
        note='Coming Monday'
      />
      <ModelCell label={PURCHASE_MODEL[product.unit]} />
      <TableCell sx={cellSx}>
        {unavailable ? (
          <Button
            disabled
            sx={{ ...ctaSx, '&.Mui-disabled': { bgcolor: 'action.selected' } }}
          >
            {product.cta}
          </Button>
        ) : (
          <Button
            variant={product.featured ? 'contained' : 'text'}
            color={product.featured ? 'action' : 'primary'}
            href={href}
            target='_blank'
            rel='noopener noreferrer'
            endIcon={arrow}
            sx={product.featured ? ctaSx : quietCtaSx}
          >
            {product.cta}
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}

// Aged and Banked: the lowest price across their segments and how many are
// in stock. Exact prices are picked per state and tier in the browser.
function InventoryRow({ product, summary }) {
  const empty = summary.available === 0;
  // On its own line under the price, so it never lengthens the description.
  const stock =
    summary.available == null
      ? null
      : `${summary.available.toLocaleString()} available`;
  return (
    <TableRow data-product={product.id}>
      <ProductCell
        id={product.id}
        title={product.title}
        subtitle={product.subtitle}
        terms={product.terms}
      />
      <PriceCell
        from
        price={summary.price}
        unit='lead'
        note='View pricing'
        loading={summary.loading}
        detail={stock}
      />
      <ModelCell label={PURCHASE_MODEL.lead} />
      <TableCell sx={cellSx} aria-live='polite'>
        {summary.loading ? (
          <Skeleton variant='rounded' height={40} />
        ) : empty ? (
          <Button disabled sx={ctaSx}>
            None available right now
          </Button>
        ) : (
          <Button
            component={RouterLink}
            to={storePath(summary.segmentKey)}
            endIcon={arrow}
            sx={quietCtaSx}
          >
            {product.cta}
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}

export default function Purchase() {
  const email = useSelector((state) => state.user.user?.email);
  const inventory = useMarketplaceInventory();

  return (
    <MarketplacePage>
      <Stack spacing={4}>
        <MarketplaceHeader subtitle='Find your next opportunity.' />

        <Box
          sx={{
            overflowX: 'auto',
            bgcolor: 'background.paper',
            borderRadius: 2,
          }}
        >
          <Table
            aria-label='Marketplace products'
            sx={{
              minWidth: 760,
              tableLayout: 'fixed',
              // the block's edge closes the list: no extra space above the
              // first label or line under the last row
              '& tbody tr:first-of-type > td': { pt: 2 },
              '& tbody tr:last-of-type > *': { borderBottom: 'none' },
            }}
          >
            <colgroup>
              {COLUMNS.map((width, i) => (
                <col key={i} style={{ width }} />
              ))}
            </colgroup>
            <TableBody>
              <SectionRow label='New leads & live calls' />
              {LEAD_PRODUCTS.map((product) => (
                <CheckoutRow key={product.id} product={product} email={email} />
              ))}
              <SectionRow label='Available inventory' />
              {INVENTORY_PRODUCTS.map((product) => (
                <InventoryRow
                  key={product.id}
                  product={product}
                  summary={summarizeInventory(
                    inventory.bySegment,
                    product.segments,
                  )}
                />
              ))}
              <SectionRow label='Software & automation' />
              {SOFTWARE_PRODUCTS.map((product) => (
                <CheckoutRow key={product.id} product={product} email={email} />
              ))}
            </TableBody>
          </Table>
        </Box>
      </Stack>
    </MarketplacePage>
  );
}
