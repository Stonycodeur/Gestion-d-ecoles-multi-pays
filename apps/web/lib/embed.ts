/** Turns a link pasted by the school into something the public site may show: an embedded player, a video file, or a plain link. Only https links are accepted; any page may be embedded (sandboxed), and direct picture/video files are recognised. */
export type Embed = { kind: 'iframe'; src: string } | { kind: 'image'; src: string } | { kind: 'video'; src: string } | { kind: 'link'; src: string } | { kind: 'none' };
export function toEmbed(raw: string | undefined | null): Embed {
  let u: URL; try { u = new URL(String(raw ?? '')); } catch { return { kind: 'none' }; }
  if (u.protocol !== 'https:') return { kind: 'none' };
  const h = u.hostname.replace(/^www\./, '');
  if (h === 'youtu.be') { const id = u.pathname.slice(1); return /^[\w-]{6,20}$/.test(id) ? { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}` } : { kind: 'link', src: u.href }; }
  if (h === 'youtube.com' || h === 'm.youtube.com') {
    const id = u.searchParams.get('v') ?? (u.pathname.startsWith('/embed/') ? u.pathname.split('/')[2] : '');
    return id && /^[\w-]{6,20}$/.test(id) ? { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}` } : { kind: 'link', src: u.href };
  }
  if (h === 'vimeo.com' || h === 'player.vimeo.com') { const id = u.pathname.split('/').filter(Boolean).pop() ?? ''; return /^\d+$/.test(id) ? { kind: 'iframe', src: `https://player.vimeo.com/video/${id}` } : { kind: 'link', src: u.href }; }
  if (/\.(mp4|webm|ogv|mov|m4v)$/i.test(u.pathname)) return { kind: 'video', src: u.href };
  if (/\.(jpe?g|png|webp|avif|gif)$/i.test(u.pathname)) return { kind: 'image', src: u.href };
  return { kind: 'iframe', src: u.href };   // any other https page is shown inside the page; the visitor can always open it in a new tab too
}
