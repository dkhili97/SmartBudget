import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  ExternalLink,
  X,
  Share2,
  Copy,
  Check,
  Sparkles,
  Link2,
  CheckCircle2,
  Globe
} from 'lucide-react';

interface ApkUpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentVersion: string;
  onTriggerTestUpdate?: () => void;
}

export const ApkUpdateModal: React.FC<ApkUpdateModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [platform, setPlatform] = useState<'android' | 'ios'>('android');
  const [copiedDirect, setCopiedDirect] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  // The direct standalone Cloud Run URL for this app
  const directStandaloneUrl = "https://ais-pre-a6qgiudfqqbzdg5nrz5sfr-162483565558.europe-west2.run.app";
  const shareStudioUrl = "https://ai.studio/apps/0ed05669-6d11-4414-b46a-990db2974a57";

  useEffect(() => {
    // Auto-detect iOS vs Android
    const userAgent = navigator.userAgent || navigator.vendor || (window as any).opera;
    if (/iPad|iPhone|iPod/.test(userAgent) && !(window as any).MSStream) {
      setPlatform('ios');
    } else {
      setPlatform('android');
    }
  }, []);

  if (!isOpen) return null;

  const handleOpenDirectTab = () => {
    window.open(directStandaloneUrl, '_blank');
  };

  const handleCopyDirect = () => {
    navigator.clipboard.writeText(directStandaloneUrl);
    setCopiedDirect(true);
    setTimeout(() => setCopiedDirect(false), 2500);
  };

  const handleCopyShare = () => {
    navigator.clipboard.writeText(shareStudioUrl);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fadeIn">
      <div className="bg-white border border-slate-200 text-slate-800 w-full max-w-md rounded-3xl shadow-2xl p-6 overflow-hidden max-h-[90vh] overflow-y-auto">
        
        {/* Header */}
        <div className="flex justify-between items-start pb-3 border-b border-slate-100">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Lien Direct & Raccourci
              </h2>
              <p className="text-xs text-slate-500">
                Ouvrez l'application directement sur votre smartphone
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

        {/* Step 1: Open Direct Link */}
        <div className="mt-4 p-4 bg-emerald-950 text-white rounded-2xl space-y-3 shadow-md border border-emerald-800">
          <div className="flex items-center space-x-2">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            <h3 className="text-xs font-bold text-emerald-400 uppercase tracking-wide">
              Étape 1 : Ouvrir le Lien Web Direct
            </h3>
          </div>
          <p className="text-xs text-emerald-100/90 leading-relaxed">
            Pour que le raccourci sur votre téléphone ouvre <strong>uniquement l'application</strong> sans l'interface AI Studio et sans erreur :
          </p>
          <button
            onClick={handleOpenDirectTab}
            className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center justify-center space-x-2 shadow-sm transition-all active:scale-95"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Ouvrir l'App Web Directe (Plein Écran)</span>
          </button>
        </div>

        {/* Step 2: Platform Instructions */}
        <div className="mt-5 space-y-3">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Étape 2 : Enregistrer le raccourci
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
              🤖 Android (Chrome)
            </button>
            <button
              onClick={() => setPlatform('ios')}
              className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all ${
                platform === 'ios'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              🍎 iPhone / iPad (Safari)
            </button>
          </div>

          {platform === 'android' ? (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs text-slate-700">
              <ol className="list-decimal pl-4 space-y-1.5 text-slate-600 text-[11px] leading-snug">
                <li>Une fois sur la page web directe, appuyez sur le menu <strong>(⋮)</strong> en haut à droite.</li>
                <li>Appuyez sur <strong>"Ajouter à l'écran d'accueil"</strong>.</li>
                <li>Une icône <strong>Budget.AI</strong> sera ajoutée à votre téléphone. Elle ouvrira directement l'application !</li>
              </ol>
            </div>
          ) : (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs text-slate-700">
              <ol className="list-decimal pl-4 space-y-1.5 text-slate-600 text-[11px] leading-snug">
                <li>Ouvrez la page web directe dans le navigateur <strong>Safari</strong>.</li>
                <li>Appuyez sur le bouton <strong>Partager (↑)</strong> en bas au centre.</li>
                <li>Sélectionnez <strong>"Sur l'écran d'accueil"</strong> puis appuyez sur <strong>"Ajouter"</strong>.</li>
              </ol>
            </div>
          )}
        </div>

        {/* Copy Links Section */}
        <div className="mt-5 space-y-2.5 pt-4 border-t border-slate-100">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Globe className="w-3.5 h-3.5 text-slate-400" />
            <span>Liens de l'application</span>
          </p>

          <div className="space-y-2">
            {/* Direct App URL */}
            <div className="flex items-center space-x-2 bg-slate-50 p-2 rounded-xl border border-slate-200">
              <div className="flex-1 truncate">
                <span className="block text-[9px] font-bold text-emerald-700 uppercase">Lien Direct Standalone</span>
                <span className="text-[10px] font-mono text-slate-600 truncate block">{directStandaloneUrl}</span>
              </div>
              <button
                onClick={handleCopyDirect}
                className="py-1.5 px-2.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-bold text-[11px] rounded-lg flex items-center space-x-1 shrink-0 transition-colors"
              >
                {copiedDirect ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedDirect ? 'Copié' : 'Copier'}</span>
              </button>
            </div>

            {/* AI Studio Share URL */}
            <div className="flex items-center space-x-2 bg-slate-50 p-2 rounded-xl border border-slate-200">
              <div className="flex-1 truncate">
                <span className="block text-[9px] font-bold text-indigo-700 uppercase">Lien Partagé AI Studio</span>
                <span className="text-[10px] font-mono text-slate-600 truncate block">{shareStudioUrl}</span>
              </div>
              <button
                onClick={handleCopyShare}
                className="py-1.5 px-2.5 bg-indigo-100 hover:bg-indigo-200 text-indigo-800 font-bold text-[11px] rounded-lg flex items-center space-x-1 shrink-0 transition-colors"
              >
                {copiedShare ? <Check className="w-3.5 h-3.5 text-indigo-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedShare ? 'Copié' : 'Copier'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Close Button */}
        <button
          onClick={onClose}
          className="w-full mt-5 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors"
        >
          Fermer
        </button>

      </div>
    </div>
  );
};
