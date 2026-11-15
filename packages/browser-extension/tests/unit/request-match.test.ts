import { describe, expect, it } from 'vitest';
import { globMatches, normalizeResourceType, toDnrResourceTypes } from '../../src/common/request-match';

describe('request match normalization', () => {
  it('matches exact scenario path and query case while preserving the legacy default', () => {
    const url = 'http://127.0.0.1:3000/API/data?key=AbC';
    expect(globMatches(url, url, true)).toBe(true);
    for (const other of [url.replace('/API/', '/api/'), url.replace('AbC', 'abc')]) {
      expect(globMatches(url, other, true)).toBe(false);
      expect(globMatches(url, other)).toBe(true);
      expect(globMatches(url, other, false)).toBe(true);
    }
    expect(globMatches(url, `${url}1`, true)).toBe(false);
  });

  it('normalizes Chrome and Firefox resource names into portable values', () => {
    expect(normalizeResourceType('main_frame')).toBe('Document');
    expect(normalizeResourceType('xmlhttprequest')).toBe('XHR');
    expect(normalizeResourceType('web_manifest')).toBe('Manifest');
    expect(normalizeResourceType('CSPViolationReport')).toBe('CSPReport');
  });

  it('maps portable values to supported DNR resource types without broadening to all traffic', () => {
    expect(toDnrResourceTypes(['Document'])).toEqual(['main_frame', 'sub_frame']);
    expect(toDnrResourceTypes(['XHR', 'Fetch'])).toEqual(['xmlhttprequest']);
    expect(toDnrResourceTypes(['CSPReport'])).toEqual(['csp_report']);
    expect(toDnrResourceTypes(['Preflight'])).toEqual([]);
  });
});
