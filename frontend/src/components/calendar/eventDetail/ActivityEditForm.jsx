import FindIntervalsPanel from '../../activities/FindIntervalsPanel';

const RPE_SCALE = [
  { value: 1, bg: 'bg-emerald-500', ring: 'ring-emerald-300', label: 'Very light - Barely any effort' },
  { value: 2, bg: 'bg-emerald-400', ring: 'ring-emerald-200', label: 'Light - Easy breathing' },
  { value: 3, bg: 'bg-green-400', ring: 'ring-green-200', label: 'Moderate - Comfortable pace' },
  { value: 4, bg: 'bg-lime-400', ring: 'ring-lime-200', label: 'Somewhat hard - Slightly challenging' },
  { value: 5, bg: 'bg-yellow-400', ring: 'ring-yellow-200', label: 'Hard - Difficult to maintain' },
  { value: 6, bg: 'bg-amber-400', ring: 'ring-amber-200', label: 'Harder - Heavy breathing' },
  { value: 7, bg: 'bg-orange-400', ring: 'ring-orange-200', label: 'Very hard - Very challenging' },
  { value: 8, bg: 'bg-orange-500', ring: 'ring-orange-300', label: 'Extremely hard - Struggling' },
  { value: 9, bg: 'bg-red-500', ring: 'ring-red-300', label: 'Near max - Almost all out' },
  { value: 10, bg: 'bg-red-600', ring: 'ring-red-300', label: 'Maximum effort - All out' }
];

const FEEL_SCALE = [
  { value: 1, emoji: '💪', label: 'Strong', bg: 'bg-purple-500', ring: 'ring-purple-300' },
  { value: 2, emoji: '😊', label: 'Good', bg: 'bg-green-500', ring: 'ring-green-300' },
  { value: 3, emoji: '😐', label: 'Normal', bg: 'bg-yellow-500', ring: 'ring-yellow-300' },
  { value: 4, emoji: '😕', label: 'Poor', bg: 'bg-orange-500', ring: 'ring-orange-300' },
  { value: 5, emoji: '😩', label: 'Weak', bg: 'bg-red-500', ring: 'ring-red-300' }
];

/**
 * Inline edit form for a completed activity: name, type, RPE, feel,
 * gear, notes, TSS override and the Find Intervals panel.
 * Presentational — field values/setters arrive from useEventEditing.
 */
const ActivityEditForm = ({ selectedEvent, activityDetails, editFields, gear, activityTypes, findIntervalsRef }) => {
  const [editName, setEditName] = editFields.name;
  const [editDescription, setEditDescription] = editFields.description;
  const [editRpe, setEditRpe] = editFields.rpe;
  const [editFeel, setEditFeel] = editFields.feel;
  const [editLoad, setEditLoad] = editFields.load;
  const [editGearId, setEditGearId] = editFields.gearId;
  const [editType, setEditType] = editFields.type;

  return (
    <div className="mb-6 space-y-3 border border-blue-200 rounded-lg p-3 sm:p-4 bg-blue-50 flex-1">
      {/* Name */}
      <div>
        <label className="text-xs font-medium text-gray-600 mb-1 block">Activity Name</label>
        <input
          type="text"
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
          style={{ fontSize: '16px' }}
        />
      </div>

      {/* Activity Type — changing it triggers a re-analysis on the backend */}
      {selectedEvent.isCompleted && activityTypes.length > 0 && (
        <div>
          <label className="text-xs font-medium text-gray-600 mb-1 block">Activity Type</label>
          <select
            value={editType}
            onChange={(e) => setEditType(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
            style={{ fontSize: '16px' }}
          >
            {editType && !activityTypes.includes(editType) && (
              <option value={editType}>{editType}</option>
            )}
            {activityTypes.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
      )}

      {/* RPE */}
      <div>
        <label className="text-xs font-medium text-gray-600 mb-1.5 block">RPE (Rate of Perceived Exertion)</label>
        <div className="grid grid-cols-5 sm:grid-cols-10 gap-1">
          {RPE_SCALE.map(({ value, bg, ring, label }) => (
            <button
              key={value}
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setEditRpe(value);
              }}
              className={`py-1.5 rounded-lg text-xs font-bold transition-all touch-manipulation ${
                editRpe === value
                  ? `${bg} text-white ring-2 ${ring} scale-110 shadow-sm`
                  : `${bg} text-white opacity-60 hover:opacity-80`
              }`}
              title={label}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      {/* Feel */}
      <div>
        <label className="text-xs font-medium text-gray-600 mb-1.5 block">How did you feel?</label>
        <div className="flex gap-1.5">
          {FEEL_SCALE.map(({ value, emoji, label, bg, ring }) => (
            <button
              key={value}
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setEditFeel(value);
              }}
              className={`flex-1 py-2 rounded-lg flex flex-col items-center gap-0.5 transition-all touch-manipulation ${
                editFeel === value
                  ? `${bg} text-white ring-2 ${ring} scale-[1.03] shadow-sm`
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
              title={label}
            >
              <span className="text-base">{emoji}</span>
              <span className={`text-[10px] font-medium ${editFeel === value ? 'text-white/90' : 'text-gray-500'}`}>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Gear Selection */}
      <div>
        <label className="text-xs font-medium text-gray-600 mb-1.5 block">Gear</label>
        <select
          value={editGearId || ''}
          onChange={(e) => setEditGearId(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
          style={{ fontSize: '16px' }}
        >
          <option value="">No gear selected</option>
          {gear.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} ({item.type}) - {((item.distance || 0) / 1000).toFixed(0)} km
            </option>
          ))}
        </select>
      </div>

      {/* Description */}
      <div>
        <label className="text-xs font-medium text-gray-600 mb-1 block">Notes</label>
        <textarea
          value={editDescription}
          onChange={(e) => setEditDescription(e.target.value)}
          placeholder="Add notes about this activity..."
          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none bg-white"
          style={{ fontSize: '16px' }}
          rows={2}
        />
      </div>

      {/* Load (TSS) */}
      <div>
        <label className="text-xs font-medium text-gray-600 mb-1 block">Load (TSS)</label>
        <div className="flex items-center gap-2">
          <input
            type="number"
            value={editLoad || ''}
            onChange={(e) => setEditLoad(e.target.value ? Number(e.target.value) : null)}
            placeholder="Load"
            className="w-24 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white"
            style={{ fontSize: '16px' }}
            min="0"
            max="9999"
          />
          <p className="text-xs text-amber-600 italic">Only adjust if incorrect</p>
        </div>
      </div>

      {/* Find Intervals */}
      {activityDetails?.streams && (
        <FindIntervalsPanel
          key={selectedEvent.id}
          ref={findIntervalsRef}
          activity={{ ...selectedEvent, ...activityDetails.activity }}
          activityId={selectedEvent.id}
          streams={activityDetails.streams}
        />
      )}
    </div>
  );
};

export default ActivityEditForm;
