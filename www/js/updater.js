/* Block Eviscerate Mobile — Offline-Safe In-App GitHub Releases Updater
 * NEVER accesses the network during gameplay or boot.
 * Only fetches GitHub Releases API when the user taps "Check for Updates".
 * Inside the Android APK shell, downloads & installs the new APK in-app via
 * window.BEMAndroidUpdater (no Chrome redirect!).
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    API_BASE: 'https://api.github.com/repos/'
  };

  function parseSemver(tag) {
    return String(tag || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  }

  function isNewer(remoteTag, localVer) {
    const a = parseSemver(remoteTag), b = parseSemver(localVer);
    for (let i = 0; i < 3; i++) {
      if ((a[i] || 0) > (b[i] || 0)) return true;
      if ((a[i] || 0) < (b[i] || 0)) return false;
    }
    return false;
  }

  function hasNativeUpdater() {
    return !!(global.BEMAndroidUpdater && typeof global.BEMAndroidUpdater.checkAndDownload === 'function');
  }

  async function checkForUpdates(onStatus) {
    const C = BEM.CONFIG;
    const repo = C.GITHUB_REPO;
    const currentVer = C.APP_VERSION;
    const report = (state, text, progress = 0) => onStatus && onStatus({ state, text, progress });

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      report('offline', 'Device is offline. Connect briefly to check for updates.');
      return { ok: false, offline: true };
    }

    report('checking', `Checking ${repo} (current v${currentVer})...`, 10);

    // Native Android APK path: fetch + download + trigger in-app PackageInstaller without leaving app!
    if (hasNativeUpdater()) {
      return new Promise(resolve => {
        global.__bemUpdateCallback = payload => {
          const data = typeof payload === 'string' ? JSON.parse(payload) : payload;
          report(data.state || 'info', data.message || '', data.progress || 0);
          if (data.done) resolve(data);
        };
        try {
          global.BEMAndroidUpdater.checkAndDownload(repo, currentVer);
        } catch (err) {
          report('error', 'Native updater bridge failed: ' + err.message);
          resolve({ ok: false, error: err.message });
        }
      });
    }

    // Mobile browser / PWA fallback path (still strictly manual on button press!)
    try {
      const resp = await fetch(`${CONFIG.API_BASE}${repo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store'
      });
      if (resp.status === 404) {
        report('uptodate', `v${currentVer} installed. No GitHub Releases published yet.`);
        return { ok: true, upToDate: true };
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const rel = await resp.json();
      const latestTag = rel.tag_name || rel.name || currentVer;
      if (!isNewer(latestTag, currentVer)) {
        report('uptodate', `You are on the latest version (v${currentVer}).`, 100);
        return { ok: true, upToDate: true, latestTag };
      }
      const apkAsset = (rel.assets || []).find(a => /\.apk$/i.test(a.name || ''));
      if (apkAsset) {
        report('available', `Update ${latestTag} ready! Install via Android APK or refresh PWA.`, 100);
        return { ok: true, available: true, latestTag, apkUrl: apkAsset.browser_download_url };
      }
      // Refresh PWA service worker cache if available
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update();
      }
      report('available', `New release ${latestTag} found on GitHub!`, 100);
      return { ok: true, available: true, latestTag };
    } catch (err) {
      report('error', `Update check failed (offline play unaffected): ${err.message}`);
      return { ok: false, error: err.message };
    }
  }

  BEM.Updater = { CONFIG, isNewer, hasNativeUpdater, checkForUpdates };
  if (typeof module !== 'undefined' && module.exports) module.exports = BEM.Updater;
})(typeof window !== 'undefined' ? window : globalThis);
