/** TrainingPeaks-style hero metric — huge current value with the
 *  ride avg/max as a small line beneath. `flat` drops the card
 *  rounding/shadow for the edge-to-edge immersive layout. */
const HeroTile = ({ icon: Icon, label, value, unit, avg, max, sub, accent, valueStyle, big, flat }) => (
  <div className={`bg-white border border-gray-200 text-center px-2 py-1.5 flex flex-col justify-center ${flat ? '' : 'rounded-xl sm:shadow-sm'}`}>
    <div className="text-[10px] uppercase tracking-wider text-gray-400 font-medium flex items-center justify-center gap-1">
      <Icon size={11} className={accent || 'text-gray-400'} /> {label}
    </div>
    <div className={`${big ? 'text-4xl landscape:text-5xl' : 'text-3xl landscape:text-4xl'} font-bold tabular-nums ${accent || 'text-gray-900'}`} style={valueStyle}>
      {value ?? '—'}<span className="text-sm font-normal text-gray-400 ml-0.5">{unit}</span>
    </div>
    <div className="text-xs text-gray-400 tabular-nums">
      {sub ?? <>{avg ?? '—'} / {max ?? '—'}<span className="ml-1">avg/max</span></>}
    </div>
  </div>
);

export default HeroTile;
