import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCalendar } from '../context/CalendarContext';
import { Bot, Copy, CheckCircle } from 'lucide-react';
import TrainingTotalsPanel from '../components/charts/TrainingTotalsPanel';
import DateRangeControls from '../components/statistics/DateRangeControls';
import FitnessFormSection from '../components/statistics/FitnessFormSection';
import ChatWindow from '../components/shared/ChatWindow';
import StatisticsCharts from '../components/charts/StatisticsCharts';
import AthleteProfile from '../components/athlete/AthleteProfile';
import ActivitiesList from '../components/activities/ActivitiesList';
import { formatDuration } from '../utils/dataUtils';
import { useStatisticsData } from '../utils/statisticsDataUtils';
import { useStatisticsState } from '../hooks/useStatisticsState';
import { useStatisticsEventHandlers } from '../hooks/useStatisticsEventHandlers';
import { usePersistentPreference } from '../hooks/usePersistentPreference';
import { useWellnessData } from '../hooks/useWellnessData';
import { useTrainingTotals } from '../hooks/useTrainingTotals';
import { useStatisticsBootstrap } from '../hooks/useStatisticsBootstrap';

/**
 * Statistics page — composition root. State lives in useStatisticsState,
 * fetching in the use* hooks, interactions in useStatisticsEventHandlers;
 * the page itself only wires them to the section components.
 */
const Statistics = () => {
  const { hasIntervalsConfig, user } = useAuth();
  const { fetchCalendarData, getUpcomingWorkouts } = useCalendar();

  const [savedWellnessDays, setSavedWellnessDays, wellnessPreferenceReady] = usePersistentPreference('statistics-wellnessDays', '30');
  const wellnessDays = Number.parseInt(savedWellnessDays, 10) || 30;
  const setWellnessDays = (days) => setSavedWellnessDays(String(days));
  // Temporary slider value - updates while dragging, fetches only on release
  const [sliderValue, setSliderValue] = useState(wellnessDays);
  const [savedFitnessExpanded, setSavedFitnessExpanded] = usePersistentPreference('statistics-fitnessExpanded', 'true');
  const isFitnessExpanded = savedFitnessExpanded === 'true';
  const setIsFitnessExpanded = (expanded) => setSavedFitnessExpanded(String(expanded));

  // Separate fetching state for the button spinner - not affected by startTransition
  const [isFetching, setIsFetching] = useState(false);
  const dateRangeRef = useRef(null);
  const shouldScrollRef = useRef(false);

  const {
    currentUser,
    setCurrentUser,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    data,
    setData,
    loading,
    setLoading,
    error,
    setError,
    analysis,
    setAnalysis,
    analyzing,
    setAnalyzing,
    copied,
    setCopied,
    hasOpenAI,
    setHasOpenAI,
    showAIModal,
    setShowAIModal,
    customPrompt,
    setCustomPrompt,
    chatMessages,
    isDragging,
    setIsDragging,
    chatPosition,
    setChatPosition,
    isFloating,
    setIsFloating,
    isMinimized,
    setIsMinimized,
    dragStartPos,
    chatContainerRef,
    lastUserMessageRef,
    expandedActivities,
    activityDetails,
    loadingDetails,
    top3Ftp,
    setTop3Ftp,
    top3Vo2Max,
    setTop3Vo2Max,
    powerRecords,
    setPowerRecords,
    paceRecords,
    setPaceRecords,
    bestPowerCurve,
    setBestPowerCurve,
    setLoadingPerformance,
    activeTab,
    athleteProfile,
    setAthleteProfile,
    loadingProfile,
    setLoadingProfile,
    addChatMessage,
    toggleActivityExpansion,
    setActivityDetail,
    setLoadingDetail,
  } = useStatisticsState(user);

  const { refetchAthleteProfile } = useStatisticsBootstrap({
    hasIntervalsConfig, setCurrentUser, setAthleteProfile, setLoadingProfile, setHasOpenAI
  });

  // Sync the slider with the persisted period when it loads or changes.
  useEffect(() => {
    setSliderValue(wellnessDays);
  }, [wellnessDays]);

  const { wellnessData, loadingWellness, powerCurveHistory, loadingPowerCurve } = useWellnessData({
    wellnessDays, hasIntervalsConfig, preferenceReady: wellnessPreferenceReady
  });

  const {
    activities: trainingTotalsActivities,
    loading: loadingTrainingTotals,
    error: trainingTotalsError,
    oldest: trainingTotalsOldest,
    newest: trainingTotalsNewest,
    setOldest: setTrainingTotalsOldest,
    setNewest: setTrainingTotalsNewest,
    periodDays: trainingTotalsPeriodDays,
  } = useTrainingTotals({ hasIntervalsConfig });

  // Scroll to date range section when data arrives after a user-initiated fetch
  useEffect(() => {
    if (data && shouldScrollRef.current) {
      shouldScrollRef.current = false;
      dateRangeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [data]);

  const { activityStats, weeklyData, COLORS } = useStatisticsData(data, athleteProfile);

  const {
    handleChatDragStart,
    handleMouseMove,
    handleMouseUp,
    fetchData,
    fetchPerformanceData,
    toggleActivityDetails,
    handleAIAnalyze,
    handleKeyPress,
    copyAnalysis,
    copyDataToClipboard
  } = useStatisticsEventHandlers({
    // State setters
    setIsDragging,
    setIsFloating,
    setChatPosition,
    dragStartPos,
    setCurrentUser,
    setHasOpenAI,
    setAthleteProfile,
    setLoading,
    setError,
    setAnalysis,
    setLoadingPerformance,
    setTop3Ftp,
    setTop3Vo2Max,
    setPowerRecords,
    setPaceRecords,
    setBestPowerCurve,
    setCustomPrompt,
    setAnalyzing,
    setCopied,
    addChatMessage,
    setActivityDetail,
    setLoadingDetail,
    toggleActivityExpansion,
    setData,
    // State values
    isDragging,
    chatPosition,
    data,
    customPrompt,
    analysis,
    startDate,
    endDate,
    activityDetails,
    loadingDetails,
    expandedActivities,
    activityStats,
    weeklyData,
    wellnessData,
    chatMessages,
    // External functions
    fetchCalendarData,
    getUpcomingWorkouts
  });

  // Handle drag move for chat window
  useEffect(() => {
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, handleMouseMove, handleMouseUp]);

  // Track if performance data has been fetched to prevent race conditions
  const hasFetchedPerformance = useRef(false);

  // Fetch performance data once per overview visit — records/top-3 are
  // period-independent, so no date-range search is required.
  useEffect(() => {
    if (activeTab === 'overview' && !hasFetchedPerformance.current) {
      if (top3Ftp.length === 0 && top3Vo2Max.length === 0
          && powerRecords.length === 0 && paceRecords.length === 0) {
        hasFetchedPerformance.current = true;
        fetchPerformanceData();
      }
    }
    // Reset flag when switching away from overview tab
    if (activeTab !== 'overview') {
      hasFetchedPerformance.current = false;
    }
  }, [activeTab, top3Ftp, top3Vo2Max, powerRecords, paceRecords, fetchPerformanceData]);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="w-full max-w-[1600px] mx-auto space-y-4 sm:space-y-6 p-2 sm:p-4 lg:p-6">
        {/* Header */}
        <div className="bg-gradient-to-r from-primary-50 to-blue-50 rounded-xl sm:shadow-sm p-3 sm:p-6 border-b sm:border border-gray-200">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Statistics</h1>
          <p className="text-gray-600 mt-1">View and analyze your training data</p>
        </div>

        {/* Athlete Profile Card */}
        <AthleteProfile
        athleteProfile={athleteProfile}
        loadingProfile={loadingProfile}
        onProfileUpdate={refetchAthleteProfile}
      />

      {/* Fitness & Form period summary and charts */}
      {hasIntervalsConfig && (
        <TrainingTotalsPanel
          activities={trainingTotalsActivities}
          periodDays={trainingTotalsPeriodDays}
          loading={loadingTrainingTotals}
          error={trainingTotalsError}
          oldest={trainingTotalsOldest}
          newest={trainingTotalsNewest}
          onOldestChange={setTrainingTotalsOldest}
          onNewestChange={setTrainingTotalsNewest}
        />
      )}

      {hasIntervalsConfig && (
        <FitnessFormSection
          isExpanded={isFitnessExpanded}
          onToggle={() => setIsFitnessExpanded(!isFitnessExpanded)}
          sliderValue={sliderValue}
          onSliderChange={setSliderValue}
          onSliderCommit={setWellnessDays}
          loadingWellness={loadingWellness}
          wellnessData={wellnessData}
          athleteProfile={athleteProfile}
          loadingPowerCurve={loadingPowerCurve}
          powerCurveHistory={powerCurveHistory}
          powerRecords={powerRecords}
          paceRecords={paceRecords}
        />
      )}

      {/* Date Range Selector - Always show after profile is loaded */}
      {!loadingProfile && (
        <DateRangeControls
          dateRangeRef={dateRangeRef}
          startDate={startDate}
          setStartDate={setStartDate}
          endDate={endDate}
          setEndDate={setEndDate}
          isFetching={isFetching}
          setIsFetching={setIsFetching}
          shouldScrollRef={shouldScrollRef}
          fetchData={fetchData}
          data={data}
          hasOpenAIConfig={currentUser?.hasOpenAIConfig}
          analyzing={analyzing}
          setShowAIModal={setShowAIModal}
          copyDataToClipboard={copyDataToClipboard}
          copied={copied}
        />
      )}

      {/* AI Chat Modal */}
      <ChatWindow
        showAIModal={showAIModal}
        isMinimized={isMinimized}
        isFloating={isFloating}
        isDragging={isDragging}
        chatPosition={chatPosition}
        chatMessages={chatMessages}
        analyzing={analyzing}
        customPrompt={customPrompt}
        startDate={startDate}
        endDate={endDate}
        chatContainerRef={chatContainerRef}
        lastUserMessageRef={lastUserMessageRef}
        handleChatDragStart={handleChatDragStart}
        setIsMinimized={setIsMinimized}
        setShowAIModal={setShowAIModal}
        setChatPosition={setChatPosition}
        setIsFloating={setIsFloating}
        setCustomPrompt={setCustomPrompt}
        handleKeyPress={handleKeyPress}
        handleAIAnalyze={handleAIAnalyze}
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Charts and Performance Data - Only show after date range search */}
      {data && (
        <StatisticsCharts
          weeklyData={weeklyData}
          top3Ftp={top3Ftp}
          top3Vo2Max={top3Vo2Max}
          COLORS={COLORS}
          athleteProfile={athleteProfile}
        />
      )}

      {/* Activities List - Only show after date range search */}
      {data && (
        <ActivitiesList
          activeTab={activeTab}
          data={data}
          expandedActivities={expandedActivities}
          loadingDetails={loadingDetails}
          activityDetails={activityDetails}
          athleteProfile={athleteProfile}
          toggleActivityDetails={toggleActivityDetails}
          formatDuration={formatDuration}
        />
      )}

      {/* AI Analysis Result - Only show after date range search */}
      {data && analysis && (
        <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Bot className="h-5 w-5 text-purple-600" />
              AI Analysis Result
            </h2>
          </div>

          <div className="relative">
            <div className="bg-gray-50 rounded-lg p-4 whitespace-pre-wrap text-sm">
              {analysis}
            </div>
            <button
              onClick={copyAnalysis}
              className="absolute top-2 right-2 p-2 hover:bg-gray-200 rounded"
              title="Copy to clipboard"
            >
              {copied ? <CheckCircle className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4 text-gray-600" />}
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};

export default Statistics;
