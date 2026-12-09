import type {
  GameUiElement,
  GameUiElementType,
  GameUiLayout,
  MobileControlsConfig,
  PcControlsConfig,
} from '../types/project';

export const DEFAULT_PC_CONTROLS: PcControlsConfig = {
  left: 'KeyA',
  right: 'KeyD',
  up: 'KeyW',
  down: 'KeyS',
  jump: 'Space',
  alsoUseArrowKeys: true,
};

export const DEFAULT_MOBILE_CONTROLS: MobileControlsConfig = {
  visibility: 'touch-only',
  buttonSize: 100,
  opacity: 0.85,
};

export function normalizePcControls(raw: Partial<PcControlsConfig> | undefined): PcControlsConfig {
  return {
    left: typeof raw?.left === 'string' && raw.left.trim() ? raw.left : DEFAULT_PC_CONTROLS.left,
    right: typeof raw?.right === 'string' && raw.right.trim() ? raw.right : DEFAULT_PC_CONTROLS.right,
    up: typeof raw?.up === 'string' && raw.up.trim() ? raw.up : DEFAULT_PC_CONTROLS.up,
    down: typeof raw?.down === 'string' && raw.down.trim() ? raw.down : DEFAULT_PC_CONTROLS.down,
    jump: typeof raw?.jump === 'string' && raw.jump.trim() ? raw.jump : DEFAULT_PC_CONTROLS.jump,
    alsoUseArrowKeys:
      typeof raw?.alsoUseArrowKeys === 'boolean'
        ? raw.alsoUseArrowKeys
        : DEFAULT_PC_CONTROLS.alsoUseArrowKeys,
  };
}

export function normalizeMobileControls(
  raw: Partial<MobileControlsConfig> | undefined
): MobileControlsConfig {
  const vis =
    raw?.visibility === 'always' || raw?.visibility === 'hidden'
      ? raw.visibility
      : 'touch-only';
  return {
    visibility: vis,
    buttonSize:
      typeof raw?.buttonSize === 'number' && Number.isFinite(raw.buttonSize)
        ? Math.max(60, Math.min(160, Math.round(raw.buttonSize)))
        : DEFAULT_MOBILE_CONTROLS.buttonSize,
    opacity:
      typeof raw?.opacity === 'number' && Number.isFinite(raw.opacity)
        ? Math.max(0.2, Math.min(1, raw.opacity))
        : DEFAULT_MOBILE_CONTROLS.opacity,
  };
}

export function formatKeyCodeLabel(code: string): string {
  if (!code) return 'None';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'Space';
  if (code.startsWith('Arrow')) return code.slice(5) + ' Arrow';
  return code;
}

export function createUiElementPreset(
  type: GameUiElementType,
  overrides: Partial<GameUiElement> = {}
): GameUiElement {
  const id = `ui-el-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  if (type === 'joystick') {
    return {
      id,
      type,
      name: 'Joystick',
      x: 16,
      y: 74,
      width: 112,
      height: 112,
      opacity: 0.85,
      ...overrides,
    };
  }

  if (type === 'move-button') {
    const dir = overrides.direction ?? 'right';
    const defaultPos =
      dir === 'left'
        ? { x: 10, y: 78 }
        : dir === 'right'
        ? { x: 24, y: 78 }
        : dir === 'up'
        ? { x: 17, y: 62 }
        : { x: 17, y: 86 };
    return {
      id,
      type,
      name: `Move ${dir.charAt(0).toUpperCase() + dir.slice(1)}`,
      x: defaultPos.x,
      y: defaultPos.y,
      width: 60,
      height: 60,
      opacity: 0.85,
      direction: dir,
      ...overrides,
    };
  }

  if (type === 'interact-button') {
    return {
      id,
      type,
      name: 'Interact Button',
      label: 'INTERACT',
      x: 84,
      y: 54,
      width: 70,
      height: 70,
      opacity: 0.92,
      ...overrides,
    };
  }

  if (type === 'button') {
    return {
      id,
      type,
      name: 'Action Button',
      label: 'ACTION',
      x: 72,
      y: 78,
      width: 84,
      height: 44,
      opacity: 0.9,
      backgroundColor: '#2563EB',
      scripts: [],
      ...overrides,
    };
  }

  if (type === 'text') {
    return {
      id,
      type,
      name: 'Text Label',
      label: 'Score: 0',
      textAlign: 'center',
      textColor: '#FFFFFF',
      x: 50,
      y: 12,
      width: 180,
      height: 36,
      opacity: 1,
      ...overrides,
    };
  }

  if (type === 'decoration') {
    return {
      id,
      type,
      name: 'UI Panel',
      x: 50,
      y: 50,
      width: 120,
      height: 120,
      opacity: 0.95,
      backgroundColor: '#1E2028',
      detectTouch: false,
      scripts: [],
      ...overrides,
    };
  }

  return {
    id,
    type: 'jump-button',
    name: 'Jump Button',
    x: 84,
    y: 76,
    width: 74,
    height: 74,
    opacity: 0.88,
    label: 'JUMP',
    ...overrides,
  };
}

export function createDefaultUiLayout(name = 'UI1'): GameUiLayout {
  return {
    id: `ui-layout-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    elements: [
      createUiElementPreset('move-button', { direction: 'left', x: 11, y: 78 }),
      createUiElementPreset('move-button', { direction: 'right', x: 24, y: 78 }),
      createUiElementPreset('jump-button', { x: 85, y: 76 }),
    ],
  };
}

export function createDefaultUiLayouts(): GameUiLayout[] {
  return [createDefaultUiLayout('UI1')];
}

export function normalizeUiLayouts(
  raw: GameUiLayout[] | undefined
): GameUiLayout[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return createDefaultUiLayouts();
  }
  const validTypes = new Set<GameUiElementType>([
    'joystick',
    'move-button',
    'jump-button',
    'interact-button',
    'button',
    'text',
    'decoration',
  ]);
  const out = raw
    .filter((l) => l && typeof l === 'object')
    .map((l, lIdx) => ({
      id:
        typeof l.id === 'string' && l.id.trim().length > 0
          ? l.id
          : `ui-layout-${Date.now()}-${lIdx}`,
      name:
        typeof l.name === 'string' && l.name.trim().length > 0
          ? l.name.trim()
          : `UI${lIdx + 1}`,
      elements: Array.isArray(l.elements)
        ? l.elements
            .filter(
              (el) =>
                el &&
                typeof el === 'object' &&
                validTypes.has(el.type as GameUiElementType)
            )
            .map((el, eIdx) => ({
              ...el,
              id:
                typeof el.id === 'string' && el.id.trim().length > 0
                  ? el.id
                  : `ui-el-${Date.now()}-${eIdx}`,
              name:
                typeof el.name === 'string' && el.name.trim().length > 0
                  ? el.name.trim()
                  : getUiElementTypeLabel(el.type),
              x: typeof el.x === 'number' && Number.isFinite(el.x) ? el.x : 50,
              y: typeof el.y === 'number' && Number.isFinite(el.y) ? el.y : 50,
              width:
                typeof el.width === 'number' && Number.isFinite(el.width)
                  ? Math.max(24, el.width)
                  : 64,
              height:
                typeof el.height === 'number' && Number.isFinite(el.height)
                  ? Math.max(24, el.height)
                  : 64,
              opacity:
                typeof el.opacity === 'number' && Number.isFinite(el.opacity)
                  ? Math.max(0.1, Math.min(1, el.opacity))
                  : 0.9,
            }))
        : [],
    }));
  return out.length > 0 ? out : createDefaultUiLayouts();
}

export function getUiElementTypeLabel(type: GameUiElementType): string {
  switch (type) {
    case 'joystick':
      return 'Joystick';
    case 'move-button':
      return 'Move Button';
    case 'jump-button':
      return 'Jump Button';
    case 'interact-button':
      return 'Interact Button';
    case 'button':
      return 'Custom Button';
    case 'text':
      return 'Text Label';
    case 'decoration':
      return 'UI Decoration';
    default:
      return type;
  }
}
