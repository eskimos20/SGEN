import { EFFORT_COLORS, formatDurationLabel, buildTableRows } from './intervalUtils';

/**
 * The found/planned intervals with recovery rows — the split that Save
 * writes to Intervals.icu. Presentational.
 */
const EffortTable = ({ efforts, timeData, values, searchType }) => (
  <>
    <table className="w-full text-xs">
      <thead>
        <tr className="border-b border-gray-200">
          <th className="text-left py-1.5 px-2 font-medium text-gray-500">#</th>
          <th className="text-right py-1.5 px-2 font-medium text-gray-500">
            Avg {searchType === 'watts' ? 'W' : 'bpm'}
          </th>
          <th className="text-right py-1.5 px-2 font-medium text-gray-500">Duration</th>
          <th className="text-right py-1.5 px-2 font-medium text-gray-500">Start</th>
        </tr>
      </thead>
      <tbody>
        {buildTableRows(efforts, timeData, values).map((effort) => {
          const startTimeSec = timeData[effort.start_index] || 0;
          const { idx, recovery } = effort;
          return (
            <tr key={`${recovery ? 'r' : 'w'}${effort.start_index}`}
              className={`border-b border-gray-100 last:border-b-0 ${recovery ? 'bg-gray-50/70 text-gray-400' : ''}`}>
              <td className="py-1.5 px-2">
                {recovery ? (
                  <span className="text-[10px] font-medium uppercase tracking-wide text-gray-400">Recovery</span>
                ) : (
                  <span
                    className="inline-flex items-center justify-center w-5 h-5 rounded text-white text-[10px] font-bold"
                    style={{ backgroundColor: EFFORT_COLORS[idx % EFFORT_COLORS.length].replace('0.30', '0.85') }}
                  >
                    {idx + 1}
                  </span>
                )}
              </td>
              <td className={`py-1.5 px-2 text-right ${recovery ? 'text-gray-500' : 'font-semibold text-gray-900'}`}>
                {Math.round(effort.average)}
              </td>
              <td className="py-1.5 px-2 text-right text-gray-500">
                {formatDurationLabel(effort.duration)}
              </td>
              <td className="py-1.5 px-2 text-right text-gray-500">
                {formatDurationLabel(Math.round(startTimeSec))}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>

    <p className="text-[10px] text-blue-600 italic">These intervals will be applied when you click Save</p>
  </>
);

export default EffortTable;
