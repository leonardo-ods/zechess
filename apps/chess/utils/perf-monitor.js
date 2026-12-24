/**
 * Safe runtime memory & disk profiler using @zos/app (API 4.0+) and @zos/device.
 */

import { getPerformance } from '@zos/app'
import { getDataDiskInfo } from '@zos/device'
import { DEFAULT_LANG, t } from '../lib/i18n.js'

export function sampleMemoryStats() {
  const out = {
    available: false,
    appUsedKB: -1,
    appPeakKB: -1,
    sysUsedKB: -1,
    sysTotalKB: -1,
    diskFreeKB: -1,
  }

  try {
    const perf = typeof getPerformance === 'function' ? getPerformance('memory') : null
    if (perf) {
      out.available = true
      if (perf.system) {
        out.sysUsedKB = Math.round((perf.system.used || 0) / 1024)
        out.sysTotalKB = Math.round((perf.system.total || 0) / 1024)
      }
      if (Array.isArray(perf.app) && perf.app.length > 0) {
        const entry = perf.app[0]
        out.appUsedKB = Math.round((entry.used || 0) / 1024)
        out.appPeakKB = Math.round((entry.peak || 0) / 1024)
      }
    }
  } catch (e) {
    console.log('[perf] getPerformance(memory) unavailable:', e)
  }

  try {
    const disk = typeof getDataDiskInfo === 'function' ? getDataDiskInfo() : null
    if (disk && typeof disk.free === 'number') {
      out.diskFreeKB = Math.round(disk.free / 1024)
    }
  } catch (e) {
    // Optional diagnostic
  }

  return out
}

export function formatMemorySummary(stats, lang = DEFAULT_LANG) {
  if (!stats || !stats.available) {
    return t(lang, 'perf.unavailable')
  }
  const appStr =
    stats.appUsedKB >= 0
      ? t(lang, 'perf.appLabel', {
          used: stats.appUsedKB,
          peak: stats.appPeakKB,
        })
      : t(lang, 'perf.appNA')
  const sysStr =
    stats.sysTotalKB > 0
      ? t(lang, 'perf.sysLabel', {
          used: stats.sysUsedKB,
          total: stats.sysTotalKB,
        })
      : ''
  return appStr + sysStr
}
