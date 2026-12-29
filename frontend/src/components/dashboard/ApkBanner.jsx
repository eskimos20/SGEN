import { Smartphone, Download, RefreshCw } from 'lucide-react';
import { isCapacitor } from '../../config/api.config';

/** Android app download (web mobile) / update (Capacitor shell) banner. */
const ApkBanner = ({ apkVersion, installedApkVersion, showApkUpdate, apkUpdating, updateApp, downloadApk }) => (
  <div className="bg-gradient-to-r from-green-50 to-emerald-50 rounded-xl sm:shadow-sm border border-green-200 p-3 sm:p-6">
    <div className="flex items-start gap-4">
      <div className="p-3 bg-green-100 rounded-lg flex-shrink-0">
        <Smartphone className="h-6 w-6 text-green-600" />
      </div>
      <div className="flex-1">
        {isCapacitor ? (
          showApkUpdate ? (
            <>
              <h3 className="font-semibold text-gray-900 mb-1">App Update Available</h3>
              <p className="text-sm text-gray-600 mb-3">
                A new version ({apkVersion}) is available. You have version {installedApkVersion}.
                Update to get the latest features and improvements.
              </p>
              <button
                onClick={updateApp}
                disabled={apkUpdating}
                className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-medium disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${apkUpdating ? 'animate-spin' : ''}`} />
                {apkUpdating ? 'Downloading…' : 'Update App'}
              </button>
            </>
          ) : (
            <>
              <h3 className="font-semibold text-gray-900 mb-1">App Up to Date</h3>
              <p className="text-sm text-gray-600">
                You have the latest version ({installedApkVersion || apkVersion}).
              </p>
            </>
          )
        ) : (
          <>
            <h3 className="font-semibold text-gray-900 mb-1">Get the Android App</h3>
            <p className="text-sm text-gray-600 mb-3">
              Download our Android app for a better mobile experience. Install it directly - no Google Play needed.
            </p>
            <button
              onClick={downloadApk}
              className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-medium"
            >
              <Download className="h-4 w-4" />
              Download APK
            </button>
          </>
        )}
      </div>
    </div>
  </div>
);

export default ApkBanner;
