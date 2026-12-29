/** Highlight colors for up to 8 effort regions, cycling beyond that. */
export const EFFORT_COLORS = [
  'rgba(34, 197, 94, 0.30)',
  'rgba(249, 115, 22, 0.30)',
  'rgba(168, 85, 247, 0.30)',
  'rgba(236, 72, 153, 0.30)',
  'rgba(20, 184, 166, 0.30)',
  'rgba(245, 158, 11, 0.30)',
  'rgba(99, 102, 241, 0.30)',
  'rgba(6, 182, 212, 0.30)',
];

/** One chart point per 30 s, matching the standard Activity Overview. */
const SAMPLE_RATE_SECONDS = 30;

/** Parse streams in either format — the Intervals array
 *  [{type,data}, ...] or the normalized object {time: [...]}. */
export function parseStreamSeries(streams) {
  if (Array.isArray(streams)) {
    return {
      timeData: streams.find(s => s.type === 'time')?.data || [],
      powerData: streams.find(s => s.type === 'watts')?.data || [],
      hrData: streams.find(s => s.type === 'heartrate')?.data || []
    };
  }
  if (streams) {
    const series = (v) => Array.isArray(v) ? v : (v?.data || []);
    return {
      timeData: series(streams.time),
      powerData: series(streams.watts),
      hrData: series(streams.heartrate)
    };
  }
  return { timeData: [], powerData: [], hrData: [] };
}

export function formatDurationLabel(seconds) {
  if (seconds >= 60) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  return `${seconds}s`;
}

/** Downsampled chart series: one point per 30 s of activity. */
export function buildChartData(timeData, powerData, hrData) {
  if (timeData.length === 0) return [];
  const chartData = [];
  for (let i = 0; i < timeData.length; i += SAMPLE_RATE_SECONDS) {
    chartData.push({
      time: Math.round(timeData[i] / 60 * 10) / 10,
      watts: powerData[i] || null,
      hr: hrData[i] || null
    });
  }
  return chartData;
}

/** Start/end minutes of an effort's highlight area — widened to a
 *  minimum visual width so short intervals stay visible. */
export function getEffortTimeRange(effort, idx, timeData, totalDurationMin, searchType) {
  const minVisualWidthMin = totalDurationMin * 0.015;
  const startTime = timeData[effort.start_index] || 0;
  const endTime = timeData[effort.end_index] ?? (timeData.at(-1) || 0) + 1;
  let startMin = Math.round(startTime / 60 * 10) / 10;
  let endMin = Math.round(endTime / 60 * 10) / 10;

  if (endMin - startMin < minVisualWidthMin) {
    endMin = startMin + minVisualWidthMin;
  }

  // Short HR intervals need extra separation — HR lags, so adjacent
  // efforts otherwise visually merge.
  if ((endTime - startTime) < 60 && searchType === 'heartrate' && idx > 0) {
    const offset = idx * minVisualWidthMin * 0.5;
    startMin += offset;
    endMin += offset;
  }

  return { startMin, endMin };
}

/** Table rows: work intervals in time order with RECOVERY rows for
 *  planned recovery steps and all uncovered time — the split saved to
 *  Intervals.icu. Warm-up/cooldown count as uncovered time too. */
export function buildTableRows(efforts, timeData, values) {
  if (!efforts?.length) return [];
  const timeAt = i => timeData[i] ?? (timeData.at(-1) || 0) + 1;
  const avg = (from, to) => {
    const v = values.slice(from, to).filter(x => x > 0);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
  };
  let n = 0;
  const sorted = efforts
    .map(effort => ({ ...effort, recovery: effort.work === false, idx: effort.work === false ? null : n++ }))
    .sort((a, b) => a.start_index - b.start_index);
  const rows = [];
  const gap = (from, to) => {
    if (to > from) rows.push({
      recovery: true,
      start_index: from,
      average: avg(from, to),
      duration: Math.round(timeAt(to) - timeAt(from))
    });
  };
  sorted.forEach((work, i) => {
    gap(i ? sorted[i - 1].end_index : 0, work.start_index);
    rows.push(work);
  });
  gap(sorted.at(-1).end_index, timeData.length);
  return rows;
}
