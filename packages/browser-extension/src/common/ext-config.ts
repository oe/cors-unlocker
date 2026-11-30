import { logger } from './logger';
import { ensureProxyAppState } from './proxy-state';

export interface IExtConfig {
  /**
   * whether enable credentials by default
   */
  dftEnableCredentials: boolean;
  /**
   * Enable debug logging
   */
  debugMode: boolean;
  /**
   * Maximum number of rules allowed
   */
  maxRules: number;
  /**
   * Auto-cleanup disabled rules older than X days
   */
  autoCleanupDays: number;
}

const defaultConfig: IExtConfig = {
  dftEnableCredentials: false,
  debugMode: false,
  maxRules: 100,
  autoCleanupDays: 30,
};

/** The legacy API reads configuration only when a caller asks for it. */
export const extConfig = {
  async get(): Promise<IExtConfig> {
    try {
      const state = await ensureProxyAppState();
      return this.validateConfig(state.settings);
    } catch (error) {
      logger.error('Failed to load config, using defaults:', error);
      return { ...defaultConfig };
    }
  },

  validateConfig(cfg: Partial<IExtConfig>): IExtConfig {
    const validated: IExtConfig = { ...defaultConfig };
    
    // Validate each property
    if (typeof cfg.dftEnableCredentials === 'boolean') {
      validated.dftEnableCredentials = cfg.dftEnableCredentials;
    }
    
    if (typeof cfg.debugMode === 'boolean') {
      validated.debugMode = cfg.debugMode;
    }
    
    if (typeof cfg.maxRules === 'number' && cfg.maxRules > 0 && cfg.maxRules <= 1000) {
      validated.maxRules = cfg.maxRules;
    }
    
    if (typeof cfg.autoCleanupDays === 'number' && cfg.autoCleanupDays >= 0 && cfg.autoCleanupDays <= 365) {
      validated.autoCleanupDays = cfg.autoCleanupDays;
    }
    
    return validated;
  },
};
