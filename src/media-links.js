/** Turn supported public post URLs into canonical links and provider-owned players. */
export function mediaLink(input) {
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '');
  const item = (provider, link, player, format) => ({provider, link, player, format});
  if (['youtube.com', 'm.youtube.com', 'youtu.be'].includes(host)) {
    const short = /^\/shorts\/([\w-]{11})$/.exec(path);
    const id = short?.[1] || (host === 'youtu.be' ? path.slice(1) : path === '/watch' && url.searchParams.get('v'));
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    return item('YouTube', 'https://www.youtube.com/' + (short ? 'shorts/' : 'watch?v=') + id,
      'https://www.youtube-nocookie.com/embed/' + id, short ? 'vertical' : 'wide');
  }
  if (host === 'tiktok.com') {
    const match = /^\/@[\w.]+\/video\/(\d{15,22})$/.exec(path);
    if (match) return item('TikTok', 'https://www.tiktok.com' + path,
      'https://www.tiktok.com/player/v1/' + match[1] + '?autoplay=0', 'vertical');
  }
  if (host === 'instagram.com' && /^\/(?:reel|p)\/[\w-]+$/.test(path))
    return item('Instagram', 'https://www.instagram.com' + path + '/',
      'https://www.instagram.com' + path + '/embed/', 'vertical');
  if (host === 'open.spotify.com') {
    const match = /^(?:\/intl-[a-z]{2})?(\/(?:track|album|playlist|episode)\/[a-zA-Z0-9]{22})$/.exec(path);
    if (match) return item('Spotify', 'https://open.spotify.com' + match[1],
      'https://open.spotify.com/embed' + match[1], 'audio');
  }
  if (host === 'soundcloud.com' && /^\/[\w-]+\/(?:sets\/)?[\w-]+$/.test(path)) {
    const link = 'https://soundcloud.com' + path;
    return item('SoundCloud', link, 'https://w.soundcloud.com/player/?auto_play=false&url=' + encodeURIComponent(link), 'audio');
  }
  return null;
}

export function activeMedia(rows) {
  const seen = new Set(), items = [];
  for (const row of rows) {
    if (row?.Active?.toUpperCase() !== 'Y' || !['walk-in','pre-set'].includes(row.Type)) continue;
    const media = mediaLink(row.URL);
    if (!media || seen.has(row.Type + media.link)) continue;
    seen.add(row.Type + media.link);
    items.push({...media, type:row.Type, title:row.Title?.trim() || media.provider});
  }
  return items;
}
