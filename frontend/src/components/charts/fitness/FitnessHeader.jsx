import { formZone } from './fitnessData';

/** Today summary strip — fitness/fatigue/form plus HRV and resting HR
 *  when the day carries them. Form is the difference of the ROUNDED
 *  ctl/atl so it matches what intervals.icu shows for the same day. */
const FitnessHeader = ({ latestData }) => {
  const roundedCtl = Math.round(latestData.ctl);
  const roundedAtl = Math.round(latestData.atl);
  const roundedForm = roundedCtl - roundedAtl;
  const zone = formZone(roundedForm);

  return (
    <div className="card-mobile">
      <div className="flex flex-wrap items-center gap-6 text-sm">
        <div className="flex items-center gap-2">
          <span className="text-gray-500">{latestData.dateFormatted}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-gray-600">Fitness</span>
          <span className="font-bold text-blue-600">{roundedCtl}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-gray-600">Fatigue</span>
          <span className="font-bold text-purple-600">{roundedAtl}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-gray-600">Form</span>
          <span className={`font-bold ${zone.text}`}>
            {roundedForm > 0 ? '+' : ''}{roundedForm}
          </span>
          <span className={`text-xs px-2 py-0.5 rounded ${zone.badge}`}>
            {zone.zone}
          </span>
        </div>
        {latestData.hrv !== null && (
          <div className="flex items-center gap-2">
            <span className="text-gray-600">HRV</span>
            <span className="font-bold text-pink-600">{Math.round(latestData.hrv)}</span>
          </div>
        )}
        {latestData.restingHR !== null && (
          <div className="flex items-center gap-2">
            <span className="text-gray-600">RHR</span>
            <span className="font-bold text-red-500">{latestData.restingHR}</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default FitnessHeader;
