import type {
  BuiltinComponentType,
  ComponentCategory,
  ComponentSettingValue,
  CustomComponentDefinition,
  ObjectComponentInstance,
  ScriptTriggerType,
} from '../types/asset';

export interface ComponentCatalogItem {
  type: BuiltinComponentType;
  category: ComponentCategory;
  name: string;
  label: string;
  description: string;
  accentHex: string;
  defaultSettings: Record<string, ComponentSettingValue>;
  triggers: { id: ScriptTriggerType; label: string }[];
  blocks: string[];
}

export const COMPONENT_CATEGORY_META: {
  id: ComponentCategory;
  label: string;
}[] = [
  { id: 'general', label: 'General' },
  { id: 'visual', label: 'Visual' },
  { id: 'interact', label: 'Interact' },
];

export const BUILTIN_COMPONENT_CATALOG: ComponentCatalogItem[] = [
  {
    type: 'physics',
    category: 'general',
    name: 'Physics',
    label: 'Physics',
    description: 'Real-time velocity, gravity multiplier, and friction.',
    accentHex: '#93C5FD',
    defaultSettings: { gravityMult: 1, friction: 0.9 },
    triggers: [],
    blocks: [],
  },
  {
    type: 'prevent-pass',
    category: 'general',
    name: 'Solid Collider',
    label: 'Solid Collider',
    description: 'Blocks other actors from passing through this object.',
    accentHex: '#CBD5E1',
    defaultSettings: { active: true },
    triggers: [],
    blocks: [],
  },
  {
    type: 'interaction',
    category: 'interact',
    name: 'Interactable',
    label: 'Interactable',
    description: 'Shows the HUD interact button when the player is within range.',
    accentHex: '#7DD3FC',
    defaultSettings: { prompt: 'Interact', radius: 64, key: 'KeyE' },
    triggers: [{ id: 'on-interact', label: 'On interact' }],
    blocks: [],
  },
  {
    type: 'texture-clone',
    category: 'visual',
    name: 'Texture Clone',
    label: 'Texture Clone',
    description: 'Repeats or duplicates this sprite in visual copies.',
    accentHex: '#D8B4FE',
    defaultSettings: { repeatX: 2, repeatY: 1 },
    triggers: [],
    blocks: [],
  },
  {
    type: 'nine-slice',
    category: 'visual',
    name: 'Nine-Slice',
    label: 'Nine-Slice',
    description: 'Keeps corners sharp when scaling the sprite.',
    accentHex: '#C4B5FD',
    defaultSettings: { borderPx: 8 },
    triggers: [],
    blocks: [],
  },
  {
    type: 'outline',
    category: 'visual',
    name: 'Outline',
    label: 'Outline',
    description: 'Colored outline around the object.',
    accentHex: '#F9A8D4',
    defaultSettings: { color: '#FFFFFF', thickness: 2 },
    triggers: [],
    blocks: [],
  },
  {
    type: 'particles',
    category: 'visual',
    name: 'Particles',
    label: 'Particles',
    description: 'Continuous ambient particle emitter.',
    accentHex: '#FDE68A',
    defaultSettings: { rate: 6, speed: 32, size: 4, color: '#FDE68A' },
    triggers: [],
    blocks: [],
  },
  {
    type: 'touch-panel',
    category: 'interact',
    name: 'Touch Panel',
    label: 'Touch Panel',
    description: 'Expands the touch/clickable area around the object.',
    accentHex: '#A7F3D0',
    defaultSettings: { paddingPx: 12 },
    triggers: [],
    blocks: [],
  },
  {
    type: 'touchable',
    category: 'interact',
    name: 'Touchable',
    label: 'Touchable',
    description: 'Enables On touch and On touch release events.',
    accentHex: '#6EE7B7',
    defaultSettings: { highlightOnTap: true },
    triggers: [
      { id: 'on-touch-down', label: 'On touch' },
      { id: 'on-touch-up', label: 'On touch release' },
    ],
    blocks: [],
  },
  {
    type: 'drag-and-drop',
    category: 'interact',
    name: 'Drag & Drop',
    label: 'Drag & Drop',
    description: 'Allows dragging this object freely during gameplay.',
    accentHex: '#5EEAD4',
    defaultSettings: { lockX: false, lockY: false },
    triggers: [],
    blocks: [],
  },
];

export function getComponentCatalogItem(
  type: BuiltinComponentType
): ComponentCatalogItem | undefined {
  return BUILTIN_COMPONENT_CATALOG.find((item) => item.type === type);
}

export function createBuiltinComponentInstance(
  type: BuiltinComponentType
): ObjectComponentInstance {
  const item = getComponentCatalogItem(type);
  return {
    id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    name: item?.name ?? type,
    enabled: true,
    settings: item ? { ...item.defaultSettings } : {},
  };
}

export const createComponentInstance = createBuiltinComponentInstance;

export function normalizeComponents(
  list: ObjectComponentInstance[] | undefined
): ObjectComponentInstance[] {
  if (!Array.isArray(list)) return [];
  const allowedTypes = new Set<string>(BUILTIN_COMPONENT_CATALOG.map((c) => c.type));
  return list
    .filter(
      (item) =>
        item &&
        typeof item === 'object' &&
        typeof item.type === 'string' &&
        allowedTypes.has(item.type)
    )
    .map((item, idx) => {
      const cat = getComponentCatalogItem(item.type);
      return {
        id:
          typeof item.id === 'string' && item.id.trim().length > 0
            ? item.id
            : `cmp-${Date.now()}-${idx}`,
        type: item.type,
        name:
          typeof item.name === 'string' && item.name.trim().length > 0
            ? item.name.trim()
            : cat?.name ?? item.type,
        enabled: typeof item.enabled === 'boolean' ? item.enabled : true,
        settings: {
          ...(cat?.defaultSettings ?? {}),
          ...(item.settings && typeof item.settings === 'object' ? item.settings : {}),
        },
      };
    });
}

export function normalizeCustomComponentDefinitions(
  _list: CustomComponentDefinition[] | undefined
): CustomComponentDefinition[] {
  return [];
}

export function formatComponentSettingLabel(key: string): string {
  const labels: Record<string, string> = {
    gravityMult: 'Gravity Mult',
    friction: 'Friction',
    active: 'Active',
    prompt: 'Prompt Text',
    radius: 'Interact Radius (px)',
    key: 'Interact Key',
    repeatX: 'Repeat X',
    repeatY: 'Repeat Y',
    borderPx: 'Border (px)',
    color: 'Color',
    thickness: 'Thickness (px)',
    rate: 'Rate / sec',
    speed: 'Particle Speed',
    size: 'Particle Size',
    paddingPx: 'Touch Padding',
    highlightOnTap: 'Highlight Tap',
    lockX: 'Lock X Axis',
    lockY: 'Lock Y Axis',
  };
  return labels[key] ?? key;
}
