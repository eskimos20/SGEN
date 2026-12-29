import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCalendar } from '../context/CalendarContext';
import { Loader2, Utensils, Info, Target, ChevronLeft, ChevronRight } from 'lucide-react';
import AdHocWorkoutPlanner from '../components/shared/AdHocWorkoutPlanner';
import EnergyBalanceCard from '../components/nutrition/EnergyBalanceCard';
import WorkoutNutritionCard from '../components/nutrition/WorkoutNutritionCard';
import { useNutritionData } from '../components/nutrition/useNutritionData';
import { itemNutrition } from '../components/nutrition/itemNutrition';

const Nutrition = () => {
  const { hasIntervalsConfig, loading: authLoading } = useAuth();
  const {
    calendarEvents,
    calendarActivities,
    fetchCalendarData,
    isDateRangeCovered
  } = useCalendar();

  const [expandedWorkout, setExpandedWorkout] = useState(null);

  const {
    athleteProfile, athlete, loadingProfile,
    weight, heightCm, age, sex, sexOverride, setSexOverride,
    bmr, tdee, weeklyHours,
    autoActivityLevel, activityLevel, activityLevelOverride, setActivityLevelOverride,
    dayItems, totalExerciseKcal, totalDailyNeed,
    selectedDate, setSelectedDate, navigateDate,
    setAdHocKcal,
  } = useNutritionData({ hasIntervalsConfig, authLoading, calendarEvents, calendarActivities, fetchCalendarData, isDateRangeCovered });

  if (loadingProfile || authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary-600 mx-auto mb-4" />
          <p className="text-gray-600">Loading nutrition data...</p>
        </div>
      </div>
    );
  }

  if (!hasIntervalsConfig) {
    return (
      <div className="text-center py-12">
        <Utensils className="h-12 w-12 text-gray-400 mx-auto mb-4" />
        <h2 className="text-xl font-semibold text-gray-700">Nutrition Calculator</h2>
        <p className="text-gray-500 mt-2">Configure your Intervals.icu settings in Profile to use this feature.</p>
      </div>
    );
  }

  const missingData = !weight || !heightCm || !age;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="w-full max-w-[1600px] mx-auto space-y-4 sm:space-y-6 p-2 sm:p-4 lg:p-6">
        {/* Header */}
        <div className="bg-gradient-to-r from-primary-50 to-blue-50 rounded-xl sm:shadow-sm p-3 sm:p-6 border-b sm:border border-gray-200">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Nutrition</h1>
          <p className="text-gray-600 mt-1">Energy balance and nutrition recommendations based on your training</p>
        </div>

      {/* Athlete info banner */}
      {missingData && (
        <div className="bg-amber-50 border border-amber-200 sm:rounded-lg p-3 sm:p-4">
          <div className="flex items-center gap-2 text-amber-800">
            <Info className="h-5 w-5 flex-shrink-0" />
            <div>
              <p className="font-medium">Missing athlete data</p>
              <p className="text-sm">
                {!weight && 'Weight'}{!weight && (!heightCm || !age) && ', '}
                {!heightCm && 'Height'}{!heightCm && !age && ', '}
                {!age && 'Date of birth'}
                {' '}not found in your Intervals.icu profile. Update your profile for accurate calculations.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Sex selector (if not from API) */}
      {!athlete?.sex && !sexOverride && (
        <div className="bg-blue-50 border border-blue-200 sm:rounded-lg p-2 sm:p-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2 text-blue-800">
              <Info className="h-5 w-5 flex-shrink-0" />
              <span className="text-sm">Sex not found in profile. Select for accurate BMR:</span>
            </div>
            <div className="flex gap-2 ml-7 sm:ml-0">
              <button
                onClick={() => setSexOverride('male')}
                className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
                  sex === 'male' ? 'bg-blue-600 text-white' : 'bg-white text-blue-700 border border-blue-300 hover:bg-blue-100'
                }`}
              >
                Male
              </button>
              <button
                onClick={() => setSexOverride('female')}
                className={`px-3 py-1 rounded-lg text-sm font-medium transition-colors ${
                  sex === 'female' ? 'bg-blue-600 text-white' : 'bg-white text-blue-700 border border-blue-300 hover:bg-blue-100'
                }`}
              >
                Female
              </button>
            </div>
          </div>
        </div>
      )}

      <EnergyBalanceCard
        bmr={bmr}
        tdee={tdee}
        totalExerciseKcal={totalExerciseKcal}
        totalDailyNeed={totalDailyNeed}
        weight={weight}
        heightCm={heightCm}
        age={age}
        sex={sex}
        weeklyHours={weeklyHours}
        activityLevel={activityLevel}
        autoActivityLevel={autoActivityLevel}
        activityLevelOverride={activityLevelOverride}
        setActivityLevelOverride={setActivityLevelOverride}
      />

      {/* Date Navigator */}
      <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-4">
        <div className="flex items-center justify-between">
          <button onClick={() => navigateDate(-1)} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="text-center">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="text-lg font-semibold text-gray-900 border-none bg-transparent text-center cursor-pointer focus:ring-0"
            />
          </div>
          <button onClick={() => navigateDate(1)} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Per-Workout Breakdown */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
          <Target className="h-5 w-5 text-primary-600" />
          Workouts on {selectedDate}
        </h2>

        {dayItems.length === 0 && (
          <AdHocWorkoutPlanner
            sportSettings={athleteProfile?.sportSettings}
            weightKg={weight}
            onKcalEstimated={setAdHocKcal}
          />
        )}

        {dayItems.map((item, idx) => {
          const nutrition = itemNutrition(item, weight, athleteProfile?.sportSettings);
          return (
            <WorkoutNutritionCard
              key={item.id || idx}
              item={item}
              {...nutrition}
              isCompleted={item.isCompleted}
              isExpanded={expandedWorkout === idx}
              onToggle={() => setExpandedWorkout(expandedWorkout === idx ? null : idx)}
            />
          );
        })}
      </div>

      {/* Info section */}
      <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 sm:p-4 text-sm text-gray-600">
        <h3 className="font-semibold text-gray-700 mb-2">About the calculations</h3>
        <ul className="space-y-1 list-disc list-inside">
          <li><strong>BMR</strong> — Mifflin-St Jeor equation using your weight, height, age, and sex</li>
          <li><strong>TDEE</strong> — BMR × Activity Level factor, auto-detected from weekly training hours</li>
          <li><strong>Completed kcal</strong> — Actual calories from Intervals.icu (<code>icu_joules</code>)</li>
          <li><strong>Planned kcal</strong> — Estimated from workout kJ with ~25% mechanical efficiency</li>
          <li><strong>Carb/Protein recommendations</strong> — Based on ACSM/ISSN sports nutrition guidelines</li>
          <li><strong>Fuel usage</strong> — Carb/fat split estimated from intensity (IF) using substrate oxidation curves (Romijn et al., Brooks & Mercier)</li>
          <li><strong>Workout nutrition target</strong> — Recovery meals are scaled to replace ~95% of workout calories; the remaining ~5% is expected to come from normal daily eating and fat oxidation</li>
        </ul>
      </div>
      </div>
    </div>
  );
};

export default Nutrition;
