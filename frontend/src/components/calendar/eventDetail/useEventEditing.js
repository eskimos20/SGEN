import { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { fetchAvailableActivityTypes } from '../../../utils/fitnessService';

/**
 * Edit-mode state and persistence for EventDetailModal: the editable
 * fields, gear/activity-type lookups, and the save flow (feedback, gear,
 * pending intervals) that updates every piece of affected local state.
 */
export function useEventEditing({ selectedEvent, setActivities, setSelectedEvent,
                                  setActivityDetails, onIntervalsApplied, findIntervalsRef }) {
  const [isEditing, setIsEditing] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editRpe, setEditRpe] = useState(null);
  const [editFeel, setEditFeel] = useState(null);
  const [editLoad, setEditLoad] = useState(null);
  const [editGearId, setEditGearId] = useState(null);
  const [editType, setEditType] = useState('');
  const [gear, setGear] = useState([]);
  const [activityTypes, setActivityTypes] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    const fetchGear = async () => {
      try {
        const response = await api.get('/statistics/gear');
        setGear((response.data || []).filter(g => !g.retired));
      } catch (err) {
        console.error('Failed to load gear:', err);
      }
    };
    fetchGear();
    fetchAvailableActivityTypes().then(setActivityTypes);
  }, []);

  const startEditing = () => {
    if (selectedEvent.isCompleted) {
      // Completed activities use the inline edit form
      setEditName(selectedEvent.name || '');
      setEditDescription(selectedEvent.description || '');
      setEditRpe(selectedEvent.icu_rpe || null);
      setEditFeel(selectedEvent.feel || null);
      setEditLoad(selectedEvent.icu_training_load || null);
      // Gear is stored as an object with id field
      setEditGearId(selectedEvent.gear?.id || '');
      setEditType(selectedEvent.type || '');
      setSaveError('');
      setIsEditing(true);
    } else {
      // Custom events (SICK, HOLIDAY, etc.) open the full edit modal
      setShowEditModal(true);
    }
  };

  const cancelEditing = () => {
    setIsEditing(false);
    findIntervalsRef.current?.clearEfforts();
  };

  /** Fields that actually changed, as the feedback payload. */
  const changedFields = () => {
    const feedback = {};
    if (editName !== (selectedEvent.name || '')) feedback.name = editName;
    if (editRpe !== null && editRpe !== selectedEvent.icu_rpe) feedback.icu_rpe = editRpe;
    if (editFeel !== null && editFeel !== selectedEvent.feel) feedback.feel = editFeel;
    if (editLoad !== null && editLoad !== selectedEvent.icu_training_load) feedback.icu_training_load = editLoad;
    if (editDescription !== (selectedEvent.description || '')) feedback.description = editDescription;
    if (selectedEvent.isCompleted && editType && editType !== selectedEvent.type) feedback.type = editType;
    return feedback;
  };

  const persistFeedback = async (feedback) => {
    if (selectedEvent.isCompleted) {
      if (Object.keys(feedback).length) {
        await api.put(`/statistics/activity/${selectedEvent.id}/feedback`, feedback);
      }
      if (editGearId && editGearId !== selectedEvent.gear?.id) {
        await api.put(`/statistics/activity/${selectedEvent.id}/gear`, { gearId: editGearId });
        feedback.gear = { id: editGearId };
      }
    } else {
      await api.put(`/statistics/calendar/events/${selectedEvent.id}`, feedback);
    }
  };

  /** Pending Find-Intervals efforts, if any. Returns false when the
   *  response shape is broken — the caller surfaces the error. */
  const applyPendingIntervals = async () => {
    const pendingIntervals = findIntervalsRef.current?.getPendingPayload();
    if (!pendingIntervals) return true;

    const searchDuration = findIntervalsRef.current?.getSearchDuration();
    const params = searchDuration ? { searchDuration } : {};

    const intervalResponse = await api.put(`/statistics/activity/${selectedEvent.id}/intervals`, pendingIntervals, { params });
    const intervals = Array.isArray(intervalResponse.data) ? intervalResponse.data : intervalResponse.data?.icu_intervals;
    if (!Array.isArray(intervals)) return false;

    findIntervalsRef.current?.clearEfforts();
    if (setActivityDetails) {
      setActivityDetails(prev => ({
        ...prev,
        activity: { ...prev?.activity, icu_intervals: intervals },
        intervals: {
          ...(prev?.intervals || {}),
          icu_intervals: intervals
        }
      }));
    }
    return true;
  };

  const saveChanges = async () => {
    setIsSaving(true);
    setSaveError('');
    try {
      const feedback = changedFields();
      await persistFeedback(feedback);

      // Update local state after successful save
      const updatedEvent = { ...selectedEvent, ...feedback };
      if (setActivities) {
        setActivities(prev => prev.map(a =>
          a.id === selectedEvent.id ? updatedEvent : a
        ));
      }
      if (setSelectedEvent) {
        setSelectedEvent(updatedEvent);
      }
      // Merge the saved fields into the detail payload too — otherwise the
      // detail panel keeps showing pre-edit TSS/RPE until a refetch.
      if (setActivityDetails) {
        setActivityDetails(prev => prev ? ({
          ...prev,
          activity: { ...(prev.activity || {}), ...feedback }
        }) : prev);
      }

      if (!(await applyPendingIntervals())) {
        setSaveError('No updated intervals received. Check the activity before retrying.');
        return;
      }

      // Exit editing mode (stay in modal)
      setIsEditing(false);

      if (onIntervalsApplied) {
        onIntervalsApplied();
      }
    } catch (err) {
      console.error('Failed to save changes:', err);
      setSaveError(err.response?.data?.error || 'Failed to save changes. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return {
    isEditing, showEditModal, setShowEditModal, isSaving, saveError,
    editFields: {
      name: [editName, setEditName],
      description: [editDescription, setEditDescription],
      rpe: [editRpe, setEditRpe],
      feel: [editFeel, setEditFeel],
      load: [editLoad, setEditLoad],
      gearId: [editGearId, setEditGearId],
      type: [editType, setEditType]
    },
    gear, activityTypes,
    startEditing, cancelEditing, saveChanges
  };
}
