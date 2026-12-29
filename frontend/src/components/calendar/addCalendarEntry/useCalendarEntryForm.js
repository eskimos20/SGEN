import { useState, useEffect } from 'react';
import api from '../../../api/axios';
import { isDateRangeCategory, CATEGORY_LABELS } from './entryCategories';
import { validateEntry, buildEventPayload, fileToBase64 } from './eventPayload';

const initialForm = (entryType, date) => ({
  name: '',
  sport: entryType?.type || 'Ride',
  indoor: false,
  entryDate: date || '',
  entryTime: '',
  duration: '',
  load: '',
  subType: 'None',
  description: '',
  showOnFitnessLine: false,
  startDate: date || '',
  endDate: date || '',
});

/** Initialize the form from an event being edited. The end date of a
 *  range event is stored exclusive-ish upstream: an end at T00:00:00
 *  means "end of the previous day" in Intervals.icu, so the displayed
 *  range is one day shorter. (UTC math — DST-safe.) */
function formFromEditEvent(editEvent) {
  const form = {
    name: editEvent.name || '',
    description: editEvent.description || '',
    load: editEvent.icu_training_load?.toString() || '',
  };

  if (editEvent.start_date_local) {
    form.entryDate = editEvent.start_date_local.substring(0, 10);
    form.startDate = form.entryDate;
    form.entryTime = editEvent.start_date_local.substring(11, 16);
  }

  if (editEvent.end_date_local && editEvent.category && isDateRangeCategory(editEvent.category)) {
    let parsedEndDate = editEvent.end_date_local.substring(0, 10);
    const parsedStart = editEvent.start_date_local?.substring(0, 10) || '';
    if (editEvent.end_date_local.endsWith('T00:00:00') && parsedEndDate > parsedStart) {
      const [y, m, d] = parsedEndDate.split('-').map(Number);
      parsedEndDate = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().split('T')[0];
    }
    form.endDate = parsedEndDate;
  }

  return form;
}

/** All form state and the submit flow for the add/edit-entry modal. */
export function useCalendarEntryForm({ entryType, date, editEvent, onCreated, onClose }) {
  const [form, setForm] = useState(() => initialForm(entryType, date));
  const [file, setFile] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const set = (key) => (value) => setForm(f => ({ ...f, [key]: value }));

  useEffect(() => {
    if (date) {
      setForm(f => ({ ...f, entryDate: date, startDate: date, endDate: date }));
    }
  }, [date]);

  useEffect(() => {
    if (editEvent) {
      setForm(f => ({ ...f, ...formFromEditEvent(editEvent) }));
    }
  }, [editEvent]);

  const resetForm = () => {
    setForm(initialForm(entryType, date));
    setFile(null);
    setError(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleFile = (f) => {
    setFile(f);
    setError(null);
  };

  const category = entryType?.category;

  const handleSubmit = async () => {
    const showDateRangeFields = isDateRangeCategory(category);
    const validationError = validateEntry({ showDateRangeFields, ...form });
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const eventPayload = buildEventPayload(form, {
        category,
        showDateRangeFields,
        showWorkoutFields: category === 'WORKOUT',
        showRaceFields: ['RACE_A', 'RACE_B', 'RACE_C'].includes(category),
        categoryLabel: CATEGORY_LABELS[category],
      });

      if (file) {
        eventPayload.filename = file.name;
        eventPayload.file_contents_base64 = await fileToBase64(file);
      }

      if (editEvent) {
        await api.put(`/statistics/calendar/event/${editEvent.id}`, eventPayload);
      } else {
        await api.post('/statistics/calendar/events/batch', {
          events: [eventPayload],
        });
      }

      resetForm();
      if (onCreated) onCreated();
      onClose();
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Failed to create entry. Please try again.';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return { form, set, file, handleFile, isSubmitting, error, handleSubmit, handleClose };
}
