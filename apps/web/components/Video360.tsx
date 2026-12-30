'use client';
import { useEffect, useRef, useState } from 'react';

/** Plays a video on the inside of a sphere (360° video): drag or use the arrow keys to look around. */
export default function Video360({ src, title, height = 420 }: { src: string; title: string; height?: number }) {
  const host = useRef<HTMLDivElement>(null); const vid = useRef<HTMLVideoElement | null>(null); const [playing, setPlaying] = useState(false); const [err, setErr] = useState('');
  useEffect(() => {
    let stop = () => {}; let gone = false;
    (async () => {
      const el = host.current; if (!el) return;
      try {
        const THREE: any = await import('three');
        // @ts-ignore three examples ship without bundled types for these deep imports
        const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
        const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.src = src; v.loop = true; v.muted = true; v.playsInline = true; v.preload = 'auto'; vid.current = v;
        const w = el.clientWidth || 640; const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(w, height);
        const canvas: HTMLCanvasElement = renderer.domElement; canvas.tabIndex = 0; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', title); el.appendChild(canvas);
        const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(75, w / height, 0.01, 2000); camera.position.set(0, 0, 0.1);
        const tex = new THREE.VideoTexture(v); tex.colorSpace = THREE.SRGBColorSpace; const geo = new THREE.SphereGeometry(500, 60, 40); geo.scale(-1, 1, 1);
        scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex })));
        const controls = new OrbitControls(camera, canvas); controls.listenToKeyEvents(canvas as any); controls.enableZoom = false; controls.enablePan = false; controls.rotateSpeed = -0.4;
        v.addEventListener('play', () => setPlaying(true)); v.addEventListener('pause', () => setPlaying(false));
        void v.play().catch(() => undefined);
        if (gone) { renderer.dispose(); return; }
        renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
        stop = () => { renderer.setAnimationLoop(null); v.pause(); v.removeAttribute('src'); v.load(); tex.dispose(); controls.dispose(); renderer.dispose(); el.replaceChildren(); };
      } catch { setErr('Impossible de lire cette vidéo en 360°. / Unable to play this video in 360°.'); }
    })();
    return () => { gone = true; stop(); };
  }, [src, title, height]);
  return (
    <figure className="tour-360v">
      <div ref={host} style={{ maxWidth: '100%', borderRadius: 18, overflow: 'hidden' }} />
      <figcaption><button type="button" className="btn-sec" onClick={() => { const v = vid.current; if (v) { if (v.paused) { v.muted = false; void v.play(); } else v.pause(); } }}>{playing ? '⏸' : '▶'}</button> <span role="status">{err || '360°'}</span></figcaption>
    </figure>
  );
}
