import { useState, useEffect } from 'react';
import { X, GripHorizontal, Minimize2, Maximize2, CheckCircle } from 'lucide-react';
import api from '../../api/axios';
import TrainingPlanConfig from '../shared/TrainingPlanConfig';
import ConfirmDialog from './ConfirmDialog';
import { useLockBodyScroll } from '../../utils/modalScrollLock';
import { useDraggableWindow } from './scheduler/useDraggableWindow';
import PlanSummary from './scheduler/PlanSummary';
import GeneratedSummary from './scheduler/GeneratedSummary';
import {
  generateScheduleDates, calculateDurationDistribution, buildWorkoutRequests,
  effectiveFtp, enrichEventsWithMetrics, weeklyTotals
} from './scheduler/scheduleGenerator';

/**
 * Training scheduler modal: plan configuration → summary → generated
 * schedule preview. The generation math lives in scheduleGenerator, the
 * draggable-window behavior in useDraggableWindow.
 */
const SchedulerModal = ({ isOpen, onClose, fitnessData, onEventsCreated, athleteProfile }) => {
  // Lock background scroll when modal is open
  useLockBodyScroll(isOpen);
  const [showConfig, setShowConfig] = useState(true);
  const [trainingConfig, setTrainingConfig] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedSchedule, setGeneratedSchedule] = useState(null);
  const [error, setError] = useState(null);

  const { isDragging, position, isFloating, isMinimized, setIsMinimized,
          dragRef, handleDragStart, center } = useDraggableWindow(isOpen);

  // Reset the wizard when the modal closes
  useEffect(() => {
    if (!isOpen) {
      setShowConfig(true);
      setTrainingConfig(null);
      setGeneratedSchedule(null);
    }
  }, [isOpen]);

  const handleConfigComplete = (config) => {
    setTrainingConfig(config);
    setShowConfig(false);
  };

  const handleGenerateSchedule = async () => {
    setIsGenerating(true);
    try {
      const scheduleDates = generateScheduleDates(trainingConfig);

      if (scheduleDates.length === 0) {
        setError('No workout days selected. The selected date range only contains rest days. Please select at least one workout day.');
        setIsGenerating(false);
        return;
      }

      const durationsMap = calculateDurationDistribution(scheduleDates);
      const workoutRequests = buildWorkoutRequests(scheduleDates, trainingConfig, durationsMap);

      const response = await api.post('/statistics/generate-random-workouts', {
        workouts: workoutRequests
      });

      const events = response.data.events || [];

      if (events.length > 0) {
        const { ftp, indoor } = effectiveFtp(trainingConfig, fitnessData, athleteProfile);
        const eventsWithMetrics = enrichEventsWithMetrics(
          events, workoutRequests, scheduleDates, trainingConfig, ftp, indoor);

        setGeneratedSchedule({
          events: eventsWithMetrics,
          summary: {
            totalWorkouts: events.length,
            hardDays: scheduleDates.filter(d => d.type === 'Hard').length,
            easyDays: scheduleDates.filter(d => d.type === 'Easy').length,
            startDate: trainingConfig.startDate,
            endDate: trainingConfig.endDate,
            weeklyTotals: weeklyTotals(eventsWithMetrics)
          }
        });

        if (onEventsCreated) {
          onEventsCreated(eventsWithMetrics);
        }
      }
    } catch (err) {
      console.error('Failed to generate schedule:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  if (!isOpen) return null;

  if (showConfig) {
    return (
      <TrainingPlanConfig
        isOpen={isOpen}
        onCancel={onClose}
        onComplete={handleConfigComplete}
        initialConfig={trainingConfig}
        athleteProfile={athleteProfile}
      />
    );
  }

  if (isMinimized) {
    return (
      <div
        className="fixed bottom-4 right-4 z-50 bg-white rounded-lg shadow-2xl flex items-center gap-3 px-4 py-3 cursor-pointer hover:shadow-3xl transition-shadow border border-gray-200"
        onClick={() => setIsMinimized(false)}
      >
        <GripHorizontal className="h-5 w-5 text-gray-400" />
        <span className="text-gray-900 font-semibold">Scheduler</span>
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); setIsMinimized(false); }}
            className="p-1.5 hover:bg-gray-100 rounded transition-colors"
            title="Maximize"
          >
            <Maximize2 className="h-4 w-4 text-gray-600" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onClose(); }}
            className="p-1.5 hover:bg-gray-100 rounded transition-colors"
            title="Close"
          >
            <X className="h-4 w-4 text-gray-600" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`fixed inset-0 ${isFloating ? '' : 'bg-black/50'} flex items-center justify-center z-50 p-0 sm:p-4 ${isFloating ? 'pointer-events-none' : ''}`}>
      <div
        ref={dragRef}
        className={`bg-white rounded-xl shadow-2xl w-full max-w-none sm:max-w-4xl h-[85vh] sm:h-[80vh] flex flex-col overflow-hidden rounded-t-2xl sm:rounded-t-xl ${isFloating ? 'pointer-events-auto' : ''}`}
        style={isFloating ? {
          position: 'fixed',
          left: `calc(50% + ${position.x}px)`,
          top: `calc(50% + ${position.y}px)`,
          transform: 'translate(-50%, -50%)',
          maxWidth: '64rem',
          width: 'calc(100% - 2rem)'
        } : {}}
      >
        {/* Header - Draggable on desktop only */}
        <div
          className={`px-4 sm:px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50 hidden sm:flex ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          onMouseDown={handleDragStart}
        >
          <div className="flex items-center gap-2">
            <GripHorizontal className="h-5 w-5 text-gray-400" />
            <h2 className="text-xl font-bold text-gray-900">Training Scheduler</h2>
          </div>
          <div className="flex items-center gap-2">
            {isFloating && (
              <button
                onClick={center}
                className="px-2 py-1 text-xs bg-white hover:bg-gray-100 rounded text-gray-700 border border-gray-300 transition-colors"
                title="Center window"
              >
                Center
              </button>
            )}
            <button
              onClick={() => setIsMinimized(true)}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              title="Minimize"
            >
              <Minimize2 className="h-5 w-5 text-gray-600" />
            </button>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
              title="Close"
            >
              <X className="h-5 w-5 text-gray-600" />
            </button>
          </div>
        </div>

        {/* Mobile header (no drag) */}
        <div className="px-4 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50 sm:hidden">
          <h2 className="text-lg font-bold text-gray-900">Training Scheduler</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            title="Close"
          >
            <X className="h-5 w-5 text-gray-600" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {!generatedSchedule ? (
            <PlanSummary
              trainingConfig={trainingConfig}
              isGenerating={isGenerating}
              onBack={() => setShowConfig(true)}
              onGenerate={handleGenerateSchedule}
            />
          ) : (
            <GeneratedSummary generatedSchedule={generatedSchedule} />
          )}
        </div>

        {generatedSchedule && (
          <div className="p-4 border-t border-gray-200 bg-gray-50">
            <div className="flex justify-center">
              <button
                onClick={onClose}
                className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium flex items-center gap-2"
              >
                <CheckCircle className="h-5 w-5" />
                Done
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={!!error}
        title="Validation Error"
        message={error}
        confirmText="OK"
        onConfirm={() => setError(null)}
      />
    </div>
  );
};

export default SchedulerModal;
