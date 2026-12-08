import type { BoundingBox, PageDriver } from '../contracts/driver.js'
import type { ClickOptions } from '../contracts/options.js'
import { randomFloat, sleepAbortable } from '../utils/interval.js'
import { isXPathSelector } from '../utils/url.js'

/** Pure ES2022 browser evaluation script builders routed cleanly between CSS and XPath selectors. */

export function buildDomScript(
  xpath: boolean,
  params: string,
  body: string,
  errorFallback: 'false' | 'null' = 'false',
): string {
  const lookup = xpath
    ? "const xp = sel.startsWith('xpath=') ? sel.slice(6) : sel; const el = document.evaluate(xp, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;"
    : 'const el = document.querySelector(sel);'
  return `(${params}) => { try { ${lookup} ${body} } catch { return ${errorFallback}; } }`
}

export const DOM_IS_VISIBLE_BODY = `
  if (!el || typeof el.getBoundingClientRect !== 'function') return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0 || el.getClientRects().length > 0;
`

export const DOM_CLICK_BODY = `
  if (!el) return false;
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ block: 'center', inline: 'center' });
  }
  if (typeof el.click === 'function') {
    el.click();
  } else {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }
  return true;
`

export const DOM_GET_TEXT_BODY = `
  if (!el) return null;
  const text = el.textContent || el.innerText || '';
  return text.trim() || null;
`

export const DOM_SCROLL_INTO_VIEW_BODY = `
  if (!el || typeof el.scrollIntoView !== 'function') return false;
  el.scrollIntoView({ block: 'center', inline: 'center' });
  return true;
`

export const DOM_SET_VALUE_BODY = `
  if (!el) return false;
  if (typeof el.focus === 'function') el.focus();
  if ('value' in el) {
    el.value = shouldClear ? val : String(el.value || '') + val;
  } else if (el.isContentEditable) {
    el.textContent = shouldClear ? val : String(el.textContent || '') + val;
  } else {
    return false;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
`

export function buildBezierPath(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  steps: number,
  addNoise: boolean,
): Array<{ readonly x: number; readonly y: number }> {
  const offsetX = (endX - startX) * randomFloat(-0.3, 0.3)
  const offsetY = (endY - startY) * randomFloat(-0.3, 0.3)
  const cp1x = startX + (endX - startX) * 0.25 + offsetX
  const cp1y = startY + (endY - startY) * 0.1 + offsetY
  const cp2x = startX + (endX - startX) * 0.75 - offsetX
  const cp2y = startY + (endY - startY) * 0.9 - offsetY

  const points: Array<{ readonly x: number; readonly y: number }> = []
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const inv = 1 - t
    const x =
      inv ** 3 * startX + 3 * inv ** 2 * t * cp1x + 3 * inv * t ** 2 * cp2x + t ** 3 * endX
    const y =
      inv ** 3 * startY + 3 * inv ** 2 * t * cp1y + 3 * inv * t ** 2 * cp2y + t ** 3 * endY
    const isEndpoint = i === 0 || i === steps
    const noiseX = addNoise && !isEndpoint ? randomFloat(-2, 2) : 0
    const noiseY = addNoise && !isEndpoint ? randomFloat(-2, 2) : 0
    points.push({ x: Math.round(x + noiseX), y: Math.round(y + noiseY) })
  }
  return points
}

export async function checkSelectorVisible(
  driver: PageDriver,
  selector: string,
  timeoutMs?: number,
): Promise<boolean> {
  if (driver.isVisible !== undefined) {
    try {
      return await driver.isVisible(
        selector,
        timeoutMs !== undefined ? { timeoutMs } : undefined,
      )
    } catch {
      return false
    }
  }
  try {
    const result = await driver.evaluate<boolean, [string]>(
      buildDomScript(isXPathSelector(selector), 'sel', DOM_IS_VISIBLE_BODY),
      [selector],
    )
    return result === true
  } catch {
    return false
  }
}

export async function getDriverBoundingBox(
  driver: PageDriver,
  selector: string,
): Promise<BoundingBox | null> {
  if (driver.boundingBox === undefined) {
    return null
  }
  try {
    return await driver.boundingBox(selector)
  } catch {
    return null
  }
}

export async function scrollDriverElementIntoView(
  driver: PageDriver,
  selector: string,
): Promise<boolean> {
  if (driver.scrollIntoView !== undefined) {
    try {
      await driver.scrollIntoView(selector)
      return true
    } catch {
      return false
    }
  }
  try {
    const result = await driver.evaluate<boolean, [string]>(
      buildDomScript(isXPathSelector(selector), 'sel', DOM_SCROLL_INTO_VIEW_BODY),
      [selector],
    )
    return result === true
  } catch {
    return false
  }
}

export async function clickWithStrategies(
  driver: PageDriver,
  selector: string,
  options: ClickOptions,
): Promise<boolean> {
  if (driver.click !== undefined) {
    try {
      await driver.click(selector, {
        timeoutMs: options.timeoutMs ?? 3000,
        force: options.force,
        delayMs: options.delayMs,
      })
      return true
    } catch {
      // Fall through to forced click
    }

    if (options.force !== true) {
      try {
        await driver.click(selector, {
          timeoutMs: options.timeoutMs ?? 3000,
          force: true,
          delayMs: options.delayMs,
        })
        return true
      } catch {
        // Fall through to pointer click
      }
    }
  }

  if (driver.mouse !== undefined) {
    const box = await getDriverBoundingBox(driver, selector)
    if (box !== null) {
      try {
        await driver.mouse.click(box.x + box.width / 2, box.y + box.height / 2, {
          button: options.button ?? 'left',
          clickCount: options.doubleClick === true ? 2 : 1,
          delayMs: options.delayMs,
        })
        return true
      } catch {
        // Fall through to DOM click
      }
    }
  }

  try {
    const result = await driver.evaluate<boolean, [string]>(
      buildDomScript(isXPathSelector(selector), 'sel', DOM_CLICK_BODY),
      [selector],
    )
    return result === true
  } catch {
    return false
  }
}

export async function focusDriverElement(
  driver: PageDriver,
  selector: string,
  timeoutMs?: number,
): Promise<void> {
  if (driver.click !== undefined) {
    try {
      await driver.click(selector, { timeoutMs: timeoutMs ?? 3000 })
      return
    } catch {
      // Fall back to focus
    }
  }
  if (driver.focus !== undefined) {
    try {
      await driver.focus(selector, { timeoutMs: timeoutMs ?? 3000 })
    } catch {
      // Best-effort focus
    }
  }
}

export async function clearDriverElementBeforeType(
  driver: PageDriver,
  selector: string,
  signal?: AbortSignal,
): Promise<void> {
  if (driver.fill !== undefined) {
    try {
      await driver.fill(selector, '')
      return
    } catch {
      // Fall back to keyboard clear
    }
  }
  if (driver.keyboard !== undefined) {
    await driver.keyboard.press('Control+a')
    await sleepAbortable(20, signal)
    await driver.keyboard.press('Backspace')
  }
}
