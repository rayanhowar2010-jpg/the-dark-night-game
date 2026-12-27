import { MaghrebGame } from './MaghrebGame';

let active: MaghrebGame | null = null;

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();
  active = new MaghrebGame(canvas);
}

export function stopGame(): void {
  active?.dispose();
  active = null;
}

export function getGame(): MaghrebGame | null {
  return active;
}
