// Loading state: the FEX mark with its two tiles settling in one after the
// other while a hairline rule reads beneath them. Full-screen by default (app
// boot, route chunks); `inline` fills the surrounding section instead, for
// data loads inside a page. Plain styles (no MUI theme) so it also works in
// the root error boundary, which renders outside the app's ThemeProvider.

const BLUE = '#233dff';
const NAVY = '#050a30';
const CYCLE = '1.2s'; // one full loop of the tiles + rule

const css = `
.fex-loader {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #ffffff;
  z-index: 1300;
}
.fex-loader--inline {
  position: relative;
  inset: auto;
  width: 100%;
  background: transparent;
  z-index: auto;
}
.fex-loader--sm .fex-loader__inner { gap: 14px; }
.fex-loader--sm .fex-loader__mark { width: 36px; height: 36px; }
.fex-loader__caption {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.43;
  color: rgba(5, 10, 48, 0.6);
  text-align: center;
}
.fex-loader__inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 22px;
  opacity: 0;
  animation: fex-loader-in 320ms ease-out 140ms forwards;
}
.fex-loader__mark { width: 56px; height: 56px; overflow: visible; }
.fex-loader__tile {
  transform-box: fill-box;
  transform-origin: center;
  animation: fex-loader-tile ${CYCLE} cubic-bezier(0.65, 0, 0.35, 1) infinite;
}
.fex-loader__tile--navy { --fex-from: translate(-3px, 9px); }
.fex-loader__tile--blue { --fex-from: translate(3px, -9px); animation-delay: 0.08s; }
.fex-loader__rule {
  position: relative;
  width: 64px;
  height: 1px;
  overflow: hidden;
  background: rgba(5, 10, 48, 0.12);
}
.fex-loader__rule::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 22px;
  height: 1px;
  background: ${BLUE};
  animation: fex-loader-rule ${CYCLE} cubic-bezier(0.65, 0, 0.35, 1) infinite;
}
.fex-loader__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
@keyframes fex-loader-in { to { opacity: 1; } }
@keyframes fex-loader-tile {
  0% { opacity: 0; transform: var(--fex-from); }
  24%, 72% { opacity: 1; transform: none; }
  92%, 100% { opacity: 0; transform: none; }
}
@keyframes fex-loader-rule {
  0% { transform: translateX(-22px); }
  100% { transform: translateX(64px); }
}
@media (prefers-reduced-motion: reduce) {
  .fex-loader__inner { animation: none; opacity: 1; }
  .fex-loader__tile, .fex-loader__rule::after { animation: none; }
  .fex-loader__rule::after { left: 21px; }
}
`;

const PageLoader = ({
  label = 'Loading',
  // Visible text under the mark; also announced, so it replaces `label`.
  caption,
  // Fill the parent section instead of covering the whole screen.
  inline = false,
  // 'sm' for tight spots such as cards and overlays.
  size = 'md',
  // Room the inline loader reserves so the page doesn't jump when it lands.
  minHeight = 240,
}) => (
  <div
    className={[
      'fex-loader',
      inline && 'fex-loader--inline',
      size === 'sm' && 'fex-loader--sm',
    ]
      .filter(Boolean)
      .join(' ')}
    style={inline ? { minHeight } : undefined}
    role='status'
    aria-live='polite'
  >
    <style>{css}</style>
    <div className='fex-loader__inner'>
      <svg
        className='fex-loader__mark'
        viewBox='-1 -16.99 95.87 95.87'
        aria-hidden='true'
        focusable='false'
      >
        <polygon
          className='fex-loader__tile fex-loader__tile--navy'
          fill={NAVY}
          points='8.629 27.006 0 61.89 34.895 61.89 43.524 27.006'
        />
        <polygon
          className='fex-loader__tile fex-loader__tile--blue'
          fill={BLUE}
          points='57.085 0 47.981 36.785 84.766 36.785 93.87 0'
        />
      </svg>
      <div className='fex-loader__rule' aria-hidden='true' />
      {caption ? (
        <p className='fex-loader__caption'>{caption}</p>
      ) : (
        <span className='fex-loader__sr'>{label}</span>
      )}
    </div>
  </div>
);

export default PageLoader;
