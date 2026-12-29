import { Activity, ChevronDown, ChevronUp, Loader2 } from 'lucide-react';
import FitnessChart from '../charts/FitnessChart';
import PowerCurveHistoryChart from '../charts/PowerCurveHistoryChart';
import BestAllTimeCurveChart from '../charts/BestAllTimeCurveChart';

/** Collapsible Fitness & Form block — period slider (fetches only on
 *  release), the wellness charts, the period power curve and the
 *  all-time records curve. */
const FitnessFormSection = ({
  isExpanded, onToggle,
  sliderValue, onSliderChange, onSliderCommit,
  loadingWellness, wellnessData, athleteProfile,
  loadingPowerCurve, powerCurveHistory,
  powerRecords, paceRecords,
}) => (
  <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
    <div className="mb-4">
      <div
        className="flex items-center justify-between cursor-pointer hover:opacity-80 transition-opacity"
        onClick={onToggle}
      >
        <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
          <Activity className="h-5 w-5 text-blue-600" />
          Fitness & Form
        </h2>
        {isExpanded ? (
          <ChevronUp className="h-5 w-5 text-gray-600" />
        ) : (
          <ChevronDown className="h-5 w-5 text-gray-600" />
        )}
      </div>
    </div>

    {isExpanded && (
      <div className="space-y-6">
        <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
          <label htmlFor="fitness-period-slider" className="text-sm font-medium text-gray-600 flex-shrink-0">
            Period: {Math.round(sliderValue / 30)} months
          </label>
          <input
            id="fitness-period-slider"
            type="range"
            min="30"
            max="1095"
            step="30"
            value={sliderValue}
            onChange={(e) => onSliderChange(parseInt(e.target.value, 10))}
            onMouseUp={(e) => onSliderCommit(parseInt(e.target.value, 10))}
            onTouchEnd={(e) => onSliderCommit(parseInt(e.target.value, 10))}
            onKeyUp={(e) => {
              if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                onSliderCommit(parseInt(e.currentTarget.value, 10));
              }
            }}
            className="flex-1 max-w-[300px]"
          />
        </div>
        {loadingWellness ? (
          <div className="flex items-center justify-center py-6 text-sm text-gray-500">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600 mr-2" />
            Loading fitness data...
          </div>
        ) : wellnessData.length > 0 ? (
          <FitnessChart
            wellness={wellnessData}
            athleteProfile={athleteProfile}
          />
        ) : (
          <div className="py-5 text-center text-sm text-gray-500">No fitness or wellness data for this period.</div>
        )}

        {/* Power Curve for the searched period */}
        {!loadingPowerCurve && powerCurveHistory && (
          <div className="pt-6 border-t border-gray-200">
            <PowerCurveHistoryChart powerCurveHistory={powerCurveHistory} title="Power Curve for Period" />
          </div>
        )}
        {loadingPowerCurve && (
          <div className="pt-6 border-t border-gray-200">
            <div className="flex items-center justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin text-orange-600" />
              <span className="ml-2 text-sm text-gray-500">Loading power curve data...</span>
            </div>
          </div>
        )}

        {/* Best All Time records curve — all-time, independent of search */}
        {((powerRecords || []).length > 0 || (paceRecords || []).length > 0) && (
          <div className="pt-6 border-t border-gray-200">
            <BestAllTimeCurveChart powerRecords={powerRecords} paceRecords={paceRecords} />
          </div>
        )}
      </div>
    )}
  </div>
);

export default FitnessFormSection;
