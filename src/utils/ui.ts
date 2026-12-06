import type {
  GameUiElement,
  GameUiElementType,
  GameUiLayout,
  MobileControlsConfig,
  PcKeyBindings,
  UiMoveDirection,
} from '../types/project';
import { normalizeObjectScripts } from './scripts';

export const DEFAULT_PC_CONTROLS: PcKeyBindings = {
  left: 'KeyA',
  right: 'KeyD',
  up: 'KeyW',
  down: 'KeyS',
  jump: 'Space',
  alsoUseArrowKeys: true,
};

export const DEFAULT_MOBILE_CONTROLS: MobileControlsConfig = {
  uiVisibility: 'always',
};

export function createDefaultUiLayouts(): {
  uiLayouts: GameUiLayout[];
  activeUiLayoutId: string;
} {
  const defaultId = 'ui-default-hud';
  return {
    uiLayouts: [
      {
        id: defaultId,
        name: 'Default HUD',
        elements: [],
      },
    ],
    activeUiLayoutId: defaultId,
  };
}

export function normalizePcControls(raw?: Partial<PcKeyBindings>): PcKeyBindings {
  return {
    left: typeof raw?.left === 'string' && raw.left ? raw.left : DEFAULT_PC_CONTROLS.left,
    right: typeof raw?.right === 'string' && raw.right ? raw.right : DEFAULT_PC_CONTROLS.right,
    up: typeof raw?.up === 'string' && raw.up ? raw.up : DEFAULT_PC_CONTROLS.up,
    down: typeof raw?.down === 'string' && raw.down ? raw.down : DEFAULT_PC_CONTROLS.down,
    jump: typeof raw?.jump === 'string' && raw.jump ? raw.jump : DEFAULT_PC_CONTROLS.jump,
    alsoUseArrowKeys: raw?.alsoUseArrowKeys !== false,
  };
}

export function normalizeMobileControls(
  raw?: Partial<MobileControlsConfig>
): MobileControlsConfig {
  const v = raw?.uiVisibility;
  return {
    uiVisibility: v === 'touch-only' || v === 'hidden' ? v : 'always',
  };
}

export function normalizeUiElement(raw: Partial<GameUiElement>, index = 0): GameUiElement {
  const type: GameUiElementType =
    raw.type === 'joystick' ||
    raw.type === 'move-button' ||
    raw.type === 'jump-button' ||
    raw.type === 'button' ||
    raw.type === 'decoration'
      ? raw.type
      : 'decoration';

  const defaultSizes: Record<GameUiElementType, { w: number; h: number }> = {
    joystick: { w: 112, h: 112 },
    'move-button': { w: 58, h: 58 },
    'jump-button': { w: 72, h: 72 },
    button: { w: 120, h: 48 },
    decoration: { w: 96, h: 64 },
  };
  const def = defaultSizes[type];

  const width =
    typeof raw.width === 'number' && Number.isFinite(raw.width)
      ? Math.max(28, Math.min(320, Math.round(raw.width)))
      : def.w;
  const height =
    typeof raw.height === 'number' && Number.isFinite(raw.height)
      ? Math.max(28, Math.min(320, Math.round(raw.height)))
      : type === 'decoration' || type === 'button'
      ? def.h
      : width;

  const direction: UiMoveDirection | undefined =
    type === 'move-button'
      ? raw.direction === 'up' ||
        raw.direction === 'down' ||
        raw.direction === 'left' ||
        raw.direction === 'right'
        ? raw.direction
        : 'right'
      : undefined;

  return {
    id: String(raw.id ?? `ui-el-${Date.now()}-${index}`),
    type,
    name: String(raw.name ?? getUiElementTypeLabel(type)),
    x:
      typeof raw.x === 'number' && Number.isFinite(raw.x)
        ? Math.max(4, Math.min(96, Number(raw.x.toFixed(1))))
        : 50,
    y:
      typeof raw.y === 'number' && Number.isFinite(raw.y)
        ? Math.max(6, Math.min(94, Number(raw.y.toFixed(1))))
        : 50,
    width,
    height,
    opacity:
      typeof raw.opacity === 'number' && Number.isFinite(raw.opacity)
        ? Math.max(0.15, Math.min(1, Number(raw.opacity.toFixed(2))))
        : type === 'decoration' || type === 'button'
        ? 1
        : 0.85,
    direction,
    label: typeof raw.label === 'string' ? raw.label : undefined,
    spriteAssetId: typeof raw.spriteAssetId === 'string' ? raw.spriteAssetId : undefined,
    backgroundColor:
      typeof raw.backgroundColor === 'string' ? raw.backgroundColor : undefined,
    detectTouch: type === 'decoration' ? Boolean(raw.detectTouch) : undefined,
    scripts: Array.isArray(raw.scripts) ? normalizeObjectScripts(raw.scripts) : undefined,
  };
}

export function normalizeUiLayouts(
  rawLayouts: unknown,
  rawActiveId?: unknown
): { uiLayouts: GameUiLayout[]; activeUiLayoutId: string } {
  if (!Array.isArray(rawLayouts) || rawLayouts.length === 0) {
    return createDefaultUiLayouts();
  }
  const uiLayouts: GameUiLayout[] = rawLayouts.map((l, idx) => {
    const obj = (l && typeof l === 'object' ? l : {}) as Partial<GameUiLayout>;
    return {
      id: String(obj.id ?? `ui-layout-${idx + 1}`),
      name: String(obj.name ?? `UI Layout ${idx + 1}`),
      elements: Array.isArray(obj.elements)
        ? obj.elements.map((el, eIdx) => normalizeUiElement(el, eIdx))
        : [],
    };
  });
  const activeIdStr = typeof rawActiveId === 'string' ? rawActiveId : '';
  const activeExists = uiLayouts.some((l) => l.id === activeIdStr);
  return {
    uiLayouts,
    activeUiLayoutId: activeExists ? activeIdStr : uiLayouts[0].id,
  };
}

export function getUiElementTypeLabel(type: GameUiElementType): string {
  switch (type) {
    case 'joystick':
      return 'Joystick';
    case 'move-button':
      return 'Move Button';
    case 'jump-button':
      return 'Jump Button';
    case 'button':
      return 'Button';
    case 'decoration':
      return 'UI Decoration';
  }
}

export function createUiElementPreset(
  type: GameUiElementType,
  overrides: Partial<GameUiElement> = {}
): GameUiElement {
  const id = `ui-el-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  if (type === 'joystick') {
    return normalizeUiElement({
      id,
      type,
      name: 'Joystick',
      x: 16,
      y: 76,
      width: 112,
      height: 112,
      opacity: 0.85,
      ...overrides,
    });
  }
  if (type === 'move-button') {
    const dir = overrides.direction ?? 'right';
    const dirNames: Record<UiMoveDirection, string> = {
      left: 'Move Left',
      right: 'Move Right',
      up: 'Move Up',
      down: 'Move Down',
    };
    const defaultPos: Record<UiMoveDirection, { x: number; y: number }> = {
      left: { x: 11, y: 78 },
      right: { x: 23, y: 78 },
      up: { x: 17, y: 65 },
      down: { x: 17, y: 87 },
    };
    return normalizeUiElement({
      id,
      type,
      name: dirNames[dir],
      x: defaultPos[dir].x,
      y: defaultPos[dir].y,
      width: 58,
      height: 58,
      opacity: 0.85,
      direction: dir,
      ...overrides,
    });
  }
  if (type === 'jump-button') {
    return normalizeUiElement({
      id,
      type,
      name: 'Jump Button',
      x: 84,
      y: 78,
      width: 74,
      height: 74,
      opacity: 0.85,
      label: 'JUMP',
      ...overrides,
    });
  }
  if (type === 'button') {
    return normalizeUiElement({
      id,
      type: 'button',
      name: 'Button',
      x: 50,
      y: 82,
      width: 120,
      height: 46,
      opacity: 0.95,
      label: 'ACTION',
      backgroundColor: '#2563EB',
      ...overrides,
    });
  }
  return normalizeUiElement({
    id,
    type: 'decoration',
    name: 'UI Decoration',
    x: 50,
    y: 12,
    width: 140,
    height: 44,
    opacity: 0.95,
    backgroundColor: '#1E2028',
    detectTouch: false,
    ...overrides,
  });
}

export function formatKeyCodeLabel(code: string): string {
  if (!code) return '—';
  if (code === 'Space') return 'Space';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5) + ' Arrow';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  return code;
}
