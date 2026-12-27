import { useEffect, useRef, useState } from 'react';
import { startGame, stopGame, getGame } from '@/game/boot';
import type { MaghrebGame } from '@/game/MaghrebGame';
import type { HudSnapshot } from '@/game/types';
import GameUi from '@/components/GameUi';

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [game, setGame] = useState<MaghrebGame | null>(null);
  const [snap, setSnap] = useState<HudSnapshot | null>(null);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    // Let the loading screen paint before procedural world construction runs.
    const timer = window.setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      startGame(canvas);
      const g = getGame();
      if (g) {
        setGame(g);
        unsub = g.subscribe((s) => setSnap({ ...s }));
      }
    }, 80);

    return () => {
      window.clearTimeout(timer);
      unsub?.();
      stopGame();
      setGame(null);
    };
  }, []);

  return (
    <div id="game-root">
      <canvas id="game-canvas" ref={canvasRef} />
      <div id="ui-overlay">
        {game && snap ? (
          <GameUi game={game} snap={snap} />
        ) : (
          <div className="loading-screen pattern-bg">
            <svg className="loading-star" viewBox="0 0 100 100" aria-hidden="true">
              <g fill="rgba(232,180,76,0.15)" stroke="#e8b44c" strokeWidth="4">
                <rect x="23" y="23" width="54" height="54" />
                <rect x="23" y="23" width="54" height="54" transform="rotate(45 50 50)" />
              </g>
              <circle cx="50" cy="50" r="12" fill="#e8b44c" />
            </svg>
            <div style={{ textAlign: 'center' }}>
              <h2 style={{ margin: 0, color: '#ffe5ad', fontFamily: 'Noto Kufi Arabic, sans-serif' }}>دروب المغرب</h2>
              <p style={{ margin: '8px 0 0', color: '#bfd6d2', fontSize: 14 }}>جارٍ بناء المدن والمعالم والطرق السريعة…</p>
            </div>
            <div className="loading-bar" />
          </div>
        )}
      </div>
    </div>
  );
}
