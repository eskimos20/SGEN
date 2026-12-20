import { useState, useEffect } from 'react';
import { X, Sparkles, Info } from 'lucide-react';
import api from '../../api/axios';

// No hardcoded fallback - version must come from backend

const VERSION_NOTES = [
  {
    title: 'Workout Mode — Immersive Player & Android',
    date: '2026-12-21',
    features: [
      {
        icon: '🖥️',
        title: 'Immersive Full-Screen Riding',
        description: 'The moment you start pedaling the player takes over the whole screen — menus and page chrome hide so the graph and metrics get maximum space. Coast or pause and the normal layout returns; pedal again and you are back in full screen. Works great in landscape on your phone too.'
      },
      {
        icon: '📱',
        title: 'Bluetooth in the Android App',
        description: 'Workout Mode now works inside the SGEN Android app — trainers, sensors and controllers connect natively over Bluetooth LE, with stable device addresses and automatic reconnect.'
      },
      {
        icon: '🔊',
        title: 'Sound On/Off Toggle',
        description: 'A speaker toggle in the Workout Mode header controls the interval countdown beeps — your choice is remembered between rides.'
      },
      {
        icon: '🎨',
        title: 'Player Polish',
        description: 'Bars now use the exact same zone colors as the Calendar, ERG changes ramp in smoothly over one second, and a new Avg Cadence tile completes the metrics row.'
      }
    ]
  },
  {
    title: 'Workout Mode',
    date: '2026-12-20',
    features: [
      {
        icon: '🚴',
        title: 'Ride Workouts on Your Trainer',
        description: 'A brand new Workout Mode turns SGEN into a real indoor trainer app. Connect your smart trainer over Bluetooth and ride today\'s scheduled workout with full ERG control — the trainer follows every interval automatically.'
      },
      {
        icon: '📶',
        title: 'Direct Bluetooth Device Support',
        description: 'Pair your trainer, power meter, heart rate strap and Zwift Click/Play controllers straight from the page — no companion apps needed. Devices are remembered and reconnect automatically when you return.'
      },
      {
        icon: '🎮',
        title: 'Live Ride Screen',
        description: 'Zone-colored workout graph with a moving cursor, target/power/heart rate/cadence/speed tiles, ±1W intensity trim from the Click buttons, auto start when you pedal and auto pause when you stop.'
      },
      {
        icon: '🔔',
        title: 'Interval Countdown',
        description: 'Audible 3-2-1 countdown beeps and a pulsing zone-colored flash mark every interval change. Sound can be toggled on or off from the Workout Mode header.'
      },
      {
        icon: '💾',
        title: 'Save & Upload',
        description: 'Finished rides save with RPE, feel and notes — then upload to Intervals.icu with accurate lap-by-lap intervals, exactly like a recorded outdoor ride.'
      }
    ]
  },
  {
    title: 'Garmin Connect — Live Sync',
    date: '2026-11-26',
    features: [
      {
        icon: '⌚',
        title: 'Real-Time Garmin Push',
        description: 'New activities arrive instantly via Garmin Push with full detail — GPS, heart rate and power streams, laps and intervals. Wellness data (sleep, stress, HRV, daily metrics) and Move IQ activities sync automatically too.'
      },
      {
        icon: '🏋️',
        title: 'Workouts Straight to Your Watch',
        description: 'Workouts created in SGEN are pushed directly to your Garmin Connect calendar — no more detour via Intervals.icu. Rescheduling or deleting an event updates or removes the workout in Garmin automatically.'
      },
      {
        icon: '🔧',
        title: 'Push Reliability Fixes',
        description: 'Fixed stream and interval persistence, Move IQ summaries, authenticated FIT file downloads and workout upload content type — incoming push items now process cleanly with automatic retries.'
      },
      {
        icon: '🔌',
        title: 'Intervals.icu Still Works',
        description: 'Garmin is optional. Without a direct connection everything keeps working through Intervals.icu — activities, wellness, planned workouts and uploads are unchanged.'
      }
    ]
  },
  {
    title: 'Personal Records',
    date: '2026-11-04',
    features: [
      {
        icon: '🏅',
        title: 'All-Time Best Power',
        description: 'Your best average power for every duration from 1 second to 60 minutes — detected from your stored streams and updated automatically when you set a new record.'
      },
      {
        icon: '🏃',
        title: 'All-Time Best Pace',
        description: 'Your fastest pace for standard distances from 400m to Marathon, shown in min/km with the date each record was set.'
      },
      {
        icon: '📊',
        title: 'Personal Records Card',
        description: 'A new collapsible section under Top 3 VO2Max & FTP shows both record lists. Every new activity is checked against all records automatically.'
      }
    ]
  },
  {
    title: 'Performance & Reliability Update',
    date: '2026-11-04',
    features: [
      {
        icon: '📈',
        title: 'Background Activity Analysis',
        description: 'Every activity is now analyzed exactly once when it is stored — new activities included. Statistics views never re-scan streams; results are served instantly from stored analysis.'
      },
      {
        icon: '🔄',
        title: 'Hourly Analysis Sweep',
        description: 'A scheduled background job walks all stored activities hourly and fills any missing analysis — the FTP/VO2Max top-3 lists stay complete automatically.'
      },
      {
        icon: '🏆',
        title: 'Local Achievement Detection',
        description: 'FTP upgrades, LTHR upgrades, best power and best pace are now detected locally for activities that bypass Intervals.icu — ready for direct Garmin push.'
      },
      {
        icon: '🗓️',
        title: 'Calendar Events Mirrored',
        description: 'Calendar events are served from the local mirror and edits write straight through — consistent with activities, wellness, and athlete data.'
      },
      {
        icon: '🎛️',
        title: 'Corrected Connection Toggles',
        description: 'Connection toggles now show the true values from Intervals.icu, and only API-writable settings are editable. Read-only provider flags display their real state.'
      }
    ]
  },
  {
    title: 'Garmin Connect Integration',
    date: '2026-11-02',
    features: [
      {
        icon: '⌚',
        title: 'Connect Your Garmin Account',
        description: 'Link Garmin Connect under Profile to sync activities, wellness, and fitness data directly. OAuth login with secure token storage.'
      },
      {
        icon: '📥',
        title: 'Historical Import via Intervals.icu',
        description: 'Import your full activity history in one click — activities, streams, intervals, events, wellness, and athlete profile are stored in a local mirror for instant access.'
      },
      {
        icon: '⚡',
        title: 'Local Data Mirror',
        description: 'Statistics, calendar, activity details, route maps, power and pace curves, and wellness now load from the local database instead of external APIs — faster loads and no rate limits.'
      },
      {
        icon: '🗑️',
        title: 'Full Disconnect Cleanup',
        description: 'Disconnecting Garmin removes all imported and mirrored data — activities, streams, wellness, fitness history, and mirror tables.'
      }
    ]
  },
  {
    title: 'Training Totals and Fitness & Form',
    date: '2026-10-27',
    features: [
      {
        icon: '📊',
        title: 'Training Totals Date Range',
        description: 'Training Totals has its own date picker for activity totals, zone time, and intensity distribution. The selected date range is independent of the Fitness & Form period slider.'
      },
      {
        icon: '🗓️',
        title: 'Fitness & Form Period Slider',
        description: 'The period slider controls the CTL/ATL, Form, and power curve charts in Fitness & Form only. Changing it does not change Training Totals.'
      },
      {
        icon: '📱',
        title: 'Remembered Panel and Period Settings',
        description: 'The Fitness & Form period and expanded or collapsed panel choices are remembered across sessions on web and Android.'
      }
    ]
  },
  {
    title: 'One-Tap App Updates',
    date: '2026-10-22',
    features: [
      {
        icon: '⬆️',
        title: 'In-App Update Installation',
        description: 'App updates now download and install directly inside the app — no more hunting for the APK in your file manager. The first update may ask you to allow "install unknown apps" once.'
      }
    ]
  },
  {
    title: 'Calendar DST Fix',
    date: '2026-10-22',
    features: [
      {
        icon: '🕐',
        title: 'Workouts Hidden Around Daylight Saving',
        description: 'Fixed a bug where planned workouts could disappear from the calendar around the daylight saving time change (e.g. Sunday 25 Oct). Date ranges are now calculated without timezone side effects.'
      }
    ]
  },
  {
    title: 'Longer Build Cycles',
    date: '2026-10-21',
    features: [
      {
        icon: '📅',
        title: '4 Build / 1 Deload Weeks',
        description: 'The Scheduler now supports a 4-week build cycle followed by 1 deload week, in addition to the existing 2- and 3-week options. Progressive week load ramps across all four build weeks.'
      },
      {
        icon: '🗓️',
        title: 'Every Other Week Scheduling',
        description: 'Schedule workouts on even or odd ISO weeks only (e.g. weeks 45, 47, 49). Available when deload weeks are not enabled – the schedule is generated without progression.'
      }
    ]
  },
  {
    title: 'Mobile Activity View',
    date: '2026-10-07',
    features: [
      {
        icon: '📱',
        title: 'Better Long Activity Names on Mobile',
        description: 'The edit/delete/close buttons in the activity view now sit on their own row on mobile, so long activity names use the full width instead of wrapping one word per line.'
      }
    ]
  },
  {
    title: 'Provider Connections',
    date: '2026-10-06',
    features: [
      {
        icon: '🔌',
        title: 'New Connections Page',
        description: 'A new Connections page (between Gear and Profile) lists all your linked Intervals.icu providers – Garmin, Zwift, Wahoo, Polar, Suunto, Coros, Concept2, Zepp, Huawei, Oura and Whoop.'
      },
      {
        icon: '⚙️',
        title: 'Manage Sync Settings',
        description: 'Toggle each provider\'s sync options directly from SGEN – e.g. Download activities, Download wellness and Upload planned workouts. Changes apply instantly on Intervals.icu.'
      }
    ]
  },
  {
    title: 'Unified Top 3',
    date: '2026-09-16',
    features: [
      {
        icon: '🏆',
        title: 'One Top 3 for FTP & VO2Max',
        description: 'The Statistics page now shows a single Top 3 list for FTP and VO2Max. Indoor and outdoor results compete in the same ranking – each entry is marked 🏠 Indoor or 🌳 Outdoor.'
      }
    ]
  },
  {
    title: 'Zwift Integration',
    date: '2026-09-14',
    features: [
      {
        icon: '🔗',
        title: 'Connect Your Zwift Account',
        description: 'A new Zwift section in your Profile lets you enter your Zwift username and password and test the connection before saving.'
      },
      {
        icon: '🚴',
        title: 'Automatic FTP Sync to Zwift',
        description: 'Whenever your Indoor FTP is updated – by an accepted achievement or a manual edit – the new value is pushed straight to your Zwift profile and verified automatically.'
      },
      {
        icon: '⚖️',
        title: 'Weight & Height Sync',
        description: 'Your weight and height from intervals.icu are synced to your Zwift profile on every update, keeping FTP, weight and height consistent across both platforms.'
      },
      {
        icon: '🏠',
        title: 'Indoor/Outdoor Top 3 Fix',
        description: 'Older FTP and VO2Max records are now correctly classified as indoor (VirtualRide, trainer activities) or outdoor, so the separate Top 3 lists on the Statistics page show the right rides in each group.'
      }
    ]
  },
  {
    title: 'Indoor FTP',
    date: '2026-09-14',
    features: [
      {
        icon: '🏠',
        title: 'Indoor FTP in Sport Settings',
        description: 'Each sport with FTP now has a separate Indoor FTP field. Indoor activities (trainer, VirtualRide, VirtualRun, etc.) use Indoor FTP for all zone, TSS and kcal calculations – with automatic fallback to regular FTP when not set.'
      },
      {
        icon: '⚡',
        title: 'Choose FTP Source',
        description: 'Pick Outdoor or Indoor FTP when scheduling in the Scheduler, scheduling from workout search, creating a workout, or previewing search results.'
      },
      {
        icon: '🏆',
        title: 'Indoor-Aware Achievements & Top 3',
        description: 'FTP achievements from indoor activities update Indoor FTP (outdoor updates regular FTP), and the Statistics page now shows separate Indoor/Outdoor Top 3 lists for FTP and VO2Max.'
      }
    ]
  },
  {
    title: 'Sport-Specific Lap Interval Settings',
    date: '2026-09-07',
    features: [
      {
        icon: '',
        title: 'Lap Interval Toggles per Sport',
        description: 'Each sport with FTP now has "Use Laps for Power Intervals" and "Keep All Laps" toggles in Sport Settings. Their Enabled/Disabled status is shown directly on each Sport Settings card, and the toggles include hover explanations.'
      }
    ]
  },
  {
    title: 'Activity Zone Breakdown & Zone Consistency',
    date: '2026-09-03',
    features: [
      {
        icon: '💓',
        title: 'Time in Power & HR Zones per Activity',
        description: 'Each expanded activity now shows Time in Power Zones and Time in HR Zones directly under the Activity Overview chart, using the same pie chart style as the statistics page but sized for the activity view.'
      },
      {
        icon: '🎨',
        title: 'Consistent Zone Colors & Codes',
        description: 'Zone names, colors and display labels are now centralized in zoneUtils.js and reused across the entire app, ensuring all zone charts use the same color palette and zone definitions.'
      },
      {
        icon: '',
        title: 'Interval Start Heart Rate for AI',
        description: 'OpenAI analysis now receives richer interval data: average watts, heart rate at the start of each interval, average heart rate, and max heart rate, enabling better insight into how hard each interval begins.'
      }
    ]
  }
];


const VersionNotifier = ({ isVisible, onDismiss }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [currentVersion, setCurrentVersion] = useState(null);
  const [versionMarkedAsSeen, setVersionMarkedAsSeen] = useState(false);

  useEffect(() => {
    // Fetch current version from backend
    const fetchVersion = async () => {
      try {
        const response = await api.get('/statistics/current-version');
        if (response.data.version) {
          setCurrentVersion(response.data.version);
        }
      } catch (error) {
        console.error('Failed to fetch current version:', error);
        // No fallback - version notifier requires database to work
      }
    };

    if (isVisible) {
      fetchVersion();
      // Auto-expand after a short delay, but only on non-mobile screens
      const timer = setTimeout(() => setIsExpanded(true), 1000);
      return () => clearTimeout(timer);
    }
  }, [isVisible]);

  if (!isVisible || !currentVersion) return null;

  const handleDismiss = async () => {
    // Mark version as seen and close the notifier
    if (!versionMarkedAsSeen) {
      try {
        await api.post('/statistics/version-seen', { version: currentVersion });
        setVersionMarkedAsSeen(true);
      } catch (error) {
        // Silently fail - version notifier requires database to work
      }
    }
    onDismiss();
  };

  const handleToggleExpand = () => {
    setIsExpanded(!isExpanded);
  };

  return (
    <div className="w-full">
      {/* Notification bubble */}
      <div
        className={`
          relative bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-xl shadow-2xl
          transition-all duration-300 cursor-pointer
          ${isExpanded ? 'w-full' : 'w-auto'}
          animate-none
        `}
        onClick={handleToggleExpand}
      >
        <div className="flex items-center gap-2 sm:gap-3 p-3 sm:p-4">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" />
            <span className="font-semibold text-xs sm:text-sm">What's New</span>
          </div>
          
          <div className="flex items-center gap-2">
            {!isExpanded && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleExpand();
                }}
                className="text-xs bg-white/20 px-2 py-1 rounded-full hover:bg-white/30 transition-colors"
              >
                v{currentVersion}
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleDismiss();
              }}
              className="p-1 hover:bg-white/20 rounded-lg transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Expanded content */}
        {isExpanded && (
          <div className="border-t border-white/20 p-3 sm:p-4 bg-black/10 max-h-[50vh] sm:max-h-[70vh] overflow-y-auto">
            <div className="space-y-4 sm:space-y-5">
              {VERSION_NOTES.map((note, noteIndex) => (
                <div key={noteIndex} className="space-y-2 sm:space-y-3">
                  {/* Header */}
                  <div>
                    <h3 className="font-bold text-base sm:text-lg mb-1">{note.title}</h3>
                    <p className="text-xs sm:text-sm text-white/80">
                      {noteIndex === 0 ? `Version ${currentVersion}` : 'Previously'} • {note.date}
                    </p>
                  </div>

                  {/* Features */}
                  <div className="space-y-2 sm:space-y-3">
                    <h4 className="font-semibold text-xs sm:text-sm text-white/90">
                      {noteIndex === 0 ? '✨ New Features' : '✓ Previously Released'}
                    </h4>
                    {note.features.map((feature, index) => (
                      <div key={index} className="flex gap-2 sm:gap-3">
                        <span className="text-base sm:text-lg">{feature.icon}</span>
                        <div className="flex-1">
                          <p className="font-medium text-xs sm:text-sm">{feature.title}</p>
                          <p className="text-xs text-white/80 leading-relaxed">{feature.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Glow effect */}
      <div className="absolute inset-0 bg-blue-400/20 rounded-xl blur-xl -z-10 animate-pulse" />
    </div>
  );
};

export default VersionNotifier;
