// Full-screen loading state: the FEX mark on a blank page. The two tiles
// settle in one after the other while a hairline rule reads beneath them.
// Plain styles (no MUI theme) so it also works in the root error boundary,
// which renders outside the app's ThemeProvider.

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

const PageLoader = ({ label = 'Loading' }) => (
  <div className='fex-loader' role='status' aria-live='polite'>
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
      <span className='fex-loader__sr'>{label}</span>
    </div>
  </div>
);

export default PageLoader;
