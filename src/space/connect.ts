import type { Room } from '../Scene';

export type DeskState = {
  room: Room;
  near: boolean;
  overhead: boolean;
  light: number;
  lit: boolean;
  active: boolean;
  motion: boolean;
};
export type Desk = {
  update: (state: DeskState) => void;
  beforeTurn: () => void;
  turn: (direction: number) => { cancel: () => void } | null;
  dispose: () => void;
};
const instances = new WeakMap<Element, Desk>();
export function register(plane: Element, desk: Desk) {
  instances.set(plane, desk);
  return () => instances.delete(plane);
}
export function deskOf(viewport: HTMLElement) {
  return instances.get(viewport.parentElement!);
}
