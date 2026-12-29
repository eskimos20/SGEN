import { useState, useEffect } from 'react';
import api from '../api/axios';
import { isCapacitor, getServerBaseUrl } from '../config/api.config';
import { getToken } from '../services/tokenService.js';

/** Android APK availability plus the install/update actions. The status
 *  check runs once per dashboard visit; inside the Capacitor shell the
 *  installed version is compared with the server build. */
export const useApkStatus = (enabled) => {
  const [apkAvailable, setApkAvailable] = useState(false);
  const [apkUrl, setApkUrl] = useState(null);
  const [apkVersion, setApkVersion] = useState(null);
  const [installedApkVersion, setInstalledApkVersion] = useState(null);
  const [showApkUpdate, setShowApkUpdate] = useState(false);
  const [apkUpdating, setApkUpdating] = useState(false);

  useEffect(() => {
    if (!enabled) return;

    const checkApkStatus = async () => {
      try {
        const response = await api.get('/downloads/android/status');
        if (!response.data.available) return;
        setApkAvailable(true);
        setApkVersion(response.data.version || null);
        const baseUrl = getServerBaseUrl();
        setApkUrl(`${baseUrl}${response.data.downloadUrl}`);

        if (isCapacitor) {
          try {
            const { App } = await import('@capacitor/app');
            const appInfo = await App.getInfo();
            setInstalledApkVersion(appInfo.version);

            const serverVersion = response.data.version;
            if (serverVersion && serverVersion !== 'unknown' && serverVersion !== appInfo.version) {
              setShowApkUpdate(true);
            }
          } catch (err) {
            // Version undeterminable — offer the update rather than hiding it.
            setShowApkUpdate(true);
          }
        }
      } catch (error) {
        console.error('APK status check failed:', error);
      }
    };

    checkApkStatus();
  }, [enabled]);

  const updateApp = async () => {
    if (apkUpdating) return;
    setApkUpdating(true);
    // Version + timestamp make the URL unique so no cached copy is served
    const directFileUrl = `${getServerBaseUrl()}/downloads/sgen-android.apk?v=${encodeURIComponent(apkVersion || 'latest')}&t=${Date.now()}`;

    try {
      // Native plugin downloads the APK and fires the system
      // installer intent directly — same flow as GearLink.
      const { registerPlugin } = await import('@capacitor/core');
      const AppUpdate = registerPlugin('AppUpdate');
      const result = await AppUpdate.downloadAndInstall({ url: directFileUrl });
      if (result?.needsPermission) {
        alert('Allow "Install unknown apps" for SGEN in the settings screen that just opened, then tap Update App again.');
      }
    } catch (err) {
      console.error('Update error:', err);
      // Fallback: open the APK URL in the browser so it can be
      // downloaded and installed manually
      try {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url: directFileUrl });
      } catch (browserErr) {
        window.open(directFileUrl, '_blank');
      }
    } finally {
      setApkUpdating(false);
    }
  };

  const downloadApk = async () => {
    try {
      const token = getToken();
      if (!token) {
        alert('Please log in to download the app');
        return;
      }

      // Cache-busted so the newest build is always fetched
      const response = await fetch(`${apkUrl}?t=${Date.now()}`, {
        headers: { 'Authorization': `Bearer ${token}` },
        cache: 'no-store'
      });

      if (!response.ok) throw new Error('Download failed');

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sgen-android-${apkVersion || 'latest'}.apk`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download error:', err);
      alert('Failed to download APK. Please try again.');
    }
  };

  return {
    apkAvailable, apkUrl, apkVersion, installedApkVersion,
    showApkUpdate, apkUpdating, updateApp, downloadApk,
  };
};
