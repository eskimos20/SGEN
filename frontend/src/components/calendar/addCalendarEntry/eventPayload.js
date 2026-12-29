import { parseDurationToSeconds } from './entryCategories';

/** Validation error message for the current form state, or null when valid. */
export function validateEntry({ showDateRangeFields, startDate, endDate, entryDate }) {
  if (showDateRangeFields) {
    if (!startDate || !endDate) return 'Please select both start and end dates.';
    if (new Date(startDate) > new Date(endDate)) return 'Start date must be before end date.';
    return null;
  }
  if (!entryDate) return 'Please select a date.';
  return null;
}

/**
 * Build the event payload the calendar API expects. Date-range events get
 * an inclusive end date — Intervals.icu rewrites T23:59:59 to T00:00:00,
 * so the end is shifted one day forward to compensate. (Pure UTC math —
 * setDate()/toISOString() breaks across DST transitions.)
 */
export function buildEventPayload(form, { category, showDateRangeFields, showWorkoutFields, showRaceFields, categoryLabel }) {
  const eventPayload = {
    category,
    name: form.name.trim() || categoryLabel || 'Entry',
  };

  if (showDateRangeFields) {
    eventPayload.start_date_local = `${form.startDate}T00:00:00`;
    const [ey, em, ed] = form.endDate.split('-').map(Number);
    const adjustedEndDate = new Date(Date.UTC(ey, em - 1, ed + 1)).toISOString().split('T')[0];
    eventPayload.end_date_local = `${adjustedEndDate}T23:59:59`;
  } else {
    eventPayload.start_date_local = form.entryTime
      ? `${form.entryDate}T${form.entryTime}:00`
      : `${form.entryDate}T00:00:00`;
  }

  if (showWorkoutFields || showRaceFields) {
    eventPayload.type = form.sport;
    if (form.indoor) eventPayload.indoor = true;
    const secs = parseDurationToSeconds(form.duration);
    if (secs) eventPayload.moving_time = secs;
    if (form.load && !isNaN(Number(form.load))) eventPayload.icu_training_load = Number(form.load);
    if (form.subType && form.subType !== 'None') eventPayload.sub_type = form.subType;
    if (form.showOnFitnessLine) eventPayload.icu_show_on_fitness_line = true;
  }

  if (form.description.trim()) eventPayload.description = form.description.trim();

  return eventPayload;
}

/** Read a File as base64 without the data-url prefix. */
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
