import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.homefitnesscoach.app',
  appName: 'APEX PULSE',
  webDir: 'dist',
  appendUserAgent: ' ApexPulse/com.homefitnesscoach.app',
  server: {
    androidScheme: 'https',
  },
};

export default config;
