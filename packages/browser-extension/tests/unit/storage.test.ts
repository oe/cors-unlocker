import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock ext-config before importing storage
vi.mock('../../src/common/ext-config', () => ({
  extConfig: {
    init: vi.fn(),
    get: vi.fn(() => ({
      dftEnableCredentials: false,
      debugMode: false,
      maxRules: 100,
      autoCleanupDays: 30
    })),
    save: vi.fn(),
    reset: vi.fn(),
    validateConfig: vi.fn((cfg) => cfg),
    needsMigration: vi.fn(() => false)
  }
}))

// Mock logger
vi.mock('../../src/common/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}))

// Mock webextension-polyfill with proper hoisting
vi.mock('webextension-polyfill', () => ({
  default: {
    storage: {
      local: {
        get: vi.fn(() => Promise.resolve({})),
        set: vi.fn(() => Promise.resolve()),
        remove: vi.fn(() => Promise.resolve()),
        clear: vi.fn(() => Promise.resolve())
      },
      onChanged: {
        addListener: vi.fn(),
        removeListener: vi.fn()
      }
    },
    runtime: {
      sendMessage: vi.fn(() => Promise.resolve()),
      onMessage: {
        addListener: vi.fn(),
        removeListener: vi.fn()
      }
    }
  }
}))

describe('storage.ts', () => {
  // Import after mocking to ensure proper isolation
  let dataStorage: any
  
  beforeEach(async () => {
    vi.clearAllMocks()
    
    // Re-import the module to get fresh instance
    vi.resetModules()
    const storageModule = await import('../../src/common/storage')
    dataStorage = storageModule.dataStorage
    
    // Import browser mock after clearing
    const { default: browser } = await import('webextension-polyfill')
    
    // Reset mock behavior with proper return values
    ;(browser.storage.local.get as any).mockResolvedValue({})
    ;(browser.storage.local.set as any).mockResolvedValue(undefined)
  })

  it('reads legacy configuration on demand without messaging the worker during module import', async () => {
    const { default: browser } = await import('webextension-polyfill')
    const { migrateLegacyState } = await import('../../src/common/proxy-state')
    const state = migrateLegacyState([], { maxRules: 250 }, 1)
    vi.mocked(browser.storage.local.get).mockResolvedValue({ proxyAppState: state })
    const { extConfig } = await vi.importActual<typeof import('../../src/common/ext-config')>('../../src/common/ext-config')
    expect(browser.storage.local.get).not.toHaveBeenCalled()
    expect(browser.runtime.sendMessage).not.toHaveBeenCalled()
    expect(await extConfig.get()).toMatchObject({ maxRules: 250 })
  })

  describe('dataStorage.getRules', () => {
    it('should return cached rules if available', async () => {
      const mockRules = [
        {
          id: 1,
          origin: 'https://example.com',
          domain: 'example.com',
          disabled: false,
          credentials: false,
          extraHeaders: '',
          createdAt: 100,
          updatedAt: 100,
        }
      ]
      
      // Set cached rules
      dataStorage.updateCachedRules(mockRules)
      const result = await dataStorage.getRules()
      
      expect(result).toEqual(mockRules)
      
      // Import browser to check calls
      const { default: browser } = await import('webextension-polyfill')
      // Should not call storage when using cache
      expect(browser.storage.local.get).not.toHaveBeenCalled()
    })

    it('should load rules from storage when cache is empty', async () => {
      const mockRules = [
        {
          id: 1,
          origin: 'https://example.com',
          domain: 'example.com',
          disabled: false,
          credentials: false,
          extraHeaders: '',
          createdAt: 100,
          updatedAt: 100,
        }
      ]
      
      // Import browser mock
      const { default: browser } = await import('webextension-polyfill')
      
      // Setup mock to return rules from storage
      let savedState: any
      ;(browser.storage.local.set as any).mockImplementation(async (value: any) => {
        savedState = value.proxyAppState
      })
      ;(browser.storage.local.get as any).mockImplementation(async (key: any) => {
        if (Array.isArray(key)) return { allowedOrigins: mockRules }
        if (key === 'proxyAppState') return { proxyAppState: savedState }
        return {}
      })

      // getRules should load from storage when no cache
      const result = await dataStorage.getRules()
      
      expect(browser.storage.local.get).toHaveBeenCalledWith([
        'proxyAppState',
        'legacyBackupV1',
        'allowedOrigins',
        'extConfig',
        'invalidProxyStateBackup',
      ])
      expect(result).toEqual(mockRules)
    })

    it('should handle storage errors gracefully', async () => {
      // Import browser mock
      const { default: browser } = await import('webextension-polyfill')
      
      // Setup mock to reject
      ;(browser.storage.local.get as any).mockRejectedValue(new Error('Storage error'))

      // getRules should return empty array on error
      const result = await dataStorage.getRules()
      
      expect(result).toEqual([])
    })
  })
})
