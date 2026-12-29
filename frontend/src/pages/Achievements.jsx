import { Trophy } from 'lucide-react';
import { useAchievements } from '../hooks/useAchievements';
import { sortAchievements } from '../utils/achievementFormat';
import AchievementCard from '../components/achievements/AchievementCard';

const Achievements = () => {
  const {
    startDate, setStartDate,
    endDate, setEndDate,
    achievements, loading, error, hasSearched,
    sortBy, setSortBy,
    processingIds, respondedMap,
    fetchAchievements,
    handleAccept, handleDismiss,
    makeKey,
  } = useAchievements();

  const handleSearch = (e) => {
    e.preventDefault();
    fetchAchievements();
  };

  const sortedAchievements = sortAchievements(achievements, sortBy);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="w-full max-w-[1600px] mx-auto space-y-4 sm:space-y-6 p-2 sm:p-4 lg:p-6">
        {/* Header */}
        <div className="bg-gradient-to-r from-primary-50 to-blue-50 rounded-xl sm:shadow-sm p-3 sm:p-6 border-b sm:border border-gray-200">
          <div className="flex items-center gap-3">
            <Trophy className="h-8 w-8 text-yellow-600" />
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Achievements</h1>
              <p className="text-gray-600 mt-1">View your training achievements over time</p>
            </div>
          </div>
        </div>

        {/* Date Filter */}
        <div className="bg-white rounded-xl sm:shadow-sm border border-gray-200 p-3 sm:p-6">
          <form onSubmit={handleSearch} className="space-y-3 sm:space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:gap-3 sm:flex sm:flex-wrap sm:items-end sm:gap-4">
              <div>
                <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-1 sm:px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all bg-white text-xs sm:text-base sm:input"
                  style={{ minHeight: '40px', colorScheme: 'light' }}
                />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-medium text-gray-700 mb-1 sm:mb-2">End Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-1 sm:px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all bg-white text-xs sm:text-base sm:input"
                  style={{ minHeight: '40px', colorScheme: 'light' }}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2 sm:gap-4">
              <button
                type="submit"
                disabled={loading}
                className="btn btn-primary bg-gradient-to-r from-blue-500 to-cyan-600 hover:from-blue-600 hover:to-cyan-700 flex items-center justify-center gap-2 min-w-[120px]"
              >
                {loading ? 'Loading...' : 'Search'}
              </button>
            </div>
          </form>
        </div>

      {/* Error Message */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 sm:p-4">
          <p className="text-red-800">{error}</p>
        </div>
      )}

      {/* Achievements List */}
      {!loading && !error && (
        <div className="space-y-4">
          {!hasSearched ? (
            <div className="bg-white rounded-lg sm:shadow-sm border border-gray-200 p-8 sm:p-12 text-center">
              <Trophy className="h-16 w-16 text-gray-300 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">Search for Achievements</h3>
              <p className="text-gray-600">Select a date range and click "Search Achievements" to view all your achievements (FTP, LTHR, Best Power, Best Pace, etc.)</p>
            </div>
          ) : achievements.length === 0 ? (
            <div className="bg-white rounded-lg sm:shadow-sm border border-gray-200 p-8 sm:p-12 text-center">
              <Trophy className="h-16 w-16 text-gray-300 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No achievements found</h3>
              <p className="text-gray-600">Try selecting a different date range</p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                <p className="text-sm text-gray-600">
                  Found {achievements.length} achievement{achievements.length !== 1 ? 's' : ''}
                </p>
                <div className="flex items-center gap-2">
                  <label className="text-sm font-medium text-gray-700">Sort by:</label>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="date">Date (Newest First)</option>
                    <option value="type">Type & Value (Highest First)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4">
                {sortedAchievements.map((achievement) => (
                  <AchievementCard
                    key={achievement.id}
                    achievement={achievement}
                    isProcessing={processingIds.has(makeKey(achievement))}
                    responded={respondedMap[makeKey(achievement)]}
                    onAccept={handleAccept}
                    onDismiss={handleDismiss}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="flex items-center justify-center py-12">
          <div className="text-center">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mb-4"></div>
            <p className="text-gray-600">Loading achievements...</p>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};

export default Achievements;
