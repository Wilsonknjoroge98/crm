// HeroConversation.jsx
// The hero art: a native rebuild of Gloria's Instagram cover (Dec 2026).
// A delivered lead (1) gets an automatic text from the agent's Sendblue line
// and books a call, and (2) lands in the agent's CRM. Flat hairlines, one
// blue accent (the logo's), no motion. Every colour comes from the app
// theme by way of tokens.js, passed in as CSS variables.
import { useId } from 'react';
import {
  BRAND_BLUE,
  HAIRLINE,
  HAIRLINE_STRONG,
  INK,
  NEUTRAL,
  SLATE_MUTED,
  SLATE_REFERENCE,
  WHITE,
} from './tokens';
import './HeroConversation.css';

function Chevron({ direction = 'right' }) {
  return (
    <svg
      className={`fex-convo__chevron fex-convo__chevron--${direction}`}
      viewBox='0 0 10 10'
      fill='none'
    >
      <path d='M3 1.5 6.5 5 3 8.5' />
    </svg>
  );
}

function CalendarGlyph() {
  return (
    <svg className='fex-convo__cal-icon' viewBox='0 0 20 20' fill='none'>
      <rect x='2.5' y='4' width='15' height='13' rx='2.5' />
      <path d='M2.5 8.5h15M6.5 2.5v3M13.5 2.5v3' />
    </svg>
  );
}

/** Illustrative only: a fictional lead, no live data, nothing to click. */
export default function HeroConversation() {
  const captionId = useId();

  return (
    <figure
      className='fex-convo'
      aria-labelledby={captionId}
      style={{
        '--convo-ink': INK,
        '--convo-blue': BRAND_BLUE,
        '--convo-rule': HAIRLINE,
        '--convo-rule-strong': HAIRLINE_STRONG,
        '--convo-paper': WHITE,
        '--convo-neutral': NEUTRAL,
        '--convo-muted': SLATE_MUTED,
        '--convo-quiet': SLATE_REFERENCE,
      }}
    >
      <div className='fex-convo__scene' aria-hidden='true'>
        {/* The phone outline sits behind its messages in the right column. */}
        <div className='fex-convo__phone'>
          <span className='fex-convo__notch' />
        </div>

        <span className='fex-convo__chip'>
          {/* The Sendblue mark from the integrations row, cropped to the
              mark and muted to grey: a label, not a logo placement. */}
          <span className='fex-convo__chip-mark'>
            <img src='/integrations/sendblue.svg' alt='' />
          </span>
          Texts from your Sendblue line
        </span>

        <div className='fex-convo__card'>
          <div className='fex-convo__card-top'>
            <span className='fex-convo__mark'>
              <img src='/icon.svg' alt='' />
            </span>
            <span className='fex-convo__brand'>
              FEX Digital
              <span>Lead delivered</span>
            </span>
            <span className='fex-convo__tag'>Exclusive</span>
          </div>
          <div className='fex-convo__name'>Margaret H.</div>
          <dl className='fex-convo__meta'>
            <div>
              <dt>State</dt>
              <dd>OH</dd>
            </div>
            <div>
              <dt>Age</dt>
              <dd>67</dd>
            </div>
            <div>
              <dt>Plan</dt>
              <dd>Picked</dd>
            </div>
          </dl>
        </div>

        {/* (1) Lead card to the first text. */}
        <div className='fex-convo__link fex-convo__link--one'>
          <span className='fex-convo__dot' />
          <span className='fex-convo__dots fex-convo__dots--x' />
          <Chevron />
          <span className='fex-convo__step'>1</span>
        </div>

        <div className='fex-convo__bubble fex-convo__bubble--out'>
          Hi Margaret, want to go over the plan you picked?
        </div>
        <div className='fex-convo__sent'>Sent automatically</div>
        <div className='fex-convo__bubble fex-convo__bubble--in'>
          Yes! Thursday at 4 works.
        </div>

        {/* Her reply becomes a booked call. */}
        <div className='fex-convo__booking'>
          <span className='fex-convo__elbow'>
            <span className='fex-convo__dot' />
            <span className='fex-convo__dots fex-convo__dots--y' />
            <span className='fex-convo__elbow-run'>
              <span className='fex-convo__dots fex-convo__dots--x' />
              <Chevron />
            </span>
          </span>
          <span className='fex-convo__pill'>
            <CalendarGlyph />
            Thu · 4:00 PM
          </span>
        </div>

        {/* (2) Lead card down into the CRM. */}
        <div className='fex-convo__link fex-convo__link--two'>
          <span className='fex-convo__dot' />
          <span className='fex-convo__dots fex-convo__dots--y' />
          <Chevron direction='down' />
          <span className='fex-convo__step'>2</span>
        </div>

        <div className='fex-convo__crm'>
          <div className='fex-convo__crm-rail'>
            <span />
            <span />
            <span />
          </div>
          <div className='fex-convo__crm-body'>
            <div className='fex-convo__crm-head'>CRM</div>
            <div className='fex-convo__crm-row'>
              <span className='fex-convo__crm-dot' />
              Margaret H.
            </div>
            <div className='fex-convo__crm-row'>
              <span className='fex-convo__crm-dot' />
              <span className='fex-convo__crm-bar' />
            </div>
            <div className='fex-convo__crm-row'>
              <span className='fex-convo__crm-dot' />
              <span className='fex-convo__crm-bar' />
            </div>
          </div>
        </div>

        <span className='fex-convo__field'>Text message</span>
      </div>
      <figcaption className='fex-convo__sr-only' id={captionId}>
        Illustrative Website lead. A lead card for Margaret H., state Ohio, age
        67, plan picked, delivered by FEX Digital. First, your Sendblue line
        texts her automatically, asking to go over the plan she picked; she
        replies that Thursday at 4 works, and the call is booked for Thursday at
        4:00 PM. Second, the lead lands in your CRM.
      </figcaption>
    </figure>
  );
}
