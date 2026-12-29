import { Settings } from 'lucide-react';
import SingleThumbSlider from '../../ui/SingleThumbSlider';

/**
 * Deload week, schedule frequency and progressive-load settings.
 * Presentational — all state mutations go through the handlers.
 */
const DeloadSection = ({ config, weekParitySelected, onDeloadToggle, onDeloadPatch,
                         onWeekParityChange, onProgressiveToggle }) => (
  <div className="bg-gray-50 rounded-xl p-3 sm:p-5 border-0 sm:border sm:border-gray-200 -mx-4 sm:mx-0 px-4 sm:px-5">
    <h3 className="text-base sm:text-lg font-semibold text-gray-800 mb-3 flex items-center gap-2">
      <Settings className="h-5 w-5 text-blue-600" />
      Deload Week
    </h3>
    <p className="text-xs sm:text-sm text-gray-600 mb-3 sm:mb-4">
      Plan recovery weeks with endurance-only workouts and reduced volume.
    </p>

    <div className="flex flex-col items-start gap-3">
      <label className="flex items-center gap-2 cursor-pointer flex-shrink-0">
        <div
          onClick={() => onDeloadToggle(!(config.deloadWeek?.enabled || false))}
          className={`w-5 h-5 rounded flex items-center justify-center border-2 flex-shrink-0 transition-colors ${
            config.deloadWeek?.enabled
              ? 'bg-blue-600 border-blue-600'
              : 'bg-white border-gray-300'
          }`}
        >
          {config.deloadWeek?.enabled && (
            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          )}
        </div>
        <span className="text-sm font-medium text-gray-700">Enable Deload Week</span>
      </label>
      {config.deloadWeek?.enabled && (
        <div className="w-full max-w-xs flex flex-col gap-2">
          <span className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded-lg text-sm font-medium self-start">{config.deloadWeek?.deloadPercent ?? 60}%</span>
          <SingleThumbSlider
            min={0}
            max={100}
            step={5}
            value={config.deloadWeek?.deloadPercent ?? 60}
            onChange={(val) => onDeloadPatch({ deloadPercent: Number(val) })}
            unit="%"
            hideBadge
          />
        </div>
      )}
    </div>

    {config.deloadWeek?.enabled && (
      <div className="mt-4">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Position
        </label>
        <select
          value={config.deloadWeek?.position || 'start'}
          onChange={(e) => onDeloadPatch({ position: e.target.value })}
          className="w-full max-w-xs px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
        >
          <option value="start">Beginning of Period</option>
          <option value="end">End of Period</option>
        </select>
        <p className="text-xs text-gray-500 mt-2">
          Choose where the deload week sits within each cycle.
        </p>
      </div>
    )}

    {config.deloadWeek?.enabled && (
      <div className="mt-4">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Cycle
        </label>
        <select
          value={config.deloadWeek?.buildWeeks || 3}
          onChange={(e) => onDeloadPatch({ buildWeeks: Number(e.target.value) })}
          className="w-full max-w-xs px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
        >
          <option value={2}>2 build / 1 deload</option>
          <option value={3}>3 build / 1 deload</option>
          <option value={4}>4 build / 1 deload</option>
        </select>
        <p className="text-xs text-gray-500 mt-2">
          Repeat this pattern for the entire period.
        </p>
      </div>
    )}

    {!config.deloadWeek?.enabled && (
      <div className="mt-4">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Schedule Frequency
        </label>
        <select
          value={config.weekParity || 'all'}
          onChange={(e) => onWeekParityChange(e.target.value)}
          className="w-full max-w-xs px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
        >
          <option value="all">Every week</option>
          <option value="even">Even weeks only</option>
          <option value="odd">Odd weeks only</option>
        </select>
        <p className="text-xs text-gray-500 mt-2">
          Schedule workouts only on even or odd ISO week numbers (e.g. weeks 45, 47, 49).
        </p>
      </div>
    )}

    <div className="mt-4">
      <label className="flex items-center gap-2 cursor-pointer">
        <div
          onClick={() => {
            if (weekParitySelected) return;
            onProgressiveToggle();
          }}
          className={`w-5 h-5 rounded flex items-center justify-center border-2 flex-shrink-0 transition-colors ${
            weekParitySelected ? 'opacity-50 cursor-not-allowed ' : ''
          }${
            config.progressiveWeekLoad
              ? 'bg-blue-600 border-blue-600'
              : 'bg-white border-gray-300'
          }`}
        >
          {config.progressiveWeekLoad && (
            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          )}
        </div>
        <span className="text-sm font-medium text-gray-700">Enable Progressive Week Load</span>
      </label>
      <p className="text-xs text-gray-500 mt-2">
        {weekParitySelected
          ? 'Not available when scheduling every other week – the schedule is generated without progression.'
          : 'Gradually increase load across build weeks (low → higher → highest), then reset after each deload.'}
      </p>
    </div>
  </div>
);

export default DeloadSection;
