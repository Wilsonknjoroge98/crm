import { useId } from 'react';
import {
  ACCENT,
  HAIRLINE,
  INK,
  INK_RULE,
  NEUTRAL,
  SLATE_MUTED,
  WHITE,
} from './tokens';
import './HeroHandoff.css';

/** A fictional, selected Website quote becomes an agent's first conversation.
 * No live activity, interactive controls, or delivery/verification guarantees.
 */
// In the SVG's pixel space (right edge = 560). The vertical run sits 122px
// from the scene's right edge, where the socket on the delivery slip is.
const THREAD = 'M160 150H426a12 12 0 0 1 12 12V312';

export default function HeroHandoff() {
  const captionId = useId();

  return (
    <figure
      className='fex-handoff'
      aria-labelledby={captionId}
      style={{
        '--handoff-ink': INK,
        '--handoff-slate': ACCENT,
        '--handoff-rule': HAIRLINE,
        '--handoff-paper': WHITE,
        '--handoff-neutral': NEUTRAL,
        '--handoff-body': SLATE_MUTED,
        '--handoff-on-ink-rule': INK_RULE,
      }}
    >
      <div className='fex-handoff__scene' aria-hidden='true'>
        {/* Drawn 1:1 in pixels and pinned to the right edge (xMaxYMin
            slice), so the trace meets the right-anchored delivery slip at
            every width. It starts under the quote and leaves it at the port. */}
        <svg
          className='fex-handoff__thread'
          viewBox='0 0 560 480'
          preserveAspectRatio='xMaxYMin slice'
          fill='none'
        >
          {/* A circuit-style trace: across, one rounded corner, down. */}
          <path className='fex-handoff__thread-path' d={THREAD} />
          {/* Data packets travelling the trace; parked when motion is reduced. */}
          <path
            className='fex-handoff__thread-packet'
            pathLength='100'
            d={THREAD}
          />
        </svg>

        {/* The payload, riding the vertical run of the trace. */}
        <span className='fex-handoff__payload fex-handoff__payload--premium'>
          $68/mo
        </span>
        <span className='fex-handoff__payload fex-handoff__payload--reason'>
          legacy
        </span>

        <span className='fex-handoff__annotation fex-handoff__annotation--start'>
          01 / Chosen by your lead
        </span>

        <div className='fex-handoff__folio'>
          <div className='fex-handoff__sheet fex-handoff__sheet--back' />
          {/* Outside the quote so its clip-path can't cut the port in half. */}
          <span className='fex-handoff__port' />
          <div className='fex-handoff__quote'>
            <div className='fex-handoff__eyebrow'>
              Example lead / quote record
            </div>
            <div className='fex-handoff__quote-title'>Leave a legacy.</div>
            <div className='fex-handoff__eyebrow fex-handoff__selected-label'>
              Selected plan
            </div>
            <div className='fex-handoff__coverage'>
              $68<span>/mo</span>
            </div>
            <div className='fex-handoff__plan'>Whole life · $25,000</div>
            <div className='fex-handoff__carrier'>A-rated carrier</div>
            <div className='fex-handoff__verified'>
              <svg viewBox='0 0 20 20' fill='none'>
                <path d='m5 10 3 3 7-7' />
              </svg>{' '}
              Phone verified
            </div>
          </div>
        </div>

        <div className='fex-handoff__delivery'>
          <span className='fex-handoff__socket' />
          <div className='fex-handoff__delivery-top'>
            <span className='fex-handoff__mark'>
              <img src='/icon.svg' alt='' />
            </span>
            <span className='fex-handoff__delivery-brand'>
              FEX Digital<span>Lead delivered</span>
            </span>
            <svg
              className='fex-handoff__arrival'
              viewBox='0 0 24 24'
              fill='none'
            >
              <path d='M5 12h14m-6-6 6 6-6 6' />
            </svg>
          </div>
          <div className='fex-handoff__delivery-name'>
            Margaret H. <span>· Ohio</span>
          </div>
          <div className='fex-handoff__delivery-summary'>
            Quote details in your CRM
          </div>
          <div className='fex-handoff__delivery-footer'>
            The plan. The premium. The reason.
          </div>
        </div>
        <span className='fex-handoff__annotation fex-handoff__annotation--end'>
          02 / In your hands
        </span>
      </div>
      {/* <figcaption className='fex-handoff__caption' id={captionId}>
        Illustrative Website lead.
        <span className='fex-handoff__sr-only'>
          {' '}
          A shopper compares quotes, selects $25,000 of whole-life coverage at
          $68 a month to leave a legacy, and verifies their phone. The selected
          quote details are delivered to the agent.
        </span>
      </figcaption> */}
    </figure>
  );
}
