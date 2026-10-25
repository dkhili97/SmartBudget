import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  ExternalLink,
  X,
  Copy,
  Check,
  Sparkles,
  CheckCircle2,
  Globe,
  RefreshCw,
  GitBranch,
  GitCommit,
  ShieldCheck,
  Download,
  AlertCircle,
  Clock,
  Settings2,
} from 'lucide-react';
import { AppUpdateInfo, GitHubUpdateConfig } from '../types';

interface ApkUpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentVersion: string;
  currentBuildHash?: string;
  githubConfig?: GitHubUpdateConfig;
  updateInfo?: AppUpdateInfo | null;
  isCheckingUpdate?: boolean;
  onCheckUpdate: (customRepo?: string, customBranch?: string) => Promise<AppUpdateInfo | null>;
  onPerformUpdate: () => Promise<void>;
  onSaveGithubConfig: (config: Partial<GitHubUpdateConfig>) => void;
  onTriggerTestUpdate?: () => void;
}

export const ApkUpdateModal: React.FC<ApkUpdateModalProps> = ({
  isOpen,
  onClose,
  currentVersion,
  currentBuildHash,
  githubConfig,
  updateInfo,
  isCheckingUpdate = false,
  onCheckUpdate,
  onPerformUpdate,
  onSaveGithubConfig,
  onTriggerTestUpdate,
}) => {
  const [activeSection, setActiveSection] = useState<'update' | 'install'>('update');
  const [platform, setPlatform] = useState<'android' | 'ios'>('android');
  const [copiedDirect, setCopiedDirect] = useState(false);
  const [copiedOrigin, setCopiedOrigin] = useState(false);

  const [repoInput, setRepoInput] = useState(githubConfig?.repoUrl || '');
  const [branchInput, setBranchInput] = useState(githubConfig?.branch || 'main');
  const [autoCheck, setAutoCheck] = useState(githubConfig?.autoCheckOnStartup ?? true);
  const [configSavedToast, setConfigSavedToast] = useState(false);
  const [isUpdatingNow, setIsUpdatingNow] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  const directStandaloneUrl =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://ais-pre-a6qgiudfqqbzdg5nrz5sfr-162483565558.europe-west2.run.app';
  const cloudRunUrl = 'https://ais-pre-a6qgiudfqqbzdg5nrz5sfr-162483565558.europe-west2.run.app';

  useEffect(() => {
    setRepoInput(githubConfig?.repoUrl || '');
    setBranchInput(githubConfig?.branch || 'main');
    setAutoCheck(githubConfig?.autoCheckOnStartup ?? true);
  }, [githubConfig?.repoUrl, githubConfig?.branch, githubConfig?.autoCheckOnStartup]);

  useEffect(() => {
    const userAgent = navigator.userAgent || navigator.vendor || (window as any).opera;
    if (/iPad|iPhone|iPod/.test(userAgent) && !(window as any).MSStream) {
      setPlatform('ios');
    } else {
      setPlatform('android');
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  if (!isOpen) return null;

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedRepo = repoInput.trim();
    const cleanedBranch = branchInput.trim() || 'main';
    onSaveGithubConfig({
      repoUrl: cleanedRepo,
      branch: cleanedBranch,
      autoCheckOnStartup: autoCheck,
    });
    setConfigSavedToast(true);
    setTimeout(() => setConfigSavedToast(false), 2500);
    await onCheckUpdate(cleanedRepo, cleanedBranch);
  };

  const handleRunCheck = async () => {
    const cleanedRepo = repoInput.trim();
    const cleanedBranch = branchInput.trim() || 'main';
    if (cleanedRepo !== (githubConfig?.repoUrl || '') || cleanedBranch !== (githubConfig?.branch || 'main')) {
      onSaveGithubConfig({
        repoUrl: cleanedRepo,
        branch: cleanedBranch,
        autoCheckOnStartup: autoCheck,
      });
    }
    await onCheckUpdate(cleanedRepo, cleanedBranch);
  };

  const handleConfirmAndApplyUpdate = async () => {
    setIsUpdatingNow(true);
    await onPerformUpdate();
  };

  const handleInstallPwaNative = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  const handleCopyDirect = () => {
    navigator.clipboard.writeText(directStandaloneUrl);
    setCopiedDirect(true);
    setTimeout(() => setCopiedDirect(false), 2500);
  };

  const handleCopyCloud = () => {
    navigator.clipboard.writeText(cloudRunUrl);
    setCopiedOrigin(true);
    setTimeout(() => setCopiedOrigin(false), 2500);
  };

  const hasUpdate = Boolean(updateInfo?.hasUpdate);
  const ghCommit = updateInfo?.githubCommit;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-3 sm:p-4 animate-fadeIn">
      <div className="bg-white border border-slate-200 text-slate-800 w-full max-w-lg rounded-3xl shadow-2xl p-5 sm:p-6 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex justify-between items-start pb-3.5 border-b border-slate-100 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200">
              <RefreshCw className={`w-5 h-5 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Mises à Jour GitHub & Mobile
                </h2>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                  v{currentVersion}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Vérifiez les changements GitHub et actualisez l'application locale
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Switcher */}
        <div className="flex bg-slate-100 p-1 rounded-2xl mt-3.5 shrink-0">
          <button
            onClick={() => setActiveSection('update')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              activeSection === 'update'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5 text-emerald-600" />
            <span>Check Update & GitHub</span>
            {hasUpdate && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
            )}
          </button>
          <button
            onClick={() => setActiveSection('install')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              activeSection === 'install'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
            <span>Installation Téléphone</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto pr-1 mt-4 space-y-4">
          {activeSection === 'update' ? (
            <>
              {/* Current Status Hero Card */}
              <div
                className={`p-4 rounded-2xl border transition-all ${
                  hasUpdate
                    ? 'bg-gradient-to-br from-emerald-950 via-slate-900 to-teal-950 text-white border-emerald-600/60 shadow-lg'
                    : 'bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                        hasUpdate
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                          : 'bg-slate-800 text-slate-300 border border-slate-700'
                      }`}
                    >
                      {hasUpdate ? (
                        <>
                          <Sparkles className="w-3 h-3 text-emerald-400" />
                          <span>Nouvelle Mise à Jour Disponible</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          <span>Version Installée Active</span>
                        </>
                      )}
                    </span>
                    <h3 className="text-sm font-bold text-white pt-1">
                      {hasUpdate
                        ? `Nouvelle version v${updateInfo?.version || currentVersion} prête à installer`
                        : `SmartBudget Mobile v${currentVersion} est à jour`}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300 font-mono">
                      <span>Build #{updateInfo?.buildHash || currentBuildHash || 'local'}</span>
                      {githubConfig?.lastInstalledCommitSha && (
                        <span>• SHA local: {githubConfig.lastInstalledCommitSha.substring(0, 7)}</span>
                      )}
                    </div>
                  </div>

                  {/* Primary Check Update Button */}
                  <button
                    onClick={handleRunCheck}
                    disabled={isCheckingUpdate || isUpdatingNow}
                    className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 shadow-md transition-all active:scale-95 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                    <span>{isCheckingUpdate ? 'Vérification...' : 'Check Update'}</span>
                  </button>
                </div>

                {githubConfig?.lastCheckedAt && (
                  <p className="text-[10px] text-slate-400 mt-2.5 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-emerald-400" />
                    <span>
                      Dernière vérification :{' '}
                      {new Date(githubConfig.lastCheckedAt).toLocaleString('fr-FR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </p>
                )}

                {/* GitHub Latest Commit Details if fetched */}
                {ghCommit && (
                  <div className="mt-3 p-3 rounded-xl bg-slate-950/60 border border-emerald-500/30 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-emerald-400 flex items-center gap-1">
                        <GitCommit className="w-3.5 h-3.5" />
                        <span>Dernier Commit GitHub ({ghCommit.repoFullName}@{ghCommit.branch})</span>
                      </span>
                      <span className="font-mono text-[10px] bg-emerald-950 text-emerald-300 px-1.5 py-0.5 rounded border border-emerald-700/50">
                        {ghCommit.shortSha}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-white leading-snug">
                      {ghCommit.message}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Par {ghCommit.author} • {new Date(ghCommit.date).toLocaleString('fr-FR')}
                    </p>
                  </div>
                )}

                {/* Update Action Callout when update is detected */}
                {hasUpdate && (
                  <div className="mt-3.5 pt-3 border-t border-emerald-800/60 space-y-2.5">
                    <div className="text-xs text-emerald-100 space-y-1">
                      <p className="font-bold text-emerald-300">
                        Nouveautés & Changements détectés :
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-200">
                        {(updateInfo?.releaseNotes || []).slice(0, 4).map((note, idx) => (
                          <li key={idx}>{note}</li>
                        ))}
                      </ul>
                    </div>

                    <button
                      onClick={handleConfirmAndApplyUpdate}
                      disabled={isUpdatingNow}
                      className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg transition-all active:scale-95"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {isUpdatingNow
                          ? 'Sauvegarde & Mise à jour en cours...'
                          : 'Installer la mise à jour & Actualiser maintenant'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {/* GitHub Error Notice if any */}
              {updateInfo?.githubError && (
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Information Dépôt GitHub</p>
                    <p className="text-[11px] text-amber-800 mt-0.5">{updateInfo.githubError}</p>
                  </div>
                </div>
              )}

              {/* GitHub Repository Link Configuration */}
              <form
                onSubmit={handleSaveConfig}
                className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Settings2 className="w-4 h-4 text-emerald-600" />
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Liaison Dépôt GitHub (Suivi des commits)
                    </h4>
                  </div>
                  {configSavedToast && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                      <Check className="w-3 h-3" /> Enregistré
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Liez votre dépôt GitHub pour que votre téléphone vérifie directement si le code source ou les fonctionnalités ont changé sur GitHub :
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                      Dépôt GitHub (owner/repo ou URL)
                    </label>
                    <input
                      type="text"
                      value={repoInput}
                      onChange={(e) => setRepoInput(e.target.value)}
                      placeholder="ex: karim-dkhili/smartbudget-ai"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                      Branche
                    </label>
                    <input
                      type="text"
                      value={branchInput}
                      onChange={(e) => setBranchInput(e.target.value)}
                      placeholder="main"
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between pt-1 cursor-pointer">
                  <span className="text-xs font-medium text-slate-700">
                    Vérifier automatiquement les mises à jour à l'ouverture
                  </span>
                  <input
                    type="checkbox"
                    checked={autoCheck}
                    onChange={(e) => setAutoCheck(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={isCheckingUpdate}
                    className="flex-1 py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <GitBranch className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Enregistrer & Vérifier sur GitHub</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleConfirmAndApplyUpdate}
                    disabled={isUpdatingNow}
                    className="py-2.5 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                    title="Vide le cache PWA et recharge les derniers fichiers tout en conservant vos données"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Forcer l'actualisation</span>
                  </button>
                </div>
              </form>

              {/* Safety Guarantee Box */}
              <div className="p-3.5 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-[11px] text-emerald-950 space-y-0.5">
                  <p className="font-bold">Protection Intégrale de vos Projets & Données</p>
                  <p className="text-emerald-800/90 leading-relaxed">
                    Chaque mise à jour crée automatiquement une sauvegarde locale instantanée et synchronise Firebase avant de rafraîchir le code de l'application. Aucun projet ni transaction n'est jamais effacé.
                  </p>
                </div>
              </div>

              {/* Optional Developer Simulation Button */}
              {onTriggerTestUpdate && (
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={onTriggerTestUpdate}
                    className="text-[11px] text-slate-400 hover:text-emerald-700 underline font-medium transition-colors"
                  >
                    Simuler la publication d'une nouvelle version serveur
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Native PWA Prompt if browser supports it */}
              {deferredPrompt && (
                <div className="p-4 bg-emerald-950 text-white rounded-2xl space-y-2.5 border border-emerald-700 shadow-md">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                      Installation Directe Disponible
                    </h3>
                  </div>
                  <p className="text-xs text-emerald-100">
                    Installez l'application directement sur votre téléphone comme une application native :
                  </p>
                  <button
                    onClick={handleInstallPwaNative}
                    className="w-full py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-sm"
                  >
                    <Download className="w-4 h-4" />
                    <span>Installer l'Application Maintenant</span>
                  </button>
                </div>
              )}

              {/* Step 1: Open Standalone URL */}
              <div className="p-4 bg-slate-900 text-white rounded-2xl space-y-3 shadow-md border border-slate-800">
                <div className="flex items-center space-x-2">
                  <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h3 className="text-xs font-bold text-emerald-400 uppercase tracking-wide">
                    Étape 1 : Utilisation Locale & Raccourci Plein Écran
                  </h3>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Pour utiliser l'application sur votre téléphone en mode plein écran autonome avec synchronisation directe des mises à jour :
                </p>
                <a
                  href={directStandaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center justify-center space-x-2 shadow-sm transition-all active:scale-95"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Ouvrir l'App Web Directe (Plein Écran)</span>
                </a>
              </div>

              {/* Step 2: Platform Instructions */}
              <div className="space-y-2.5">
                <div className="flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Étape 2 : Ajouter à l'écran d'accueil
                  </h4>
                </div>

                <div className="flex bg-slate-100 p-1 rounded-2xl">
                  <button
                    onClick={() => setPlatform('android')}
                    className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
                      platform === 'android'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Android (Chrome)
                  </button>
                  <button
                    onClick={() => setPlatform('ios')}
                    className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
                      platform === 'ios'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    iPhone / iPad (Safari)
                  </button>
                </div>

                {platform === 'android' ? (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs text-slate-700">
                    <ol className="list-decimal pl-4 space-y-1.5 text-slate-600 text-[11px] leading-snug">
                      <li>Ouvrez le lien direct dans <strong>Google Chrome</strong> sur votre smartphone.</li>
                      <li>Appuyez sur le menu <strong>(⋮)</strong> en haut à droite puis sur <strong>"Installer l'application"</strong> ou <strong>"Ajouter à l'écran d'accueil"</strong>.</li>
                      <li>Utilisez le bouton <strong>Check Update</strong> dans l'en-tête pour récupérer à tout moment les dernières modifications de GitHub.</li>
                    </ol>
                  </div>
                ) : (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs text-slate-700">
                    <ol className="list-decimal pl-4 space-y-1.5 text-slate-600 text-[11px] leading-snug">
                      <li>Ouvrez la page web directe dans <strong>Safari</strong>.</li>
                      <li>Appuyez sur le bouton <strong>Partager (↑)</strong> en bas au centre.</li>
                      <li>Sélectionnez <strong>"Sur l'écran d'accueil"</strong> puis appuyez sur <strong>"Ajouter"</strong>.</li>
                    </ol>
                  </div>
                )}
              </div>

              {/* Copy Links Section */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  <span>Liens d'accès de l'application</span>
                </p>

                <div className="space-y-2">
                  <div className="flex items-center space-x-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <div className="flex-1 truncate">
                      <span className="block text-[9px] font-bold text-emerald-700 uppercase">
                        URL Actuelle / Locale
                      </span>
                      <span className="text-[10px] font-mono text-slate-600 truncate block">
                        {directStandaloneUrl}
                      </span>
                    </div>
                    <button
                      onClick={handleCopyDirect}
                      className="py-1.5 px-2.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-bold text-[11px] rounded-lg flex items-center space-x-1 shrink-0 transition-colors"
                    >
                      {copiedDirect ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedDirect ? 'Copié' : 'Copier'}</span>
                    </button>
                  </div>

                  <div className="flex items-center space-x-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <div className="flex-1 truncate">
                      <span className="block text-[9px] font-bold text-teal-700 uppercase">
                        Serveur Cloud Standalone
                      </span>
                      <span className="text-[10px] font-mono text-slate-600 truncate block">
                        {cloudRunUrl}
                      </span>
                    </div>
                    <button
                      onClick={handleCopyCloud}
                      className="py-1.5 px-2.5 bg-teal-100 hover:bg-teal-200 text-teal-800 font-bold text-[11px] rounded-lg flex items-center space-x-1 shrink-0 transition-colors"
                    >
                      {copiedOrigin ? (
                        <Check className="w-3.5 h-3.5 text-teal-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedOrigin ? 'Copié' : 'Copier'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Close Button */}
        <button
          onClick={onClose}
          className="w-full mt-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors shrink-0"
        >
          Fermer
        </button>
      </div>
    </div>
  );
};
