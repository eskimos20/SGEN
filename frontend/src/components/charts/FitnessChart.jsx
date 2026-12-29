import { useMemo } from 'react';
import { Activity } from 'lucide-react';
import { buildFitnessData, latestEntry } from './fitness/fitnessData';
import FitnessHeader from './fitness/FitnessHeader';
import CtlAtlChart from './fitness/CtlAtlChart';
import FormChart from './fitness/FormChart';
import HrvChart from './fitness/HrvChart';
import SleepChart from './fitness/SleepChart';

/**
 * Composition root for the fitness page charts — prepares the shared
 * row data once and hands it to each section.
 */
const FitnessChart = ({ wellness = [], athleteProfile = null }) => {
  const fitnessData = useMemo(() => buildFitnessData(wellness), [wellness]);
  const latestData = useMemo(() => latestEntry(fitnessData), [fitnessData]);

  const hasHrvData = fitnessData.some(d => d.hrv !== null || d.hrvSDNN !== null);
  const hasSleepData = fitnessData.some(d => d.sleepHours !== null);

  if (fitnessData.length === 0) {
    return (
      <div className="card-mobile">
        <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
          <Activity className="h-5 w-5 text-blue-600" />
          Fitness & Form
        </h2>
        <div className="text-center py-8 text-gray-500">
          No fitness data available for the selected period
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {latestData && <FitnessHeader latestData={latestData} />}

      <CtlAtlChart fitnessData={fitnessData} />
      <FormChart fitnessData={fitnessData} />

      {hasHrvData && <HrvChart fitnessData={fitnessData} athleteProfile={athleteProfile} />}
      {hasSleepData && <SleepChart fitnessData={fitnessData} />}
    </div>
  );
};

export default FitnessChart;
