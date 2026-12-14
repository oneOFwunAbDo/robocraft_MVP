import { definePort } from '../port.js';

export interface DesktopWindow {
  readonly id: string;
  readonly title: string;
  readonly app: string;
}

export interface DesktopControl {
  /** Index within the inspected window: pass it back to click or type. */
  readonly index: number;
  /** Button | Edit | MenuItem | ListItem | … */
  readonly type: string;
  readonly name: string;
}

/** Which control: its index from the last inspect, or its visible name. */
export interface ControlTarget {
  readonly index?: number;
  readonly name?: string;
}

/**
 * The owner's computer: open apps, files and links, read windows and their controls, click and
 * type. Controls are found by name through the OS accessibility tree, not by pixel position.
 */
export interface DesktopPort {
  open(target: string): Promise<void>;
  windows(): Promise<DesktopWindow[]>;
  inspect(window: string): Promise<{ window: DesktopWindow; controls: DesktopControl[] }>;
  click(window: string, control: ControlTarget): Promise<void>;
  type(window: string, control: ControlTarget | null, text: string): Promise<void>;
  /** Key presses to the window, e.g. "^s" (Ctrl+S) or "{ENTER}". */
  keys(window: string, keys: string): Promise<void>;
}
export const DesktopPort = definePort<DesktopPort>('desktop');
