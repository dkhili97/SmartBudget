import React from 'react';
import { Smartphone, RefreshCw, Sparkles, X } from 'lucide-react';

interface UpdateNotificationBannerProps {
  version: string;
  onRefresh: () => void;
  onDismiss: () => void;
  onOpenMobileModal: () => void;
}

export const UpdateNotificationBanner: React.FC<UpdateNotificationBannerProps> = ({
  version,
  onRefresh,
  onDismiss,
  onOpenMobileModal,
}) => {
  return (
    <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-slate-900 text-white p-3 px-4 shadow-lg border-b border-indigo-700/50 animate-fadeIn flex flex-col sm:flex-row items-center justify-between gap-2.5 z-40 relative">
      <div className="flex items-center space-x-2.5 text-xs">
        <div className="p-1.5 bg-indigo-500/20 text-indigo-300 rounded-xl border border-indigo-400/30 shrink-0">
          <Sparkles className="w-4 h-4 text-amber-300 animate-spin" />
        </div>
        <div>
          <p className="font-bold text-white flex items-center gap-1.5">
            Mise à jour disponible <span className="text-[10px] bg-indigo-500 text-white px-2 py-0.5 rounded-full font-mono">v{version}</span>
          </p>
          <p className="text-[11px] text-indigo-200">
            Une nouvelle version de l'application mobile est disponible.
          </p>
        </div>
      </div>

      <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
        <button
          onClick={onOpenMobileModal}
          className="px-2.5 py-1.5 rounded-xl bg-indigo-700/80 hover:bg-indigo-700 text-indigo-100 text-[11px] font-semibold flex items-center space-x-1 border border-indigo-500/40"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Détails App</span>
        </button>

        <button
          onClick={onRefresh}
          className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center space-x-1.5 shadow-md transition-all active:scale-95"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Synchroniser</span>
        </button>

        <button
          onClick={onDismiss}
          className="p-1 text-indigo-300 hover:text-white rounded-lg transition-colors"
          title="Fermer la notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
