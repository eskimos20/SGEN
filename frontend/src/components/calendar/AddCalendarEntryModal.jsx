import { X, Loader2 } from 'lucide-react';
import { useLockBodyScroll } from '../../utils/modalScrollLock';
import FileImportSection from './addCalendarEntry/FileImportSection';
import { useCalendarEntryForm } from './addCalendarEntry/useCalendarEntryForm';
import {
  SPORT_TYPES, SUB_TYPES, CATEGORY_LABELS,
  isWorkoutCategory, isRaceCategory, isDateRangeCategory,
} from './addCalendarEntry/entryCategories';

const inputCls = 'w-full px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm';

/** Modal for adding or editing a calendar entry — the form state and
 *  payload rules live in useCalendarEntryForm/eventPayload; this is
 *  only the layout. */
const AddCalendarEntryModal = ({ isOpen, onClose, entryType, date, onCreated, editEvent }) => {
  useLockBodyScroll(isOpen);

  const { form, set, file, handleFile, isSubmitting, error, handleSubmit, handleClose } =
    useCalendarEntryForm({ entryType, date, editEvent, onCreated, onClose });

  if (!isOpen || !entryType) return null;

  const category = entryType.category;
  const showWorkoutFields = isWorkoutCategory(category);
  const showRaceFields = isRaceCategory(category);
  const showDateRangeFields = isDateRangeCategory(category);
  const requiresFile = entryType.requiresFile || showWorkoutFields || showRaceFields;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-0 sm:p-4">
      <div className="bg-white sm:rounded-2xl shadow-2xl w-full max-w-none sm:max-w-4xl overflow-hidden flex flex-col h-[85vh] sm:h-auto sm:max-h-[90vh] rounded-t-2xl sm:rounded-t-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-3 sm:px-5 py-3 sm:py-4 bg-blue-600 flex-shrink-0 sm:rounded-t-2xl">
          <h3 className="text-sm sm:text-lg font-semibold text-white truncate pr-4">
            {editEvent ? `Edit ${CATEGORY_LABELS[category] || 'Event'}` : (CATEGORY_LABELS[category] || 'Add Calendar Entry')}
          </h3>
          <button onClick={handleClose} className="p-1.5 hover:bg-blue-700 rounded-lg transition-colors flex-shrink-0">
            <X className="h-5 w-5 text-white" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-3 sm:space-y-4 overflow-y-auto flex-1">
          {/* Category + Name row */}
          <div className="grid grid-cols-1 sm:flex sm:gap-3 gap-3">
            <div className="sm:w-36">
              <label className="block text-xs font-medium text-gray-500 mb-1">Category</label>
              <div className="px-3 py-2 bg-gray-100 rounded-lg text-sm text-gray-700 font-medium">
                {CATEGORY_LABELS[category] || category}
              </div>
            </div>
            <div className="flex-1">
              <label className="block text-xs font-medium text-gray-500 mb-1">Name</label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => set('name')(e.target.value)}
                placeholder="Name"
                className={inputCls}
              />
            </div>
          </div>

          {/* Sport + Indoor (workout/race only) */}
          {(showWorkoutFields || showRaceFields) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-gray-500 mb-1">Sport</label>
                <select
                  value={form.sport}
                  onChange={(e) => set('sport')(e.target.value)}
                  className={`${inputCls} bg-white`}
                >
                  {SPORT_TYPES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 mb-2 cursor-pointer flex-shrink-0">
                <input
                  type="checkbox"
                  checked={form.indoor}
                  onChange={(e) => set('indoor')(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300"
                />
                <span className="text-sm text-gray-700">Indoor</span>
              </label>
            </div>
          )}

          {/* Date + Time */}
          {!showDateRangeFields && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-gray-500 mb-1">Date</label>
                <input
                  type="date"
                  value={form.entryDate}
                  onChange={(e) => set('entryDate')(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="sm:w-32">
                <label className="block text-xs font-medium text-gray-500 mb-1">Time</label>
                <input
                  type="time"
                  value={form.entryTime}
                  onChange={(e) => set('entryTime')(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {/* Date Range for HOLIDAY, SICK, INJURED, NOTE */}
          {showDateRangeFields && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-gray-500 mb-1">Start Date</label>
                <input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => set('startDate')(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="flex-1">
                <label className="block text-xs font-medium text-gray-500 mb-1">End Date</label>
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => set('endDate')(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {/* Duration + Load + Sub Type */}
          {(showWorkoutFields || showRaceFields) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-gray-500 mb-1">Duration</label>
                <input
                  type="text"
                  value={form.duration}
                  onChange={(e) => set('duration')(e.target.value)}
                  placeholder="1h 30m"
                  className={inputCls}
                />
              </div>
              <div className="sm:w-36">
                <label className="block text-xs font-medium text-gray-500 mb-1">Load</label>
                <input
                  type="number"
                  value={form.load}
                  onChange={(e) => set('load')(e.target.value)}
                  placeholder="—"
                  min="0"
                  className={inputCls}
                />
              </div>
              <div className="sm:w-36">
                <label className="block text-xs font-medium text-gray-500 mb-1">Sub Type</label>
                <select
                  value={form.subType}
                  onChange={(e) => set('subType')(e.target.value)}
                  className={`${inputCls} bg-white`}
                >
                  {SUB_TYPES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Show on fitness line (workout only) */}
          {showWorkoutFields && (
            <div className="flex items-center justify-end">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.showOnFitnessLine}
                  onChange={(e) => set('showOnFitnessLine')(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300"
                />
                <span className="text-sm text-gray-600">Show on fitness line</span>
              </label>
            </div>
          )}

          {/* Description */}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Description</label>
            <textarea
              value={form.description}
              onChange={(e) => set('description')(e.target.value)}
              placeholder="Description..."
              rows={3}
              className={`${inputCls} resize-none`}
            />
          </div>

          {requiresFile && <FileImportSection file={file} onFile={handleFile} />}

          {error && (
            <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-gray-200 px-5 py-4 bg-gray-50 flex-shrink-0">
          <div className="flex gap-3">
            <button
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors text-sm disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {editEvent ? 'Saving...' : 'Creating...'}
                </>
              ) : (
                editEvent ? 'Save Changes' : 'Create Entry'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AddCalendarEntryModal;
