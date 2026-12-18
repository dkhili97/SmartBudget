import type { CapacitorConfig } from '@capacitor/cli';

// appId must stay "com.smartbudget.app" so new versions install over the existing app
// (same package + same signing key = data kept).
const config: CapacitorConfig = {
  appId: 'com.smartbudget.app',
  appName: 'SmartBudget',
  webDir: 'dist',
  server: {
    // Keep the https scheme: the WebView origin (https://localhost) owns the saved data.
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_smartbudget',
      iconColor: '#1F7A52',
    },
  },
};

export default config;
