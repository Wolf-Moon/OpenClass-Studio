/** Official embeddable URL; does not fetch, proxy or extract video streams. */
export function bilibiliPlayerURL(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      !['www.bilibili.com', 'bilibili.com', 'm.bilibili.com', 'player.bilibili.com'].includes(
        url.hostname,
      )
    )
      return;
    const bvid =
      /\/video\/(BV[0-9A-Za-z]+)(?:\/|$)/.exec(url.pathname)?.[1] ?? url.searchParams.get('bvid');
    if (!bvid || !/^BV[0-9A-Za-z]{10}$/.test(bvid)) return;
    const result = new URL('https://player.bilibili.com/player.html');
    result.searchParams.set('bvid', bvid);
    result.searchParams.set('autoplay', '0');
    const p = url.searchParams.get('p');
    if (p && /^[1-9][0-9]{0,3}$/.test(p)) result.searchParams.set('p', p);
    return result.href;
  } catch {
    return;
  }
}
