import type Direction from '@domain/direction';

export interface ScanCommands {
  zoomBy(factor: number): void;
  fitShown(): void;
  step(direction: Direction): void;
  has(index: number): boolean;
  show(index: number): void;
}
