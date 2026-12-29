import PlannedEventStats from './PlannedEventStats';
import { useRef } from 'react';
import { Activity, X, Loader2, Trash2, Edit } from 'lucide-react';
import { useLockBodyScroll } from '../../utils/modalScrollLock';
import AddCalendarEntryModal from './AddCalendarEntryModal';
import { parseWorkoutName } from '../../utils/workoutUtils';
import { useEventEditing } from './eventDetail/useEventEditing';
import { usePreventOverscroll } from './eventDetail/usePreventOverscroll';
import ActivityEditForm from './eventDetail/ActivityEditForm';
import PlannedEventSections from './eventDetail/PlannedEventSections';
import CompletedActivitySection from './eventDetail/CompletedActivitySection';

// Categories that are editable events (not workouts)
const EDITABLE_EVENT_CATEGORIES = ['SICK', 'NOTE', 'HOLIDAY', 'INJURED', 'RACE_A', 'RACE_B', 'RACE_C', 'SEASON_START', 'WELLNESS'];

const isEditable = (event) =>
  event.isCompleted || (!event.isCompleted && event.category && EDITABLE_EVENT_CATEGORIES.includes(event.category));

/**
 * Event detail modal — composition of the edit form, the planned-event
 * sections and the completed-activity view. Editing state lives in
 * useEventEditing; overscroll prevention in usePreventOverscroll.
 */
const EventDetailModal = ({
  selectedEvent,
  activityDetails,
  detailsLoading,
  athleteProfile,
  isDeleting,
  onClose,
  onDeleteEvent,
  setActivities,
  setSelectedEvent,
  setActivityDetails,
  onIntervalsApplied
}) => {
  const contentRef = useRef(null);
  const findIntervalsRef = useRef(null);

  const {
    isEditing, showEditModal, setShowEditModal, isSaving, saveError,
    editFields, gear, activityTypes,
    startEditing, cancelEditing, saveChanges
  } = useEventEditing({
    selectedEvent, setActivities, setSelectedEvent, setActivityDetails,
    onIntervalsApplied, findIntervalsRef
  });

  // Lock background scroll and prevent pull-to-refresh while open
  useLockBodyScroll(!!selectedEvent);
  usePreventOverscroll(!!selectedEvent, contentRef);

  if (!selectedEvent) return null;

  const editable = isEditable(selectedEvent);
  const { mainName, shortDescription } = parseWorkoutName(selectedEvent.name);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl rounded-xl shadow-2xl w-full max-w-none sm:max-w-4xl h-[85vh] sm:h-[85vh] sm:max-h-[90vh] overflow-hidden flex flex-col pt-4 sm:pt-0" style={{ overscrollBehavior: 'contain' }}>
        {/* Modal Header */}
        <div className="border-b border-gray-200 bg-gray-50 flex-shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 p-4 pt-2 sm:pt-4">
            {/* Action buttons — own row on mobile (top-right), right side on desktop */}
            <div className="flex items-center justify-end gap-2 flex-shrink-0 order-first sm:order-last">
              {editable && (
                <button
                  onClick={() => isEditing ? cancelEditing() : startEditing()}
                  className={`p-2 rounded-lg transition-colors ${isEditing ? 'bg-blue-100 text-blue-700' : 'hover:bg-blue-100 text-blue-600'}`}
                  title={isEditing ? 'Cancel editing' : (selectedEvent.isCompleted ? 'Edit activity' : 'Edit event')}
                >
                  <Edit className="h-5 w-5" />
                </button>
              )}
              <button
                onClick={onDeleteEvent}
                disabled={isDeleting}
                className="p-2 hover:bg-red-100 text-red-600 rounded-lg transition-colors disabled:opacity-50"
                title="Delete workout"
              >
                {isDeleting ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Trash2 className="h-5 w-5" />
                )}
              </button>
              <button
                onClick={onClose}
                className="p-2 hover:bg-gray-200 rounded-lg transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex items-center gap-3 min-w-0 flex-1 order-last sm:order-first">
              <Activity className="h-6 w-6 text-primary-600 flex-shrink-0" />
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-bold text-gray-900 break-words">{mainName}</h2>
                {shortDescription && (
                  <p className="text-sm text-gray-600 font-medium mt-1 break-words">{shortDescription}</p>
                )}
                <p className="text-sm text-gray-500 mt-2">
                  {new Date(selectedEvent.start_date_local).toLocaleDateString('en-US', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                  })}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Content */}
        <div ref={contentRef} className="p-4 overflow-y-auto flex-1 flex flex-col" style={{ overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}>
          {editable && isEditing && (
            <ActivityEditForm
              selectedEvent={selectedEvent}
              activityDetails={activityDetails}
              editFields={editFields}
              gear={gear}
              activityTypes={activityTypes}
              findIntervalsRef={findIntervalsRef}
            />
          )}
          <PlannedEventStats selectedEvent={selectedEvent} athleteProfile={athleteProfile} />

          {!selectedEvent.isCompleted && (
            <PlannedEventSections selectedEvent={selectedEvent} athleteProfile={athleteProfile} />
          )}

          {selectedEvent.isCompleted && !isEditing && (
            <div className="mb-6">
              <CompletedActivitySection
                detailsLoading={detailsLoading}
                activityDetails={activityDetails}
                selectedEvent={selectedEvent}
                athleteProfile={athleteProfile}
              />
            </div>
          )}

          {/* Description - only for planned events */}
          {!selectedEvent.isCompleted && selectedEvent.description && (
            <div className="mb-6">
              <h3 className="text-sm font-semibold text-gray-700 mb-2">Description</h3>
              <div className="bg-gray-50 rounded-lg p-4 text-sm text-gray-700 whitespace-pre-wrap">
                {selectedEvent.description}
              </div>
            </div>
          )}

        </div>

        {/* Sticky footer - Save/Cancel */}
        {editable && isEditing && (
          <div className="border-t border-gray-200 bg-gray-50 px-4 py-3 flex-shrink-0 flex items-center justify-end gap-2">
            {saveError && (
              <span className="mr-auto text-sm text-red-600">{saveError}</span>
            )}
            <button
              onClick={cancelEditing}
              className="px-4 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-colors font-medium text-sm"
            >
              Cancel
            </button>
            <button
              onClick={saveChanges}
              disabled={isSaving}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium text-sm disabled:opacity-50 flex items-center gap-1.5"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : 'Save'}
            </button>
          </div>
        )}
      </div>

      {/* Edit Modal for Custom Events */}
      {showEditModal && (
        <AddCalendarEntryModal
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          onCreated={() => {
            setShowEditModal(false);
            if (onIntervalsApplied) {
              onIntervalsApplied();
            }
          }}
          entryType={{ category: selectedEvent.category }}
          editEvent={selectedEvent}
          athleteProfile={athleteProfile}
        />
      )}
    </div>
  );
};

export default EventDetailModal;
