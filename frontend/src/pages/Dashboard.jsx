import { useAuth } from '../context/AuthContext';
import { Settings, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import WeatherWidget from '../components/shared/WeatherWidget';
import VersionNotifier from '../components/notifications/VersionNotifier';
import AchievementNotifier from '../components/notifications/AchievementNotifier';
import ApkBanner from '../components/dashboard/ApkBanner';
import AiUsageCard from '../components/dashboard/AiUsageCard';
import QuickStartGuide from '../components/dashboard/QuickStartGuide';
import { useDashboardData } from '../hooks/useDashboardData';
import { useApkStatus } from '../hooks/useApkStatus';

const Dashboard = () => {
  const { user, hasIntervalsConfig, loading: authLoading } = useAuth();
  const {
    athleteProfile, loadingProfile, aiUsage,
    showVersionNotifier, setShowVersionNotifier,
    pendingAchievements, handleAcceptAchievement, handleDismissAchievement,
  } = useDashboardData(authLoading, hasIntervalsConfig, user?.hasOpenAIConfig);

  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  const apk = useApkStatus(!authLoading && hasIntervalsConfig);

  if (loadingProfile || authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  const athleteName = athleteProfile?.athlete?.name || user?.username;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="w-full max-w-[1600px] mx-auto space-y-4 sm:space-y-6 p-2 sm:p-4 lg:p-6">
        {/* Header */}
        <div className="bg-gradient-to-r from-primary-50 to-blue-50 rounded-xl sm:shadow-sm p-3 sm:p-6 border-b sm:border border-gray-200">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-gray-600 mt-1">Welcome{athleteName ? `, ${athleteName}` : ''}</p>
        </div>

        {/* Notification Stack - Fixed position top right */}
        <div className="fixed top-20 inset-x-4 sm:left-auto sm:right-4 sm:w-full sm:max-w-md z-50 space-y-4">
          <AchievementNotifier
            achievements={pendingAchievements}
            onAccept={handleAcceptAchievement}
            onDismiss={handleDismissAchievement}
          />
          <VersionNotifier
            isVisible={showVersionNotifier}
            onDismiss={() => setShowVersionNotifier(false)}
          />
        </div>

      {/* Android APK Download/Update Section - Top placement for mobile visibility */}
      {isMobile && apk.apkAvailable && apk.apkUrl && (
        <ApkBanner
          apkVersion={apk.apkVersion}
          installedApkVersion={apk.installedApkVersion}
          showApkUpdate={apk.showApkUpdate}
          apkUpdating={apk.apkUpdating}
          updateApp={apk.updateApp}
          downloadApk={apk.downloadApk}
        />
      )}

      {/* Main Content */}
      <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6">

            {user?.role === 'ADMIN' && (
              <Link to="/admin" className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6 hover:shadow-xl transition-shadow group block">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-purple-100 rounded-lg">
                    <Settings className="h-6 w-6 text-purple-600" />
                  </div>
                  <div className="flex-1">
                    <h3 className="font-semibold text-gray-900">Admin Panel</h3>
                    <p className="text-sm text-gray-600">Manage users and OpenAI settings</p>
                  </div>
                  <ArrowRight className="h-5 w-5 text-gray-400 group-hover:text-purple-600 transition-colors" />
                </div>
              </Link>
            )}
          </div>

          <WeatherWidget />

          {user?.hasOpenAIConfig && aiUsage && (
            <AiUsageCard aiUsage={aiUsage} />
          )}

          <QuickStartGuide hasIntervalsConfig={hasIntervalsConfig} />
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
