import type { SearchProfile, SearchResult } from '../contracts/types.js'
import { matchesTargetUrl, normalizeResultUrl } from '../utils/url.js'

export interface RawExtractedResult {
  readonly title?: unknown
  readonly link?: unknown
  readonly snippet?: unknown
  readonly sponsored?: unknown
}

export const EXTRACT_RESULTS_SCRIPT = `(payload) => {
  try {
    const resultSets = Array.isArray(payload.resultSets) ? payload.resultSets : [];
    const altSnippets = Array.isArray(payload.altSnippets) ? payload.altSnippets : [];
    const sponsoredContainers = Array.isArray(payload.sponsoredContainers) ? payload.sponsoredContainers : [];
    const extracted = [];

    const isSponsoredContainer = (node) => {
      for (const adSel of sponsoredContainers) {
        try {
          if (typeof node.matches === 'function' && node.matches(adSel)) return true;
          if (typeof node.closest === 'function' && node.closest(adSel) !== null) return true;
        } catch {
          continue;
        }
      }
      return false;
    };

    const resolveLink = (container, titleEl) => {
      const inTitle = titleEl.querySelector('a');
      if (inTitle && inTitle.href) return inTitle.href;
      let cur = titleEl;
      while (cur && cur.tagName !== 'A') {
        cur = cur.parentElement;
      }
      if (cur && cur.href) return cur.href;
      const fallback = container.querySelector('a[href]');
      return fallback && fallback.href ? fallback.href : '';
    };

    const resolveSnippet = (container, primarySelector) => {
      const primary = primarySelector ? container.querySelector(primarySelector) : null;
      if (primary && (primary.textContent || '').trim()) {
        return (primary.textContent || '').trim();
      }
      for (const alt of altSnippets) {
        const el = container.querySelector(alt);
        if (el && (el.textContent || '').trim()) {
          return (el.textContent || '').trim();
        }
      }
      const divs = Array.from(container.querySelectorAll('div'));
      for (const div of divs) {
        if (!div.querySelector('h3')) {
          const text = (div.textContent || '').trim();
          if (text.length > 20) return text;
        }
      }
      return '';
    };

    for (const set of resultSets) {
      const containers = Array.from(document.querySelectorAll(set.container));
      for (const container of containers) {
        const titleEl = container.querySelector(set.title);
        if (!titleEl) continue;
        const title = (titleEl.textContent || '').trim();
        const link = resolveLink(container, titleEl);
        if (!link) continue;
        extracted.push({
          title,
          link,
          snippet: resolveSnippet(container, set.snippet),
          sponsored: isSponsoredContainer(container),
        });
      }
    }
    return extracted;
  } catch {
    return [];
  }
}`

export const EXTRACT_CANDIDATE_LINKS_SCRIPT = `(payload) => {
  try {
    const sponsoredContainers =
      payload && Array.isArray(payload.sponsoredContainers) ? payload.sponsoredContainers : [];
    const excludeSponsored = !payload || payload.excludeSponsored !== false;

    const isVisibleLink = (el) => {
      if (!el || typeof el.getBoundingClientRect !== 'function') return true;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0 || el.getClientRects().length > 0;
    };

    const isSponsoredLink = (el) => {
      if (!excludeSponsored) return false;
      for (const adSel of sponsoredContainers) {
        try {
          if (typeof el.matches === 'function' && el.matches(adSel)) return true;
          if (typeof el.closest === 'function' && el.closest(adSel) !== null) return true;
        } catch {
          continue;
        }
      }
      return false;
    };

    const candidateLinks = [];
    for (const anchor of Array.from(document.querySelectorAll('a[href]'))) {
      if (!isVisibleLink(anchor) || isSponsoredLink(anchor)) continue;
      const href = String(anchor.getAttribute('href') || anchor.href || '').trim();
      if (href.length > 0) candidateLinks.push(href);
    }
    return candidateLinks;
  } catch {
    return [];
  }
}`

export function normalizeExtractedResults(
  rawItems: readonly RawExtractedResult[],
  baseUrl: string,
  page: number,
  excludeSponsored: boolean,
  seenLinks: Set<string> = new Set<string>(),
): SearchResult[] {
  const results: SearchResult[] = []

  for (const item of rawItems) {
    if (excludeSponsored && item.sponsored === true) {
      continue
    }
    if (typeof item.link !== 'string') {
      continue
    }
    const normalized = normalizeResultUrl(item.link, baseUrl)
    if (normalized === null || seenLinks.has(normalized)) {
      continue
    }
    seenLinks.add(normalized)

    results.push({
      title: typeof item.title === 'string' ? item.title.trim() : '',
      link: normalized,
      snippet: typeof item.snippet === 'string' ? item.snippet.trim() : '',
      rankInPage: results.length + 1,
      page,
    })
  }

  return results
}

export function selectMatchingHref(
  links: readonly unknown[],
  targetPattern: string,
  baseUrl: SearchProfile['baseUrl'],
): { readonly rawHref: string; readonly normalizedUrl: string } | null {
  for (const rawHref of links) {
    if (typeof rawHref !== 'string') {
      continue
    }
    const normalized = normalizeResultUrl(rawHref, baseUrl)
    if (normalized !== null && matchesTargetUrl(normalized, targetPattern)) {
      return { rawHref, normalizedUrl: normalized }
    }
  }
  return null
}
