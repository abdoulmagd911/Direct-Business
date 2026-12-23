'use client';
import { createContext, useContext, type ReactNode } from 'react';

export type Direction = 'ltr' | 'rtl';
const PageDirection = createContext<Direction>('ltr');

/** The way the page reads, handed down once by the root layout from the same preference that turns <html> (V728). */
export function DirectionProvider({ dir, children }: { dir: Direction; children: ReactNode }) {
  return <PageDirection value={dir}>{children}</PageDirection>;
}

/** Radix lays a choice box or a menu out left to right unless told: they ask here. */
export const useDirection = () => useContext(PageDirection);
