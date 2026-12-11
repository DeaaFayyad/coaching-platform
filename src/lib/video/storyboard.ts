/** The provider's timeline pictures: a VTT file whose lines point at tiles of one sheet ("sheet.jpg#xywh=0,0,256,160"). */
import { parseTime } from "./vtt";

export interface Tile {
  start: number;
  end: number;
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function parseStoryboard(vtt: string): Tile[] {
  const tiles: Tile[] = [];
  const lines = vtt.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const times = /^(\S+)\s+-->\s+(\S+)/.exec(lines[i]);
    if (!times) continue;
    const target = /^(https:\/\/\S+)#xywh=(\d+),(\d+),(\d+),(\d+)$/.exec(lines[i + 1]?.trim() ?? "");
    const start = parseTime(times[1]);
    const end = parseTime(times[2]);
    if (target && start !== null && end !== null) tiles.push({ start, end, url: target[1], x: Number(target[2]), y: Number(target[3]), width: Number(target[4]), height: Number(target[5]) });
  }
  return tiles;
}

export const tileAt = (tiles: Tile[], seconds: number): Tile | null => tiles.find((t) => seconds >= t.start && seconds < t.end) ?? tiles.at(-1) ?? null;
