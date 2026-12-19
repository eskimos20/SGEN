import { flattenSteps } from '../../utils/workoutUtils';
import { zoneColor } from '../../workoutmode/session/WorkoutTimeline';

export const fmtDur = (s) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.round(s % 60);
  if (h) return `${h}h ${m}m`;
  return sec ? `${m}:${String(sec).padStart(2, '0')}` : `${m}min`;
};

/** Mini bar-chart of a workout's steps in zone colors — same scaling
 *  as the Search Workouts cards (bars relative to peak power). */
const WorkoutPreview = ({ steps }) => {
  const flat = flattenSteps(steps || []);
  const total = flat.reduce((a, s) => a + (s.duration || 0), 0) || 1;
  const maxPct = Math.max(100, ...flat.map((s) => Math.max(s.power?.value ?? 0, s.power?.end ?? 0)));
  return (
    <div className="flex h-20 gap-px rounded overflow-hidden items-end bg-gray-100 p-1">
      {flat.map((s, i) => {
        const pct = s.power?.value ?? ((s.power?.start + s.power?.end) / 2) ?? 0;
        const hi = Math.max(s.power?.value ?? 0, s.power?.end ?? pct);
        const { color } = zoneColor(pct);
        return (
          <div
            key={i}
            style={{ width: `${((s.duration || 0) / total) * 100}%`, backgroundColor: color, height: `${Math.max(10, (hi / maxPct) * 100)}%` }}
            title={`${fmtDur(s.duration)} @ ${pct}%`}
          />
        );
      })}
    </div>
  );
};

export default WorkoutPreview;
