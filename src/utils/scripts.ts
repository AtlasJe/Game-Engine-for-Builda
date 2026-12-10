import type {
  BuiltinComponentType,
  ObjectScript,
  ObjectType,
  ScriptBlock,
  ScriptBlockType,
  ScriptCommandId,
  ScriptEventStack,
  ScriptExpr,
  ScriptTargetScope,
  ScriptTriggerType,
} from '../types/asset';

export type ScriptOwnerContext = 'object' | 'map' | 'ui';

export interface ScriptTriggerMeta {
  id: ScriptTriggerType;
  label: string;
  description: string;
  hasParam?: boolean;
  paramPlaceholder?: string;
  contexts: ScriptOwnerContext[];
  requiredComponent?: 'touchable' | 'interaction';
}

export const SCRIPT_TRIGGERS: ScriptTriggerMeta[] = [
  {
    id: 'on-object-create',
    label: 'On object created',
    description: 'Runs once when this object spawns.',
    contexts: ['object'],
  },
  {
    id: 'on-object-destroy',
    label: 'On object destroyed',
    description: 'Runs when this object is destroyed.',
    contexts: ['object'],
  },
  {
    id: 'on-map-create',
    label: 'On map start',
    description: 'Runs when the map is created for the first time.',
    contexts: ['map', 'object'],
  },
  {
    id: 'on-player-enter',
    label: 'On player enter map',
    description: 'Runs when the player enters this map.',
    contexts: ['map'],
  },
  {
    id: 'on-player-exit',
    label: 'On player exit map',
    description: 'Runs when the player exits this map.',
    contexts: ['map'],
  },
  {
    id: 'on-tick',
    label: 'Every frame',
    description: 'Runs continuously on every frame (~60 FPS).',
    contexts: ['object', 'map', 'ui'],
  },
  {
    id: 'on-broadcast',
    label: 'On broadcast received',
    description: 'Runs when a global broadcast message is emitted.',
    hasParam: true,
    paramPlaceholder: 'message',
    contexts: ['object', 'map', 'ui'],
  },
  {
    id: 'on-touch-down',
    label: 'On touch',
    description: 'Runs when this object or button is touched or pressed.',
    contexts: ['object', 'ui'],
    requiredComponent: 'touchable',
  },
  {
    id: 'on-touch-up',
    label: 'On touch release',
    description: 'Runs when touch is released over this object or button.',
    contexts: ['object', 'ui'],
    requiredComponent: 'touchable',
  },
  {
    id: 'on-interact',
    label: 'On interact',
    description: 'Runs when the player interacts within range.',
    contexts: ['object'],
    requiredComponent: 'interaction',
  },
  {
    id: 'on-collision',
    label: 'On collision with',
    description: 'Runs when touching another object, player, or team.',
    hasParam: true,
    paramPlaceholder: 'any',
    contexts: ['object'],
  },
  {
    id: 'on-key-press',
    label: 'On key press',
    description: 'Runs when a key is pressed (e.g. Space, KeyE).',
    hasParam: true,
    paramPlaceholder: 'Space',
    contexts: ['object', 'map', 'ui'],
  },
];

export function filterTriggersForOwner(
  ownerContext: ScriptOwnerContext,
  options: {
    hasTouchable?: boolean;
    hasInteraction?: boolean;
    objectType?: ObjectType;
  } = {}
): ScriptTriggerMeta[] {
  return SCRIPT_TRIGGERS.filter((t) => {
    if (!t.contexts.includes(ownerContext)) return false;
    if (ownerContext === 'object') {
      if (options.objectType === 'decoration' && t.id === 'on-collision') return false;
      if (t.requiredComponent === 'touchable' && !options.hasTouchable) return false;
      if (t.requiredComponent === 'interaction' && !options.hasInteraction) return false;
    }
    if (ownerContext === 'ui') {
      if (t.requiredComponent === 'touchable' && !options.hasTouchable) return false;
    }
    return true;
  });
}

export const SCRIPT_ATTRIBUTE_OPTIONS: Record<
  ScriptTargetScope,
  { id: string; label: string }[]
> = {
  self: [
    { id: 'x', label: 'X' },
    { id: 'y', label: 'Y' },
    { id: 'vx', label: 'Vel X' },
    { id: 'vy', label: 'Vel Y' },
    { id: 'facingX', label: 'Facing (1 / -1)' },
    { id: 'width', label: 'Width' },
    { id: 'height', label: 'Height' },
    { id: 'moveSpeed', label: 'Speed' },
    { id: 'jumpForce', label: 'Jump Force' },
    { id: 'gravity', label: 'Gravity' },
    { id: 'opacity', label: 'Opacity' },
    { id: 'color', label: 'Color' },
    { id: 'team', label: 'Team' },
    { id: 'enabled', label: 'Active' },
  ],
  player: [
    { id: 'x', label: 'Player X' },
    { id: 'y', label: 'Player Y' },
    { id: 'vx', label: 'Player Vel X' },
    { id: 'vy', label: 'Player Vel Y' },
    { id: 'facingX', label: 'Player Facing' },
    { id: 'moveSpeed', label: 'Player Speed' },
    { id: 'jumpForce', label: 'Player Jump' },
    { id: 'team', label: 'Player Team' },
  ],
  map: [
    { id: 'score', label: 'Score' },
    { id: 'time', label: 'Time' },
    { id: 'cameraZoom', label: 'Camera Zoom' },
    { id: 'cameraX', label: 'Camera X' },
    { id: 'cameraY', label: 'Camera Y' },
    { id: 'gravityScale', label: 'Global Gravity' },
    { id: 'backgroundColor', label: 'Background Color' },
  ],
  system: [
    { id: 'time', label: 'Time' },
    { id: 'score', label: 'Score' },
  ],
};

export interface ScriptCommandDef {
  id: ScriptCommandId;
  label: string;
  argKeys: { key: string; label: string; defaultExpr: ScriptExpr }[];
}

export const SCRIPT_COMMAND_OPTIONS: ScriptCommandDef[] = [
  {
    id: 'broadcast',
    label: 'send broadcast',
    argKeys: [{ key: 'message', label: 'message', defaultExpr: { kind: 'text', value: 'signal1' } }],
  },
  {
    id: 'move-by',
    label: 'move by',
    argKeys: [
      { key: 'dx', label: 'dX', defaultExpr: { kind: 'number', value: 10 } },
      { key: 'dy', label: 'dY', defaultExpr: { kind: 'number', value: 0 } },
    ],
  },
  {
    id: 'set-position',
    label: 'go to X Y',
    argKeys: [
      { key: 'x', label: 'X', defaultExpr: { kind: 'number', value: 0 } },
      { key: 'y', label: 'Y', defaultExpr: { kind: 'number', value: 0 } },
    ],
  },
  {
    id: 'jump',
    label: 'jump force',
    argKeys: [{ key: 'force', label: 'force', defaultExpr: { kind: 'number', value: 320 } }],
  },
  {
    id: 'change-map',
    label: 'switch to map',
    argKeys: [{ key: 'mapName', label: 'map', defaultExpr: { kind: 'text', value: 'Start' } }],
  },
  {
    id: 'reset-map',
    label: 'restart current map',
    argKeys: [],
  },
  {
    id: 'show-ui',
    label: 'show UI',
    argKeys: [{ key: 'elementName', label: 'UI', defaultExpr: { kind: 'text', value: '' } }],
  },
  {
    id: 'hide-ui',
    label: 'hide UI',
    argKeys: [{ key: 'elementName', label: 'UI', defaultExpr: { kind: 'text', value: '' } }],
  },
  {
    id: 'set-ui-text',
    label: 'set UI text',
    argKeys: [
      { key: 'elementName', label: 'UI', defaultExpr: { kind: 'text', value: 'Text Label' } },
      { key: 'text', label: 'text', defaultExpr: { kind: 'text', value: 'Hello' } },
    ],
  },
  {
    id: 'destroy-self',
    label: 'destroy this object',
    argKeys: [],
  },
  {
    id: 'destroy-other',
    label: 'destroy other object',
    argKeys: [],
  },
  {
    id: 'spawn-object',
    label: 'spawn object',
    argKeys: [
      { key: 'objectName', label: 'object', defaultExpr: { kind: 'text', value: '' } },
      { key: 'x', label: 'X', defaultExpr: { kind: 'number', value: 100 } },
      { key: 'y', label: 'Y', defaultExpr: { kind: 'number', value: 100 } },
    ],
  },
  {
    id: 'play-audio',
    label: 'play sound',
    argKeys: [{ key: 'audioName', label: 'audio', defaultExpr: { kind: 'text', value: '' } }],
  },
  {
    id: 'spawn-effect',
    label: 'spawn effect',
    argKeys: [
      { key: 'color', label: 'color', defaultExpr: { kind: 'color', value: '#FDE68A' } },
      { key: 'count', label: 'count', defaultExpr: { kind: 'number', value: 12 } },
    ],
  },
  {
    id: 'show-toast',
    label: 'show text toast',
    argKeys: [
      { key: 'text', label: 'text', defaultExpr: { kind: 'text', value: 'Hello!' } },
      { key: 'color', label: 'color', defaultExpr: { kind: 'color', value: '#FFFFFF' } },
    ],
  },
  {
    id: 'watch-value',
    label: 'watch value (Watch)',
    argKeys: [
      { key: 'label', label: 'name', defaultExpr: { kind: 'text', value: 'Value' } },
      { key: 'value', label: 'value', defaultExpr: { kind: 'number', value: 0 } },
    ],
  },
  {
    id: 'set-game-var',
    label: 'set variable',
    argKeys: [
      { key: 'varName', label: 'variable', defaultExpr: { kind: 'text', value: '' } },
      { key: 'value', label: 'value', defaultExpr: { kind: 'number', value: 0 } },
    ],
  },
  {
    id: 'add-game-var',
    label: 'add to variable',
    argKeys: [
      { key: 'varName', label: 'variable', defaultExpr: { kind: 'text', value: '' } },
      { key: 'delta', label: 'delta', defaultExpr: { kind: 'number', value: 1 } },
    ],
  },
  {
    id: 'set-table-cell',
    label: 'set table cell',
    argKeys: [
      { key: 'tableName', label: 'table', defaultExpr: { kind: 'text', value: '' } },
      { key: 'row', label: 'row', defaultExpr: { kind: 'number', value: 1 } },
      { key: 'colName', label: 'col', defaultExpr: { kind: 'text', value: '' } },
      { key: 'value', label: 'value', defaultExpr: { kind: 'text', value: '' } },
    ],
  },
];

export function cloneScriptExpr(expr: ScriptExpr): ScriptExpr {
  return JSON.parse(JSON.stringify(expr)) as ScriptExpr;
}

export function createScriptBlock(
  type: ScriptBlockType,
  overrides: Partial<ScriptBlock> = {}
): ScriptBlock {
  const base: ScriptBlock = {
    id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
  };
  if (type === 'create-local-var' || type === 'set-local-var') {
    base.varName = 'my_variable';
    base.expr = { kind: 'number', value: 0 };
  } else if (type === 'set-local-attr' || type === 'add-local-attr') {
    base.varName = '';
    base.expr = { kind: 'number', value: type === 'add-local-attr' ? -1 : 0 };
  } else if (type === 'set-attribute' || type === 'add-attribute') {
    base.scope = 'self';
    base.attr = 'x';
    base.expr = { kind: 'number', value: type === 'add-attribute' ? 10 : 0 };
  } else if (type === 'tween-attribute') {
    base.scope = 'self';
    base.attr = 'x';
    base.expr = { kind: 'number', value: 100 };
    base.durationSec = 0.5;
  } else if (type === 'wait-seconds') {
    base.durationSec = 1;
  } else if (type === 'wait-until' || type === 'if-else' || type === 'loop-until') {
    base.condition = { kind: 'boolean', value: true };
  } else if (type === 'random-chance') {
    base.expr = { kind: 'number', value: 50 };
  } else if (type === 'loop-times') {
    base.count = { kind: 'number', value: 10 };
  } else if (type === 'loop-for-range') {
    base.varName = 'i';
    base.fromExpr = { kind: 'number', value: 1 };
    base.toExpr = { kind: 'number', value: 10 };
  } else if (type === 'play-anim') {
    base.scope = 'self';
    base.animName = '';
    base.animLoop = true;
  } else if (type === 'stop-anim') {
    base.scope = 'self';
  } else if (type === 'play-audio') {
    base.scope = 'self';
    base.audioName = '';
    base.audioLoop = false;
  } else if (type === 'stop-audio') {
    base.scope = 'self';
    base.audioName = '';
  }
  return {
    ...base,
    ...overrides,
  };
}

export function createScriptEventStack(
  trigger: ScriptTriggerType = 'on-object-create',
  triggerParam?: string
): ScriptEventStack {
  return {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    trigger,
    triggerParam:
      triggerParam !== undefined
        ? triggerParam
        : trigger === 'on-collision'
        ? 'any'
        : undefined,
    blocks: [],
    x: 40,
    y: 40,
  };
}

export function createObjectScript(
  name = 'Script 1',
  enabled = true,
  initialTrigger: ScriptTriggerType = 'on-object-create'
): ObjectScript {
  const now = new Date().toISOString();
  return {
    id: `scr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    enabled,
    events: [createScriptEventStack(initialTrigger)],
    createdAt: now,
    updatedAt: now,
  };
}

const VALID_BUILTIN_COMPONENTS = new Set<BuiltinComponentType>([
  'physics',
  'interaction',
  'prevent-pass',
  'texture-clone',
  'nine-slice',
  'outline',
  'particles',
  'touch-panel',
  'touchable',
  'drag-and-drop',
]);

export function normalizeExpr(raw: unknown): ScriptExpr {
  if (!raw || typeof raw !== 'object') return { kind: 'number', value: 0 };
  const r = raw as Record<string, unknown>;
  switch (r.kind) {
    case 'number':
    case 'literal-num':
      return { kind: 'number', value: Number(r.value) || 0 };
    case 'text':
    case 'literal-text':
      return { kind: 'text', value: String(r.value ?? '') };
    case 'boolean':
    case 'literal-bool':
      return { kind: 'boolean', value: Boolean(r.value) };
    case 'color':
      return { kind: 'color', value: String(r.value ?? '#FFFFFF') };
    case 'local-var':
    case 'temp-var':
      return { kind: 'local-var', name: String(r.name ?? 'my_variable') };
    case 'game-var':
      return { kind: 'game-var', variableId: String(r.variableId ?? '') };
    case 'var':
      return { kind: 'game-var', variableId: String(r.name ?? '') };
    case 'local-attr':
      return { kind: 'local-attr', name: String(r.name ?? '') };
    case 'table-cell':
      return {
        kind: 'table-cell',
        tableId: String(r.tableId ?? r.tableName ?? ''),
        row: normalizeExpr(r.row),
        columnId: String(r.columnId ?? r.col ?? ''),
      };
    case 'table-rows':
      return { kind: 'table-rows', tableId: String(r.tableId ?? '') };
    case 'attr': {
      const scope: ScriptTargetScope =
        r.scope === 'player' || r.scope === 'map' || r.scope === 'system'
          ? r.scope
          : r.scope === 'game'
          ? 'system'
          : 'self';
      return {
        kind: 'attr',
        scope,
        attr: String(r.attr ?? r.property ?? 'x'),
      };
    }
    case 'math':
      return {
        kind: 'math',
        op:
          r.op === '-' || r.op === '*' || r.op === '/' || r.op === '%'
            ? r.op
            : '+',
        left: normalizeExpr(r.left),
        right: normalizeExpr(r.right),
      };
    case 'math-fn':
      return {
        kind: 'math-fn',
        fn:
          r.fn === 'round' ||
          r.fn === 'floor' ||
          r.fn === 'sin' ||
          r.fn === 'cos' ||
          r.fn === 'sqrt'
            ? r.fn
            : 'abs',
        arg: normalizeExpr(r.arg ?? r.value),
      };
    case 'random':
      return {
        kind: 'random',
        mode: r.mode === 'float' ? 'float' : 'int',
        min: normalizeExpr(r.min),
        max: normalizeExpr(r.max),
      };
    case 'compare':
      return {
        kind: 'compare',
        op:
          r.op === '!=' ||
          r.op === '>' ||
          r.op === '<' ||
          r.op === '>=' ||
          r.op === '<='
            ? r.op
            : '=',
        left: normalizeExpr(r.left),
        right: normalizeExpr(r.right),
      };
    case 'logic':
      return {
        kind: 'logic',
        op: r.op === 'or' ? 'or' : 'and',
        left: normalizeExpr(r.left),
        right: normalizeExpr(r.right),
      };
    case 'not':
      return { kind: 'not', arg: normalizeExpr(r.arg ?? r.expr) };
    case 'join-text':
    case 'join':
      return {
        kind: 'join-text',
        left: normalizeExpr(r.left),
        right: normalizeExpr(r.right),
      };
    case 'touching':
      return {
        kind: 'touching',
        scope: r.scope === 'player' ? 'player' : 'self',
        target: String(r.target ?? 'any'),
      };
    case 'touching-team':
      return {
        kind: 'touching-team',
        scope: r.scope === 'player' ? 'player' : 'self',
        teamId: String(r.teamId ?? ''),
      };
    case 'key-down':
    case 'key-pressed':
      return { kind: 'key-down', key: String(r.key ?? 'Space') };
    case 'has-component': {
      const comp = String(r.component ?? 'physics') as BuiltinComponentType;
      return {
        kind: 'has-component',
        scope: r.scope === 'player' ? 'player' : 'self',
        component: VALID_BUILTIN_COMPONENTS.has(comp) ? comp : 'physics',
      };
    }
    case 'self-coord':
      return {
        kind: 'self-coord',
        scope: r.scope === 'player' ? 'player' : 'self',
        axis: r.axis === 'y' ? 'y' : 'x',
      };
    case 'distance-to':
      return {
        kind: 'distance-to',
        scope: r.scope === 'player' ? 'player' : 'self',
        target: String(r.target ?? 'player'),
      };
    case 'is-moving':
      return { kind: 'is-moving', scope: r.scope === 'player' ? 'player' : 'self' };
    case 'is-grounded':
      return { kind: 'is-grounded', scope: r.scope === 'player' ? 'player' : 'self' };
    case 'is-jumping':
      return { kind: 'is-jumping', scope: r.scope === 'player' ? 'player' : 'self' };
    case 'is-falling':
      return { kind: 'is-falling', scope: r.scope === 'player' ? 'player' : 'self' };
    default:
      return { kind: 'number', value: 0 };
  }
}

const VALID_COMMANDS = new Set<ScriptCommandId>(
  SCRIPT_COMMAND_OPTIONS.map((c) => c.id)
);

const VALID_BLOCK_TYPES = new Set<ScriptBlockType>([
  'create-local-var',
  'set-local-var',
  'set-local-attr',
  'add-local-attr',
  'set-attribute',
  'add-attribute',
  'tween-attribute',
  'run-command',
  'wait-seconds',
  'wait-until',
  'loop-forever',
  'loop-until',
  'loop-times',
  'loop-for-range',
  'loop-for-each',
  'random-chance',
  'if-else',
  'break',
  'continue',
  'exit-script',
  'play-anim',
  'stop-anim',
  'play-audio',
  'stop-audio',
]);

function mapLegacyBlockType(rawType: unknown): ScriptBlockType {
  switch (rawType) {
    case 'command':
      return 'run-command';
    case 'wait':
      return 'wait-seconds';
    case 'repeat':
      return 'loop-times';
    case 'forever':
      return 'loop-forever';
    case 'repeat-until':
      return 'loop-until';
    case 'stop-script':
      return 'exit-script';
    case 'set-temp-var':
      return 'set-local-var';
    case 'set-attr':
      return 'set-attribute';
    case 'add-attr':
      return 'add-attribute';
    default:
      return VALID_BLOCK_TYPES.has(rawType as ScriptBlockType)
        ? (rawType as ScriptBlockType)
        : 'run-command';
  }
}

export function normalizeBlock(raw: unknown, idx = 0): ScriptBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id =
    typeof r.id === 'string' && r.id.trim()
      ? r.id
      : `blk-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`;

  const type = mapLegacyBlockType(r.type);

  if (type === 'run-command' && r.command && !VALID_COMMANDS.has(r.command as ScriptCommandId)) {
    return null;
  }

  const normalizedArgs: Record<string, ScriptExpr> = {};
  if (r.args && typeof r.args === 'object') {
    for (const [k, v] of Object.entries(r.args as Record<string, unknown>)) {
      if (v && typeof v === 'object' && 'kind' in (v as Record<string, unknown>)) {
        normalizedArgs[k] = normalizeExpr(v);
      } else {
        const str = String(v ?? '');
        const num = Number(str);
        normalizedArgs[k] =
          str.trim() !== '' && Number.isFinite(num)
            ? { kind: 'number', value: num }
            : { kind: 'text', value: str };
      }
    }
  }
  if (r.exprArgs && typeof r.exprArgs === 'object') {
    for (const [k, v] of Object.entries(r.exprArgs as Record<string, unknown>)) {
      normalizedArgs[k] = normalizeExpr(v);
    }
  }

  const rawChildren = Array.isArray(r.children)
    ? r.children
    : Array.isArray(r.thenBlocks)
    ? r.thenBlocks
    : undefined;
  const rawElse = Array.isArray(r.elseChildren)
    ? r.elseChildren
    : Array.isArray(r.elseBlocks)
    ? r.elseBlocks
    : undefined;

  const scope: ScriptTargetScope | undefined =
    r.scope === 'self' || r.scope === 'player' || r.scope === 'map' || r.scope === 'system'
      ? r.scope
      : r.scope === 'game'
      ? 'system'
      : r.attrScope === 'player' || r.attrScope === 'map' || r.attrScope === 'self'
      ? r.attrScope
      : undefined;

  return {
    id,
    type,
    command:
      typeof r.command === 'string' && VALID_COMMANDS.has(r.command as ScriptCommandId)
        ? (r.command as ScriptCommandId)
        : undefined,
    args: Object.keys(normalizedArgs).length > 0 ? normalizedArgs : undefined,
    expr: r.expr ? normalizeExpr(r.expr) : r.valueExpr ? normalizeExpr(r.valueExpr) : undefined,
    condition: r.condition ? normalizeExpr(r.condition) : undefined,
    count: r.count ? normalizeExpr(r.count) : r.countExpr ? normalizeExpr(r.countExpr) : undefined,
    fromExpr: r.fromExpr ? normalizeExpr(r.fromExpr) : undefined,
    toExpr: r.toExpr ? normalizeExpr(r.toExpr) : undefined,
    varName:
      typeof r.varName === 'string'
        ? r.varName
        : typeof r.targetName === 'string'
        ? r.targetName
        : undefined,
    indexVarName: typeof r.indexVarName === 'string' ? r.indexVarName : undefined,
    listName: typeof r.listName === 'string' ? r.listName : undefined,
    scope,
    attr:
      typeof r.attr === 'string'
        ? r.attr
        : typeof r.attrProp === 'string'
        ? r.attrProp
        : undefined,
    durationSec:
      typeof r.durationSec === 'number' && Number.isFinite(r.durationSec)
        ? r.durationSec
        : undefined,
    animName: typeof r.animName === 'string' ? r.animName : undefined,
    animLoop: typeof r.animLoop === 'boolean' ? r.animLoop : undefined,
    audioName: typeof r.audioName === 'string' ? r.audioName : undefined,
    audioLoop: typeof r.audioLoop === 'boolean' ? r.audioLoop : undefined,
    children: rawChildren
      ? (rawChildren.map((b, i) => normalizeBlock(b, i)).filter(Boolean) as ScriptBlock[])
      : undefined,
    elseChildren: rawElse
      ? (rawElse.map((b, i) => normalizeBlock(b, i)).filter(Boolean) as ScriptBlock[])
      : undefined,
  };
}

export function normalizeEventStack(raw: unknown, idx = 0): ScriptEventStack | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const validTriggers = new Set<ScriptTriggerType>(SCRIPT_TRIGGERS.map((t) => t.id));
  const trigger: ScriptTriggerType = validTriggers.has(r.trigger as ScriptTriggerType)
    ? (r.trigger as ScriptTriggerType)
    : 'on-object-create';

  return {
    id:
      typeof r.id === 'string' && r.id.trim()
        ? r.id
        : `evt-${Date.now()}-${idx}`,
    trigger,
    triggerParam: typeof r.triggerParam === 'string' ? r.triggerParam : undefined,
    blocks: Array.isArray(r.blocks)
      ? (r.blocks
          .map((b, i) => normalizeBlock(b, i))
          .filter(Boolean) as ScriptBlock[])
      : [],
    x: typeof r.x === 'number' && Number.isFinite(r.x) ? r.x : 40 + idx * 32,
    y: typeof r.y === 'number' && Number.isFinite(r.y) ? r.y : 40 + idx * 32,
    detached: typeof r.detached === 'boolean' ? r.detached : undefined,
  };
}

export function normalizeObjectScripts(list: ObjectScript[] | undefined): ObjectScript[] {
  if (!Array.isArray(list)) return [];
  const now = new Date().toISOString();
  return list
    .filter((scr) => scr && typeof scr === 'object')
    .map((scr, idx) => ({
      id:
        typeof scr.id === 'string' && scr.id.trim()
          ? scr.id
          : `scr-${Date.now()}-${idx}`,
      name:
        typeof scr.name === 'string' && scr.name.trim()
          ? scr.name.trim()
          : `Script ${idx + 1}`,
      enabled: typeof scr.enabled === 'boolean' ? scr.enabled : true,
      events: Array.isArray(scr.events)
        ? (scr.events
            .map((e, i) => normalizeEventStack(e, i))
            .filter(Boolean) as ScriptEventStack[])
        : [],
      createdAt: scr.createdAt || now,
      updatedAt: scr.updatedAt || now,
    }));
}

export function cloneBlockWithNewIds(block: ScriptBlock): ScriptBlock {
  return {
    ...block,
    id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    args: block.args
      ? Object.fromEntries(
          Object.entries(block.args).map(([k, v]) => [k, cloneScriptExpr(v)])
        )
      : undefined,
    expr: block.expr ? cloneScriptExpr(block.expr) : undefined,
    condition: block.condition ? cloneScriptExpr(block.condition) : undefined,
    count: block.count ? cloneScriptExpr(block.count) : undefined,
    fromExpr: block.fromExpr ? cloneScriptExpr(block.fromExpr) : undefined,
    toExpr: block.toExpr ? cloneScriptExpr(block.toExpr) : undefined,
    children: block.children?.map(cloneBlockWithNewIds),
    elseChildren: block.elseChildren?.map(cloneBlockWithNewIds),
  };
}

export function cloneEventStack(ev: ScriptEventStack): ScriptEventStack {
  return {
    ...ev,
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    blocks: ev.blocks.map(cloneBlockWithNewIds),
  };
}

export function cloneObjectScript(
  script: ObjectScript,
  newName?: string
): ObjectScript {
  const now = new Date().toISOString();
  return {
    ...script,
    id: `scr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: newName ?? `${script.name} (Copy)`,
    events: script.events.map(cloneEventStack),
    createdAt: now,
    updatedAt: now,
  };
}

const BACKPACK_KEY = 'forja:script-backpack:v1';

export interface ScriptBackpackEntry {
  id: string;
  name: string;
  sourceLabel?: string;
  savedAt: string;
  script: ObjectScript;
}

export function loadScriptBackpack(): ScriptBackpackEntry[] {
  try {
    const raw = window.localStorage.getItem(BACKPACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item === 'object' && item.script);
  } catch {
    return [];
  }
}

export function saveScriptBackpack(entries: ScriptBackpackEntry[]): void {
  try {
    window.localStorage.setItem(BACKPACK_KEY, JSON.stringify(entries.slice(0, 30)));
  } catch {
    // ignore storage quota
  }
}

export function addScriptToBackpack(
  script: ObjectScript,
  sourceLabel?: string
): ScriptBackpackEntry[] {
  const existing = loadScriptBackpack();
  const entry: ScriptBackpackEntry = {
    id: `bp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: script.name,
    sourceLabel,
    savedAt: new Date().toISOString(),
    script: cloneObjectScript(script, script.name),
  };
  const next = [entry, ...existing].slice(0, 30);
  saveScriptBackpack(next);
  return next;
}

export function removeScriptFromBackpack(id: string): ScriptBackpackEntry[] {
  const next = loadScriptBackpack().filter((e) => e.id !== id);
  saveScriptBackpack(next);
  return next;
}
