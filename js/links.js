'use strict';
/* Links: squishies and squishy requests travel as links. Everything is packed into the
   part of the address after the "#", so there is no server, account or database —
   whoever has the link has the squishy (or the request).
     …/#gift=…     a finished squishy, made for someone
     …/#request=…  someone asking for a squishy
   What comes out of a link is untrusted: main.js checks every field before using it. */
const Links = (() => {
  const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

  function pack(arr) {
    const bytes = new TextEncoder().encode(JSON.stringify(arr));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unpack(str) {
    const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    const arr = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    if (!Array.isArray(arr) || arr[0] !== 1) throw new Error('unknown link version');
    return arr;
  }
  const base = () => location.href.split('#')[0];

  function giftUrl(d, to, by) {
    return base() + '#gift=' + pack([1, d.shape, d.color.slice(1), d.pattern, d.topping, d.eyes, d.mouth,
      d.blush, d.fill, d.magic, d.seed, d.name, clip(to, 20), clip(by, 20)]);
  }
  function requestUrl(r) {
    return base() + '#request=' + pack([1, r.id, clip(r.from, 20), clip(r.text, 200), r.color ? r.color.slice(1) : '', r.fill || '']);
  }

  // what does this address ask for? null = nothing, {kind:'bad'} = a damaged link
  function read(hash) {
    if (!/^#(gift|request)=/.test(hash || '')) return null;
    const m = /^#(gift|request)=([\w-]+)$/.exec(hash);
    if (!m) return { kind: 'bad' };
    try {
      const a = unpack(m[2]);
      if (m[1] === 'gift') {
        return {
          kind: 'gift', to: clip(a[12], 20), by: clip(a[13], 20),
          design: { shape: a[1], color: '#' + a[2], pattern: a[3], topping: a[4], eyes: a[5], mouth: a[6],
            blush: a[7], fill: a[8], magic: a[9], seed: a[10], name: clip(a[11], 24) || 'Squishy' },
        };
      }
      return {
        kind: 'request',
        request: { id: clip(a[1], 16), from: clip(a[2], 20) || 'A friend', text: clip(a[3], 200), color: clip(a[4], 6), fill: clip(a[5], 12) },
      };
    } catch (e) {
      return { kind: 'bad' };
    }
  }

  // links made on your own computer only open on your own computer
  const isLocal = () => location.protocol === 'file:' || /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(location.hostname);

  return { giftUrl, requestUrl, read, isLocal };
})();
