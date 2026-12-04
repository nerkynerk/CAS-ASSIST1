import { existsSync } from 'node:fs';
import path from 'node:path';

import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json. Android push needs Firebase's google-services.json for the
 * package com.daviddino.casassist (Firebase project cas-assist, messaging only).
 * The file stays out of Git: EAS builds receive it through the GOOGLE_SERVICES_JSON
 * file environment variable, local builds read Frontend/google-services.json.
 * Without it the app still builds; Android push is simply unavailable.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const local = path.join(__dirname, 'google-services.json');
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON ?? (existsSync(local) ? './google-services.json' : undefined);
  return {
    ...config,
    name: config.name ?? 'CAS-Assist',
    slug: config.slug ?? 'CAS-Assist',
    android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) },
  };
};
