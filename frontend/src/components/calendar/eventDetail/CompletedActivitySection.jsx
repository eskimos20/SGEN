import { Loader2 } from 'lucide-react';
import ActivityDetailsView from '../../activities/ActivityDetailsView';
import { formatDuration } from '../../../utils/dataUtils';

/**
 * The completed-activity detail body: loading, incomplete-mirror and
 * missing-data states around ActivityDetailsView.
 */
const CompletedActivitySection = ({ detailsLoading, activityDetails, selectedEvent, athleteProfile }) => {
  if (detailsLoading) {
    return (
      <div className="bg-gray-50 rounded-lg p-4">
        <div className="flex items-center justify-center h-48">
          <Loader2 className="h-6 w-6 animate-spin text-green-600" />
          <span className="ml-2 text-sm text-gray-500">Loading activity data...</span>
        </div>
      </div>
    );
  }

  if (activityDetails?.incomplete) {
    return (
      <div className="bg-amber-50 rounded-lg p-4 text-center">
        <div className="text-amber-700">
          <p className="font-medium">Activity data not available</p>
          <p className="text-sm mt-1">{activityDetails.incompleteReason || 'This activity has not been fully synced in Intervals.icu'}</p>
          <p className="text-xs mt-2 text-amber-600">Connect your device/app directly to Intervals.icu to resolve this (e.g. Zwift, Garmin, Polar, Suunto, Wahoo).</p>
        </div>
      </div>
    );
  }

  if (activityDetails) {
    return (
      <ActivityDetailsView
        details={activityDetails}
        activity={selectedEvent}
        formatDuration={formatDuration}
        athleteProfile={athleteProfile}
      />
    );
  }

  return (
    <div className="bg-gray-50 rounded-lg p-4">
      <div className="flex items-center justify-center h-24 text-gray-400 text-sm">
        No activity data available
      </div>
    </div>
  );
};

export default CompletedActivitySection;
