import React, { useState, useEffect } from 'react';
import {
  Download,
  CheckCircle2,
  Smartphone,
  Monitor,
  Share,
  MoreVertical,
  X,
  Sparkles,
} from 'lucide-react';
import {
  PWA_APPS,
  setActivePwaRole,
  getDeferredPrompt,
  clearDeferredPrompt,
  isStandaloneApp,
} from '../utils/pwaManager';
import { useToast } from '../context/ToastContext';

/**
 * Reusable PWA Download/Install CTA for Customer (/login), Vendor Panel, and Admin (/admin/login).
 * Switches the active manifest, icon, and theme to match `role` before triggering install.
 */
const AppInstallButton = ({ role = 'customer', variant = 'card', className = '' }) => {
  const { success, info } = useToast();
  const appConfig = PWA_APPS[role] || PWA_APPS.customer;

  const [promptReady, setPromptReady] = useState(() => Boolean(getDeferredPrompt(role)));
  const [installed, setInstalled] = useState(() => isStandaloneApp());
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    setActivePwaRole(role);
    setPromptReady(Boolean(getDeferredPrompt(role)));

    const onPromptReady = () => setPromptReady(Boolean(getDeferredPrompt(role)));
    const onInstalled = () => {
      setInstalled(true);
      setPromptReady(false);
      setGuideOpen(false);
      success(`${appConfig.name} installed!`);
    };

    window.addEventListener('sr-pwa-prompt-ready', onPromptReady);
    window.addEventListener('sr-pwa-installed', onInstalled);
    return () => {
      window.removeEventListener('sr-pwa-prompt-ready', onPromptReady);
      window.removeEventListener('sr-pwa-installed', onInstalled);
    };
  }, [role, appConfig.name, success]);

  const handleInstallClick = async () => {
    setActivePwaRole(role);

    if (installed) {
      info(`${appConfig.name} is already running as an installed app.`);
      return;
    }

    const deferred = getDeferredPrompt(role);
    if (deferred) {
      try {
        await deferred.prompt();
        const choiceResult = await deferred.userChoice;
        clearDeferredPrompt();
        setPromptReady(false);
        if (choiceResult?.outcome === 'accepted') {
          success(`Installing ${appConfig.name}...`);
          setInstalled(true);
        } else {
          info('App installation dismissed.');
        }
        return;
      } catch (err) {
        console.warn('PWA prompt fallback:', err?.message);
      }
    }

    // Fallback instructions modal when browser has not yet exposed native beforeinstallprompt (e.g., iOS Safari or preview)
    setGuideOpen(true);
  };

  const renderButton = () => {
    if (variant === 'compact') {
      return (
        <button
          type="button"
          onClick={handleInstallClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-[11px] shadow-2xs transition cursor-pointer active:scale-95 ${appConfig.accentBg} text-white ${className}`}
          title={`Download ${appConfig.name} App`}
        >
          <img
            src={appConfig.icon192}
            alt={appConfig.shortName}
            className="w-4 h-4 rounded object-cover border border-white/40"
          />
          {installed ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">App Installed</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>Download {appConfig.shortName}</span>
            </>
          )}
        </button>
      );
    }

    if (variant === 'sidebar') {
      return (
        <div className={`rounded-2xl p-3 border space-y-2 shadow-2xs ${appConfig.softBg} ${className}`}>
          <div className="flex items-center gap-2.5">
            <img
              src={appConfig.icon192}
              alt={appConfig.name}
              className="w-9 h-9 rounded-xl shadow-xs border border-white shrink-0"
            />
            <div className="min-w-0 text-left">
              <div className="text-[11px] font-black truncate">{appConfig.name}</div>
              <div className="text-[9.5px] opacity-75 truncate">Install standalone app</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleInstallClick}
            className={`w-full py-1.5 px-3 rounded-xl font-black text-[10.5px] text-white flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer active:scale-95 ${appConfig.accentBg}`}
          >
            {installed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
            <span>{installed ? 'App Installed' : `Download ${appConfig.shortName} App`}</span>
          </button>
        </div>
      );
    }

    // Default: 'card' variant for Login, AdminLogin, and mobile drawers
    return (
      <div
        className={`rounded-2xl p-3.5 sm:p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs ${appConfig.softBg} ${className}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={appConfig.icon192}
            alt={appConfig.name}
            className="w-11 h-11 rounded-2xl shadow-sm border-2 border-white shrink-0"
          />
          <div className="min-w-0 text-left">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs sm:text-sm font-black tracking-tight truncate">
                {appConfig.name}
              </span>
              <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${appConfig.badgeClass}`}>
                {role === 'customer' ? 'Customer App' : role === 'vendor' ? 'Vendor App' : 'Admin App'}
              </span>
            </div>
            <p className="text-[11px] opacity-80 leading-snug mt-0.5 line-clamp-2">
              {appConfig.tagline}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleInstallClick}
          className={`w-full sm:w-auto px-4 py-2.5 rounded-xl font-black text-xs text-white flex items-center justify-center gap-1.5 transition shadow-sm cursor-pointer active:scale-95 shrink-0 ${appConfig.accentBg}`}
        >
          {installed ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>App Installed</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Download App</span>
            </>
          )}
        </button>
      </div>
    );
  };

  const isIos =
    typeof navigator !== 'undefined' &&
    /iphone|ipad|ipod/i.test(navigator.userAgent || '');

  return (
    <>
      {renderButton()}

      {guideOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5 text-left animate-fadeIn">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <img
                  src={appConfig.icon192}
                  alt={appConfig.name}
                  className="w-12 h-12 rounded-2xl shadow-md border border-slate-200 shrink-0"
                />
                <div>
                  <h3 className="text-base font-black text-slate-900">{appConfig.name}</h3>
                  <p className="text-[11px] text-slate-500 font-medium">{appConfig.tagline}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {promptReady ? (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-3">
                <p className="text-xs font-bold text-emerald-900">
                  Browser installer is ready for {appConfig.name}!
                </p>
                <button
                  type="button"
                  onClick={handleInstallClick}
                  className={`w-full py-2.5 rounded-xl font-black text-xs text-white flex items-center justify-center gap-2 cursor-pointer shadow-sm ${appConfig.accentBg}`}
                >
                  <Download className="w-4 h-4" />
                  <span>Install {appConfig.name} Now</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-slate-700">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[10.5px] font-bold">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>Quick 1-Step App Installation</span>
                </div>

                {isIos ? (
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center gap-2 font-black text-slate-900">
                      <Smartphone className="w-4 h-4 text-blue-600" />
                      <span>iPhone / iPad (Safari)</span>
                    </div>
                    <p className="leading-relaxed text-slate-600">
                      1. Tap the <strong>Share</strong> icon (<Share className="w-3.5 h-3.5 inline text-blue-600" />) at the bottom of Safari.
                      <br />
                      2. Scroll and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong> to install <strong>{appConfig.name}</strong> with its own icon.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="flex items-center gap-2 font-black text-slate-900">
                        <Smartphone className="w-4 h-4 text-emerald-600" />
                        <span>Android (Chrome / Edge)</span>
                      </div>
                      <p className="leading-relaxed text-slate-600">
                        Tap the browser menu (<MoreVertical className="w-3.5 h-3.5 inline" />) in the top corner and select{' '}
                        <strong>&ldquo;Install app&rdquo;</strong> or <strong>&ldquo;Add to Home screen&rdquo;</strong>.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="flex items-center gap-2 font-black text-slate-900">
                        <Monitor className="w-4 h-4 text-indigo-600" />
                        <span>Desktop (Chrome / Edge)</span>
                      </div>
                      <p className="leading-relaxed text-slate-600">
                        Click the <strong>Install App</strong> icon on the right side of the address bar, or open menu <strong>⋮ → Cast, save, and share → Install page as app</strong>.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white font-bold text-xs cursor-pointer transition"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default AppInstallButton;
