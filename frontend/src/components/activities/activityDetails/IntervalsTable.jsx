import { Timer } from 'lucide-react';

const INTERVAL_BADGE = {
  WORK: 'bg-blue-200 text-blue-800',
  RECOVERY: 'bg-green-200 text-green-800',
  REST: 'bg-green-200 text-green-800'
};

const rowClass = (type) => {
  if (type === 'WORK') return 'bg-blue-50';
  if (type === 'RECOVERY' || type === 'REST') return 'bg-green-50';
  return 'bg-white';
};

const hrrClass = (hrr) => {
  if (hrr > 30) return 'text-green-600';
  if (hrr > 20) return 'text-yellow-600';
  return 'text-red-600';
};

/** Every interval of the activity with watts and the HR curve through it
 *  (start/end/avg plus heart-rate recovery on rest rows). */
const IntervalsTable = ({ intervals, workCount, formatDuration }) => (
  <div>
    <h4 className="font-medium text-gray-900 mb-3 flex items-center gap-2">
      <Timer className="h-4 w-4" />
      All Intervals ({intervals.length})
      {workCount > 0 && <span className="text-sm text-gray-500">({workCount} work)</span>}
    </h4>
    <div>
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-white">
            <th className="text-left py-2 px-1 font-medium text-gray-600 text-xs">Type</th>
            <th className="text-left py-2 px-1 font-medium text-gray-600 text-xs">Duration</th>
            <th className="text-right py-2 px-1 font-medium text-gray-600 text-xs">Avg W</th>
            <th className="text-right py-2 px-1 font-medium text-gray-600 text-xs">Start HR</th>
            <th className="text-right py-2 px-1 font-medium text-gray-600 text-xs">End HR</th>
            <th className="text-right py-2 px-1 font-medium text-gray-600 text-xs">Avg HR</th>
            <th className="text-right py-2 px-1 font-medium text-gray-600 text-xs">HRR</th>
          </tr>
        </thead>
        <tbody>
          {intervals.map((interval, idx) => {
            const isRest = interval.type === 'RECOVERY' || interval.type === 'REST';
            const hrr = isRest && interval.hrr != null ? interval.hrr : null;
            return (
              <tr key={idx} className={`border-t border-gray-100 ${rowClass(interval.type)}`}>
                <td className="py-2 px-1">
                  <span className={`text-xs px-1 py-0.5 rounded ${INTERVAL_BADGE[interval.type] || 'bg-gray-200 text-gray-800'}`}>
                    {interval.type || 'SEG'}
                  </span>
                </td>
                <td className="py-2 px-1 text-xs">{formatDuration(interval.elapsed_time || interval.moving_time)}</td>
                <td className="py-2 px-1 text-right font-medium text-blue-600 text-xs">
                  {interval.average_watts ? Math.round(interval.average_watts) : '-'}
                </td>
                <td className="py-2 px-1 text-right text-red-400 text-xs">
                  {interval.start_hr ? Math.round(interval.start_hr) : '-'}
                </td>
                <td className="py-2 px-1 text-right text-red-400 text-xs">
                  {interval.end_hr ? Math.round(interval.end_hr) : '-'}
                </td>
                <td className="py-2 px-1 text-right font-medium text-red-600 text-xs">
                  {interval.average_heartrate ? Math.round(interval.average_heartrate) : '-'}
                </td>
                <td className="py-2 px-1 text-right text-xs">
                  {hrr !== null ? (
                    <span className={`font-medium ${hrrClass(hrr)}`}>
                      {hrr}
                    </span>
                  ) : '-'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

export default IntervalsTable;
