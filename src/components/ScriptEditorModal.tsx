import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Backpack,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  LayoutGrid,
  LogOut,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  Redo2,
  Save,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  BuiltinComponentType,
  NamedAnimationClip,
  ObjectLocalAttribute,
  ObjectScript,
  ObjectType,
  ScriptBlock,
  ScriptBlockType,
  ScriptCommandId,
  ScriptEventStack,
  ScriptExpr,
  ScriptTargetScope,
  ScriptTriggerType,
  UniversalAsset,
} from '../types/asset';
import type { GameTeam, GameVariable, GameVariableTable } from '../types/project';
import { BUILTIN_COMPONENT_CATALOG } from '../utils/components';
import {
  SCRIPT_ATTRIBUTE_OPTIONS,
  SCRIPT_COMMAND_OPTIONS,
  SCRIPT_TRIGGERS,
  ScriptBackpackEntry,
  addScriptToBackpack,
  cloneEventStack,
  cloneObjectScript,
  cloneScriptExpr,
  createObjectScript,
  createScriptBlock,
  createScriptEventStack,
  filterTriggersForOwner,
  loadScriptBackpack,
  normalizeObjectScripts,
  removeScriptFromBackpack,
} from '../utils/scripts';
import { UnsavedChangesModal } from './UnsavedChangesModal';

interface ScriptEditorModalProps {
  isOpen: boolean;
  ownerLabel: string;
  ownerContext?: 'object' | 'map' | 'ui';
  ownerObjectType?: ObjectType;
  ownerHasTouchable?: boolean;
  ownerHasInteraction?: boolean;
  ownerLocalAttributes?: ObjectLocalAttribute[];
  ownerClips?: NamedAnimationClip[];
  teams?: GameTeam[];
  scripts: ObjectScript[];
  initialScriptId?: string | null;
  initialShowBackpack?: boolean;
  variables?: GameVariable[];
  variableTables?: GameVariableTable[];
  universalAssets?: UniversalAsset[];
  onChangeScripts: (next: ObjectScript[]) => void;
  onClose: () => void;
}

type ScratchCategory =
  | 'events'
  | 'control'
  | 'execute'
  | 'sensors'
  | 'operators'
  | 'local-attrs'
  | 'attr-self'
  | 'attr-player'
  | 'attr-map'
  | 'variables';

interface CategoryDef {
  id: ScratchCategory;
  label: string;
  color: string;
  border: string;
  group?: string;
}

const SCRATCH_CATEGORIES: CategoryDef[] = [
  { id: 'events', label: 'Eventos', color: '#FFBF00', border: '#CC9900' },
  { id: 'control', label: 'Control', color: '#FFAB19', border: '#CF8B17' },
  { id: 'execute', label: 'Ejecutar', color: '#9966FF', border: '#774DCB' },
  { id: 'sensors', label: 'Sensores', color: '#5CB1D6', border: '#2E8EB8' },
  { id: 'operators', label: 'Operadores', color: '#59C059', border: '#389438' },
  { id: 'local-attrs', label: 'Locales', color: '#EC4899', border: '#BE185D', group: 'Atributos' },
  { id: 'attr-self', label: 'Self', color: '#4C97FF', border: '#3373CC', group: 'Atributos' },
  { id: 'attr-player', label: 'Player', color: '#10B981', border: '#059669', group: 'Atributos' },
  { id: 'attr-map', label: 'Map', color: '#9966FF', border: '#774DCB', group: 'Atributos' },
  { id: 'variables', label: 'Variables', color: '#FF8C1A', border: '#DB6E00' },
];

const TRIGGER_LABELS_ES: Record<ScriptTriggerType, string> = {
  'on-object-create': 'al crearse el objeto',
  'on-object-destroy': 'al destruirse el objeto',
  'on-map-create': 'al iniciarse el mapa',
  'on-player-enter': 'al entrar el jugador al mapa',
  'on-player-exit': 'al salir el jugador del mapa',
  'on-tick': 'en cada fotograma (Every Frame)',
  'on-broadcast': 'al recibir broadcast',
  'on-touch-down': 'al tocar (On Touch)',
  'on-touch-up': 'al soltar toque (On Release)',
  'on-collision': 'al colisionar con',
  'on-interact': 'al interactuar',
  'on-key-press': 'al presionar tecla',
};

const SCOPE_LABELS: Record<ScriptTargetScope, string> = {
  self: 'Self',
  player: 'Player',
  map: 'Map',
  system: 'Game',
};

const SCOPE_COLORS: Record<ScriptTargetScope, { bg: string; border: string }> = {
  self: { bg: '#4C97FF', border: '#3373CC' },
  player: { bg: '#10B981', border: '#059669' },
  map: { bg: '#9966FF', border: '#774DCB' },
  system: { bg: '#5CB1D6', border: '#2E8EB8' },
};

const COMMAND_LABELS_ES: Partial<Record<ScriptCommandId, string>> = {
  broadcast: 'enviar broadcast',
  'move-by': 'mover',
  'set-position': 'ir a',
  jump: 'saltar con fuerza',
  'change-map': 'cambiar al mapa',
  'reset-map': 'reiniciar mapa actual',
  'show-ui': 'mostrar UI',
  'hide-ui': 'ocultar UI',
  'set-ui-text': 'texto de UI',
  'destroy-self': 'destruir este objeto',
  'destroy-other': 'destruir el otro objeto',
  'spawn-object': 'crear objeto',
  'play-audio': 'reproducir sonido',
  'spawn-effect': 'generar efecto',
  'show-toast': 'generar texto',
  'watch-value': 'vigilar valor',
  'set-game-var': 'establecer variable',
  'add-game-var': 'sumar a variable',
  'set-table-cell': 'establecer celda tabla',
};

const KEY_OPTION_LIST = [
  { value: 'Space', label: 'Espacio (Space)' },
  { value: 'KeyW', label: 'W' },
  { value: 'KeyA', label: 'A' },
  { value: 'KeyS', label: 'S' },
  { value: 'KeyD', label: 'D' },
  { value: 'KeyE', label: 'E' },
  { value: 'KeyF', label: 'F' },
  { value: 'ArrowUp', label: 'Flecha Arriba' },
  { value: 'ArrowDown', label: 'Flecha Abajo' },
  { value: 'ArrowLeft', label: 'Flecha Izquierda' },
  { value: 'ArrowRight', label: 'Flecha Derecha' },
  { value: 'ShiftLeft', label: 'Shift' },
];

const NOTCH_CLIP =
  'polygon(0% 0%, 14px 0%, 18px 5px, 32px 5px, 36px 0%, 100% 0%, 100% 100%, 0% 100%)';

const HEX_CLIP =
  'polygon(9px 0%, calc(100% - 9px) 0%, 100% 50%, calc(100% - 9px) 100%, 9px 100%, 0% 50%)';

function PuzzleTab({
  fill,
  border,
  leftClass = 'left-[14px]',
}: {
  fill: string;
  border: string;
  leftClass?: string;
}) {
  return (
    <svg
      className={`absolute -bottom-[5px] ${leftClass} w-[22px] h-[5.5px] pointer-events-none z-20`}
      viewBox="0 0 22 5.5"
      aria-hidden="true"
    >
      <path d="M 0 0 L 4 5 L 18 5 L 22 0 Z" fill={fill} />
      <path d="M 0 0 L 4 5 L 18 5 L 22 0" fill="none" stroke={border} strokeWidth="1" />
    </svg>
  );
}

function generateBlockId(): string {
  return `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function cloneBlockWithNewIds(block: ScriptBlock): ScriptBlock {
  return {
    ...block,
    id: generateBlockId(),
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
    children: block.children ? block.children.map(cloneBlockWithNewIds) : undefined,
    elseChildren: block.elseChildren
      ? block.elseChildren.map(cloneBlockWithNewIds)
      : undefined,
  };
}

function updateBlockInTree(
  blocks: ScriptBlock[],
  targetId: string,
  updater: (b: ScriptBlock) => ScriptBlock
): ScriptBlock[] {
  return blocks.map((b) => {
    const next = b.id === targetId ? updater(b) : b;
    return {
      ...next,
      children: next.children ? updateBlockInTree(next.children, targetId, updater) : undefined,
      elseChildren: next.elseChildren
        ? updateBlockInTree(next.elseChildren, targetId, updater)
        : undefined,
    };
  });
}

function splitSubstackFromTree(
  blocks: ScriptBlock[],
  targetId: string
): { remaining: ScriptBlock[]; extracted: ScriptBlock[] } {
  const idx = blocks.findIndex((b) => b.id === targetId);
  if (idx !== -1) {
    return {
      remaining: blocks.slice(0, idx),
      extracted: blocks.slice(idx),
    };
  }
  let found: ScriptBlock[] = [];
  const next = blocks.map((b) => {
    let children = b.children;
    let elseChildren = b.elseChildren;
    if (children && found.length === 0) {
      const res = splitSubstackFromTree(children, targetId);
      if (res.extracted.length > 0) {
        children = res.remaining;
        found = res.extracted;
      }
    }
    if (elseChildren && found.length === 0) {
      const res = splitSubstackFromTree(elseChildren, targetId);
      if (res.extracted.length > 0) {
        elseChildren = res.remaining;
        found = res.extracted;
      }
    }
    return { ...b, children, elseChildren };
  });
  return { remaining: next, extracted: found };
}

function removeSingleBlockFromTree(blocks: ScriptBlock[], targetId: string): ScriptBlock[] {
  return blocks
    .filter((b) => b.id !== targetId)
    .map((b) => ({
      ...b,
      children: b.children ? removeSingleBlockFromTree(b.children, targetId) : undefined,
      elseChildren: b.elseChildren
        ? removeSingleBlockFromTree(b.elseChildren, targetId)
        : undefined,
    }));
}

function findBlockInTree(blocks: ScriptBlock[], targetId: string): ScriptBlock | null {
  for (const b of blocks) {
    if (b.id === targetId) return b;
    if (b.children) {
      const found = findBlockInTree(b.children, targetId);
      if (found) return found;
    }
    if (b.elseChildren) {
      const found = findBlockInTree(b.elseChildren, targetId);
      if (found) return found;
    }
  }
  return null;
}

function estimateBlockTreeHeight(blocks: ScriptBlock[]): number {
  let h = 0;
  for (const b of blocks) {
    h += 42;
    if (isCBlockType(b.type)) {
      h += Math.max(30, estimateBlockTreeHeight(b.children ?? []));
      if (b.type === 'if-else') {
        h += 28 + Math.max(30, estimateBlockTreeHeight(b.elseChildren ?? []));
      }
      h += 22;
    }
  }
  return h;
}

function estimateStackHeight(stack: ScriptEventStack): number {
  return (stack.detached ? 14 : 48) + estimateBlockTreeHeight(stack.blocks);
}

function insertBlocksAt(
  blocks: ScriptBlock[],
  parentBlockId: string | undefined,
  branch: 'children' | 'elseChildren' | undefined,
  index: number,
  toInsert: ScriptBlock[]
): ScriptBlock[] {
  if (!parentBlockId) {
    const clamped = Math.max(0, Math.min(blocks.length, index));
    const copy = [...blocks];
    copy.splice(clamped, 0, ...toInsert);
    return copy;
  }
  return blocks.map((b) => {
    if (b.id === parentBlockId) {
      if (branch === 'elseChildren') {
        const arr = [...(b.elseChildren ?? [])];
        const clamped = Math.max(0, Math.min(arr.length, index));
        arr.splice(clamped, 0, ...toInsert);
        return { ...b, elseChildren: arr };
      }
      const arr = [...(b.children ?? [])];
      const clamped = Math.max(0, Math.min(arr.length, index));
      arr.splice(clamped, 0, ...toInsert);
      return { ...b, children: arr };
    }
    return {
      ...b,
      children: b.children
        ? insertBlocksAt(b.children, parentBlockId, branch, index, toInsert)
        : undefined,
      elseChildren: b.elseChildren
        ? insertBlocksAt(b.elseChildren, parentBlockId, branch, index, toInsert)
        : undefined,
    };
  });
}

function collectLocalVarNames(scripts: ObjectScript[]): string[] {
  const names = new Set<string>(['mi_variable']);
  const walkBlocks = (blocks: ScriptBlock[]) => {
    for (const b of blocks) {
      if (b.varName?.trim()) names.add(b.varName.trim());
      if (b.indexVarName?.trim()) names.add(b.indexVarName.trim());
      if (b.children) walkBlocks(b.children);
      if (b.elseChildren) walkBlocks(b.elseChildren);
    }
  };
  for (const s of scripts) {
    for (const ev of s.events) walkBlocks(ev.blocks);
  }
  return Array.from(names);
}

function getBaseSlotExpr(block: ScriptBlock, slotKey: string): ScriptExpr | undefined {
  if (slotKey === 'expr') return block.expr;
  if (slotKey === 'condition') return block.condition;
  if (slotKey === 'count') return block.count;
  if (slotKey === 'fromExpr') return block.fromExpr;
  if (slotKey === 'toExpr') return block.toExpr;
  if (slotKey.startsWith('arg:')) return block.args?.[slotKey.slice(4)];
  return undefined;
}

function setBaseSlotExpr(block: ScriptBlock, slotKey: string, expr: ScriptExpr): ScriptBlock {
  const cloned = cloneScriptExpr(expr);
  if (slotKey === 'expr') return { ...block, expr: cloned };
  if (slotKey === 'condition') return { ...block, condition: cloned };
  if (slotKey === 'count') return { ...block, count: cloned };
  if (slotKey === 'fromExpr') return { ...block, fromExpr: cloned };
  if (slotKey === 'toExpr') return { ...block, toExpr: cloned };
  if (slotKey.startsWith('arg:')) {
    const key = slotKey.slice(4);
    return { ...block, args: { ...(block.args ?? {}), [key]: cloned } };
  }
  return block;
}

function setExprInNested(root: ScriptExpr, segments: string[], nextExpr: ScriptExpr): ScriptExpr {
  if (segments.length === 0) return cloneScriptExpr(nextExpr);
  const [head, ...rest] = segments;
  if (head === 'left' && 'left' in root) {
    return { ...root, left: setExprInNested(root.left, rest, nextExpr) };
  }
  if (head === 'right' && 'right' in root) {
    return { ...root, right: setExprInNested(root.right, rest, nextExpr) };
  }
  if (head === 'arg' && 'arg' in root) {
    return { ...root, arg: setExprInNested(root.arg, rest, nextExpr) };
  }
  if (head === 'min' && 'min' in root) {
    return { ...root, min: setExprInNested(root.min, rest, nextExpr) };
  }
  if (head === 'max' && 'max' in root) {
    return { ...root, max: setExprInNested(root.max, rest, nextExpr) };
  }
  if (head === 'row' && 'row' in root) {
    return { ...root, row: setExprInNested(root.row, rest, nextExpr) };
  }
  return root;
}

function setExprAtPath(block: ScriptBlock, path: string, nextExpr: ScriptExpr): ScriptBlock {
  const parts = path.split('.');
  const slotKey = parts[0];
  if (parts.length === 1) {
    return setBaseSlotExpr(block, slotKey, nextExpr);
  }
  const base = getBaseSlotExpr(block, slotKey);
  if (!base) return block;
  const updated = setExprInNested(base, parts.slice(1), nextExpr);
  return setBaseSlotExpr(block, slotKey, updated);
}

function getBlockVisualPalette(block: ScriptBlock): {
  bg: string;
  border: string;
} {
  switch (block.type) {
    case 'create-local-var':
    case 'set-local-var':
      return { bg: '#FF8C1A', border: '#DB6E00' };
    case 'set-local-attr':
    case 'add-local-attr':
      return { bg: '#EC4899', border: '#BE185D' };
    case 'play-anim':
    case 'stop-anim':
    case 'play-audio':
    case 'stop-audio':
      return { bg: '#9966FF', border: '#774DCB' };
    case 'run-command': {
      const cmd = block.command;
      if (cmd === 'set-game-var' || cmd === 'add-game-var' || cmd === 'set-table-cell') {
        return { bg: '#FF8C1A', border: '#DB6E00' };
      }
      if (cmd === 'broadcast') {
        return { bg: '#FFBF00', border: '#CC9900' };
      }
      return { bg: '#4C97FF', border: '#3373CC' };
    }
    case 'set-attribute':
    case 'add-attribute':
    case 'tween-attribute':
      return SCOPE_COLORS[block.scope ?? 'self'];
    case 'wait-seconds':
    case 'wait-until':
    case 'loop-forever':
    case 'loop-until':
    case 'loop-times':
    case 'loop-for-range':
    case 'loop-for-each':
    case 'random-chance':
    case 'if-else':
    case 'break':
    case 'continue':
      return { bg: '#FFAB19', border: '#CF8B17' };
    case 'exit-script':
      return { bg: '#FF4D4D', border: '#C92A2A' };
    default:
      return { bg: '#59C059', border: '#389438' };
  }
}

function isCBlockType(type: ScriptBlockType): boolean {
  return (
    type === 'if-else' ||
    type === 'loop-forever' ||
    type === 'loop-until' ||
    type === 'loop-times' ||
    type === 'loop-for-range' ||
    type === 'loop-for-each' ||
    type === 'random-chance'
  );
}

function isCapBlockType(type: ScriptBlockType): boolean {
  return type === 'exit-script' || type === 'break' || type === 'continue' || type === 'loop-forever';
}

function isBooleanExpr(expr: ScriptExpr): boolean {
  return (
    expr.kind === 'boolean' ||
    expr.kind === 'compare' ||
    expr.kind === 'logic' ||
    expr.kind === 'not' ||
    expr.kind === 'touching' ||
    expr.kind === 'touching-team' ||
    expr.kind === 'key-down' ||
    expr.kind === 'has-component' ||
    expr.kind === 'is-moving' ||
    expr.kind === 'is-grounded' ||
    expr.kind === 'is-jumping' ||
    expr.kind === 'is-falling'
  );
}

function getExprColors(expr: ScriptExpr): { bg: string; border: string } {
  switch (expr.kind) {
    case 'local-var':
    case 'game-var':
      return { bg: '#FF8C1A', border: '#DB6E00' };
    case 'local-attr':
      return { bg: '#EC4899', border: '#BE185D' };
    case 'table-cell':
    case 'table-rows':
      return { bg: '#EA580C', border: '#C2410C' };
    case 'attr':
      return SCOPE_COLORS[expr.scope];
    case 'has-component':
    case 'touching':
    case 'touching-team':
    case 'key-down':
    case 'self-coord':
    case 'distance-to':
    case 'is-moving':
    case 'is-grounded':
    case 'is-jumping':
    case 'is-falling':
      return { bg: '#5CB1D6', border: '#2E8EB8' };
    case 'math':
    case 'math-fn':
    case 'random':
    case 'compare':
    case 'logic':
    case 'not':
    case 'join-text':
    case 'boolean':
      return { bg: '#59C059', border: '#389438' };
    default:
      return { bg: '#FFFFFF', border: '#CBD5E1' };
  }
}

type SnapTarget =
  | {
      kind: 'insert';
      stackId: string;
      parentBlockId?: string;
      branch?: 'children' | 'elseChildren';
      index: number;
    }
  | {
      kind: 'hat-attach';
      stackId: string;
    }
  | {
      kind: 'expr-slot';
      stackId: string;
      blockId: string;
      exprPath: string;
      isHex: boolean;
    };

type DragPayload =
  | {
      kind: 'palette-hat';
      trigger: ScriptTriggerType;
      triggerParam?: string;
      label: string;
      grabOffsetX: number;
      grabOffsetY: number;
      dragWidth?: number;
      dragHeight?: number;
    }
  | {
      kind: 'palette-block';
      block: ScriptBlock;
      grabOffsetX: number;
      grabOffsetY: number;
      dragWidth?: number;
      dragHeight?: number;
    }
  | {
      kind: 'palette-expr';
      expr: ScriptExpr;
      grabOffsetX: number;
      grabOffsetY: number;
      dragWidth?: number;
      dragHeight?: number;
    }
  | {
      kind: 'canvas-hat';
      stackId: string;
      stack: ScriptEventStack;
      grabOffsetX: number;
      grabOffsetY: number;
      dragWidth?: number;
      dragHeight?: number;
    }
  | {
      kind: 'canvas-substack';
      sourceStackId: string;
      blocks: ScriptBlock[];
      grabOffsetX: number;
      grabOffsetY: number;
      dragWidth?: number;
      dragHeight?: number;
    }
  | {
      kind: 'canvas-expr';
      sourceStackId: string;
      sourceBlockId: string;
      sourceExprPath: string;
      wasHex: boolean;
      expr: ScriptExpr;
      grabOffsetX: number;
      grabOffsetY: number;
      dragWidth?: number;
      dragHeight?: number;
    };

export function ScriptEditorModal({
  isOpen,
  ownerLabel,
  ownerContext = 'object',
  ownerObjectType,
  ownerHasTouchable = false,
  ownerHasInteraction = false,
  ownerLocalAttributes = [],
  ownerClips = [],
  teams = [],
  scripts,
  initialScriptId,
  initialShowBackpack = false,
  variables = [],
  variableTables = [],
  universalAssets = [],
  onChangeScripts,
  onClose,
}: ScriptEditorModalProps) {
  const audioAssets = useMemo(
    () => universalAssets.filter((a) => a.kind === 'audio'),
    [universalAssets]
  );

  const objectAssets = useMemo(
    () => universalAssets.filter((a) => a.kind === 'object'),
    [universalAssets]
  );

  const playerClips = useMemo(() => {
    const playerObj =
      universalAssets.find(
        (a) => a.kind === 'object' && a.characterConfig?.controlMode === 'player'
      ) ?? universalAssets.find((a) => a.kind === 'object' && a.objectType === 'character');
    const clips = playerObj?.animations?.clips ?? [];
    return clips.length > 0 ? clips : ownerClips;
  }, [universalAssets, ownerClips]);
  const [draftScripts, setDraftScripts] = useState<ObjectScript[]>(() =>
    normalizeObjectScripts(scripts)
  );
  const [activeScriptId, setActiveScriptId] = useState<string | null>(null);
  const draftScriptsRef = useRef<ObjectScript[]>(draftScripts);
  const activeScriptIdRef = useRef<string | null>(activeScriptId);
  draftScriptsRef.current = draftScripts;
  activeScriptIdRef.current = activeScriptId;

  const [activeCategory, setActiveCategory] = useState<ScratchCategory>('events');
  const [isPaletteOpen, setIsPaletteOpen] = useState(true);
  const [paletteSearch, setPaletteSearch] = useState('');
  const [editingScriptId, setEditingScriptId] = useState<string | null>(null);
  const [editingScriptName, setEditingScriptName] = useState('');
  const [showBackpack, setShowBackpack] = useState(Boolean(initialShowBackpack));
  const [backpackEntries, setBackpackEntries] = useState<ScriptBackpackEntry[]>(() =>
    loadScriptBackpack()
  );
  const [backpackNotice, setBackpackNotice] = useState<string | null>(null);
  const [baselineScriptsJson, setBaselineScriptsJson] = useState<string>(() =>
    JSON.stringify(normalizeObjectScripts(scripts))
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [zoom, setZoom] = useState(1);

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    stackId: string;
    blockId?: string;
  } | null>(null);

  const [openDropdown, setOpenDropdown] = useState<{
    left: number;
    top: number;
    accentColor: string;
    value: string;
    options: { value: string; label: string }[];
    onSelect: (val: string) => void;
  } | null>(null);

  const [dragState, setDragState] = useState<{
    payload: DragPayload;
    clientX: number;
    clientY: number;
    snap: SnapTarget | null;
    overTrash: boolean;
  } | null>(null);

  const dragCandidateRef = useRef<{
    payload: DragPayload;
    startX: number;
    startY: number;
    started: boolean;
    onQuickClick?: () => void;
  } | null>(null);

  const panStateRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const toolboxRef = useRef<HTMLDivElement | null>(null);

  const historyRef = useRef<ObjectScript[][]>([]);
  const historyIdxRef = useRef<number>(0);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(draftScripts) !== baselineScriptsJson,
    [draftScripts, baselineScriptsJson]
  );

  const handleSaveScripts = useCallback(() => {
    const normalized = normalizeObjectScripts(draftScriptsRef.current);
    onChangeScripts(normalized);
    setBaselineScriptsJson(JSON.stringify(normalized));
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1600);
  }, [onChangeScripts]);

  const handleAttemptClose = useCallback(() => {
    if (JSON.stringify(draftScriptsRef.current) !== baselineScriptsJson) {
      setShowUnsavedPrompt(true);
    } else {
      onClose();
    }
  }, [baselineScriptsJson, onClose]);

  const commitScripts = useCallback((next: ObjectScript[]) => {
    const normalized = normalizeObjectScripts(next);
    draftScriptsRef.current = normalized;
    setDraftScripts(normalized);

    const nextHistory = historyRef.current.slice(0, historyIdxRef.current + 1);
    nextHistory.push(normalized);
    if (nextHistory.length > 35) nextHistory.shift();
    historyRef.current = nextHistory;
    historyIdxRef.current = nextHistory.length - 1;
    setCanUndo(historyIdxRef.current > 0);
    setCanRedo(false);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const list = normalizeObjectScripts(scripts);
    draftScriptsRef.current = list;
    setDraftScripts(list);
    setBaselineScriptsJson(JSON.stringify(list));
    setSavedNotice(false);
    setShowUnsavedPrompt(false);
    const preferred =
      (initialScriptId && list.find((s) => s.id === initialScriptId)?.id) ||
      list[0]?.id ||
      null;
    activeScriptIdRef.current = preferred;
    setActiveScriptId(preferred);
    setActiveCategory('events');
    setIsPaletteOpen(true);
    setPaletteSearch('');
    setEditingScriptId(null);
    setEditingScriptName('');
    setShowBackpack(Boolean(initialShowBackpack));
    setBackpackEntries(loadScriptBackpack());
    setBackpackNotice(null);
    setIsPanning(false);
    panStateRef.current = null;
    setZoom(1);
    setContextMenu(null);
    setOpenDropdown(null);
    setDragState(null);
    dragCandidateRef.current = null;
    historyRef.current = [normalizeObjectScripts(list)];
    historyIdxRef.current = 0;
    setCanUndo(false);
    setCanRedo(false);
  }, [isOpen, initialScriptId, initialShowBackpack]);

  const handleUndo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    const snap = normalizeObjectScripts(historyRef.current[historyIdxRef.current]);
    draftScriptsRef.current = snap;
    setDraftScripts(snap);
    setCanUndo(historyIdxRef.current > 0);
    setCanRedo(historyIdxRef.current < historyRef.current.length - 1);
  }, []);

  const handleRedo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const snap = normalizeObjectScripts(historyRef.current[historyIdxRef.current]);
    draftScriptsRef.current = snap;
    setDraftScripts(snap);
    setCanUndo(historyIdxRef.current > 0);
    setCanRedo(historyIdxRef.current < historyRef.current.length - 1);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showUnsavedPrompt) setShowUnsavedPrompt(false);
        else if (openDropdown) setOpenDropdown(null);
        else if (contextMenu) setContextMenu(null);
        else if (showBackpack) setShowBackpack(false);
        else handleAttemptClose();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveScripts();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    showUnsavedPrompt,
    contextMenu,
    openDropdown,
    showBackpack,
    handleAttemptClose,
    handleSaveScripts,
    handleUndo,
    handleRedo,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePanMove = (e: PointerEvent) => {
      const pan = panStateRef.current;
      const el = canvasRef.current;
      if (!pan || !el) return;
      el.scrollLeft = pan.scrollLeft - (e.clientX - pan.startX);
      el.scrollTop = pan.scrollTop - (e.clientY - pan.startY);
    };
    const handlePanEnd = () => {
      if (!panStateRef.current) return;
      panStateRef.current = null;
      setIsPanning(false);
    };
    window.addEventListener('pointermove', handlePanMove);
    window.addEventListener('pointerup', handlePanEnd);
    window.addEventListener('pointercancel', handlePanEnd);
    return () => {
      window.removeEventListener('pointermove', handlePanMove);
      window.removeEventListener('pointerup', handlePanEnd);
      window.removeEventListener('pointercancel', handlePanEnd);
    };
  }, [isOpen]);

  const activeScript = useMemo(
    () => draftScripts.find((s) => s.id === activeScriptId) ?? draftScripts[0] ?? null,
    [draftScripts, activeScriptId]
  );

  const localVarSuggestions = useMemo(
    () => collectLocalVarNames(draftScripts),
    [draftScripts]
  );

  const updateActiveScript = useCallback(
    (updater: (s: ObjectScript) => ObjectScript) => {
      const prev = draftScriptsRef.current;
      const currentId = activeScriptIdRef.current;
      const target = prev.find((s) => s.id === currentId) ?? prev[0];
      if (!target) {
        const created = updater(createObjectScript('Script 1', true));
        const next = normalizeObjectScripts([...prev, created]);
        draftScriptsRef.current = next;
        activeScriptIdRef.current = created.id;
        setDraftScripts(next);
        setActiveScriptId(created.id);
        onChangeScripts(next);
        const nextHistory = historyRef.current.slice(0, historyIdxRef.current + 1);
        nextHistory.push(next);
        if (nextHistory.length > 35) nextHistory.shift();
        historyRef.current = nextHistory;
        historyIdxRef.current = nextHistory.length - 1;
        setCanUndo(historyIdxRef.current > 0);
        setCanRedo(false);
        return;
      }
      const now = new Date().toISOString();
      const next = normalizeObjectScripts(
        prev.map((s) => (s.id === target.id ? { ...updater(s), updatedAt: now } : s))
      );
      draftScriptsRef.current = next;
      setDraftScripts(next);
      onChangeScripts(next);

      const nextHistory = historyRef.current.slice(0, historyIdxRef.current + 1);
      nextHistory.push(next);
      if (nextHistory.length > 35) nextHistory.shift();
      historyRef.current = nextHistory;
      historyIdxRef.current = nextHistory.length - 1;
      setCanUndo(historyIdxRef.current > 0);
      setCanRedo(false);
    },
    [onChangeScripts]
  );

  const clientToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const el = canvasRef.current;
      if (!el) return { x: 60, y: 60 };
      const rect = el.getBoundingClientRect();
      const x = (clientX - rect.left + el.scrollLeft) / zoom;
      const y = (clientY - rect.top + el.scrollTop) / zoom;
      return { x: Math.max(16, Math.round(x)), y: Math.max(16, Math.round(y)) };
    },
    [zoom]
  );

  const computeSnapTarget = useCallback(
    (payload: DragPayload, clientX: number, clientY: number): SnapTarget | null => {
      const toolboxRect = toolboxRef.current?.getBoundingClientRect();
      if (toolboxRect && clientX <= toolboxRect.right) {
        return null;
      }

      if (payload.kind === 'palette-expr' || payload.kind === 'canvas-expr') {
        const slots = Array.from(document.querySelectorAll<HTMLElement>('[data-expr-drop="1"]'));
        const dragW = payload.dragWidth ?? 60;
        const dragH = payload.dragHeight ?? 24;
        const ghostLeft = clientX - payload.grabOffsetX;
        const ghostTop = clientY - payload.grabOffsetY;
        const ghostRight = ghostLeft + dragW;
        const ghostBottom = ghostTop + dragH;
        const ghostCenterX = (ghostLeft + ghostRight) / 2;
        const ghostCenterY = (ghostTop + ghostBottom) / 2;
        const draggedIsBool = isBooleanExpr(payload.expr);

        const candidates: {
          snap: SnapTarget;
          hasNested: boolean;
          area: number;
          dist: number;
        }[] = [];

        for (const el of slots) {
          if (
            payload.kind === 'canvas-expr' &&
            el.dataset.stackId === payload.sourceStackId &&
            el.dataset.blockId === payload.sourceBlockId &&
            (el.dataset.exprPath === payload.sourceExprPath ||
              el.dataset.exprPath?.startsWith(`${payload.sourceExprPath}.`))
          ) {
            continue;
          }
          const hasNested = el.querySelector('[data-expr-drop="1"]') !== null;
          const slotIsHex = el.dataset.isHex === '1';
          if (!draggedIsBool && slotIsHex && hasNested) {
            continue;
          }

          const r = el.getBoundingClientRect();
          const pad = hasNested ? 8 : 18;
          const pointerInside =
            clientX >= r.left - pad &&
            clientX <= r.right + pad &&
            clientY >= r.top - pad &&
            clientY <= r.bottom + pad;
          const centerInside =
            ghostCenterX >= r.left - pad &&
            ghostCenterX <= r.right + pad &&
            ghostCenterY >= r.top - pad &&
            ghostCenterY <= r.bottom + pad;
          const rectOverlaps =
            !hasNested &&
            ghostRight >= r.left - 8 &&
            ghostLeft <= r.right + 8 &&
            ghostBottom >= r.top - 8 &&
            ghostTop <= r.bottom + 8;

          if (!pointerInside && !centerInside && !rectOverlaps) continue;

          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const dist = Math.min(
            Math.hypot(clientX - cx, clientY - cy),
            Math.hypot(ghostCenterX - cx, ghostCenterY - cy)
          );
          candidates.push({
            snap: {
              kind: 'expr-slot',
              stackId: el.dataset.stackId || '',
              blockId: el.dataset.blockId || '',
              exprPath: el.dataset.exprPath || 'expr',
              isHex: slotIsHex,
            },
            hasNested,
            area: r.width * r.height,
            dist,
          });
        }

        if (candidates.length === 0) return null;
        candidates.sort((a, b) => {
          if (a.hasNested !== b.hasNested) return a.hasNested ? 1 : -1;
          if (Math.abs(a.area - b.area) > 40) return a.area - b.area;
          return a.dist - b.dist;
        });
        return candidates[0].snap;
      }

      if (payload.kind === 'palette-hat' || payload.kind === 'canvas-hat') {
        const hatTargets = Array.from(
          document.querySelectorAll<HTMLElement>('[data-hat-attach="1"]')
        );
        let best: SnapTarget | null = null;
        let bestDist = 52;
        for (const el of hatTargets) {
          const stackId = el.dataset.stackId || '';
          if (payload.kind === 'canvas-hat' && stackId === payload.stackId) continue;
          const r = el.getBoundingClientRect();
          const dx = Math.max(0, r.left - clientX, clientX - r.right);
          const dy = Math.abs(clientY - r.top);
          const dist = Math.hypot(dx * 0.5, dy);
          if (dist < bestDist && clientX >= r.left - 60 && clientX <= r.right + 80) {
            bestDist = dist;
            best = { kind: 'hat-attach', stackId };
          }
        }
        return best;
      }

      if (payload.kind === 'palette-block' || payload.kind === 'canvas-substack') {
        const draggedIds = new Set<string>();
        if (payload.kind === 'canvas-substack') {
          const collectIds = (list: ScriptBlock[]) => {
            for (const b of list) {
              draggedIds.add(b.id);
              if (b.children) collectIds(b.children);
              if (b.elseChildren) collectIds(b.elseChildren);
            }
          };
          collectIds(payload.blocks);
        }

        const ghostLeft = clientX - payload.grabOffsetX;
        const ghostRight = ghostLeft + (payload.dragWidth ?? 160);
        const ghostTop = clientY - payload.grabOffsetY;
        const zones = Array.from(document.querySelectorAll<HTMLElement>('[data-snap-zone="1"]'));
        let best: SnapTarget | null = null;
        let bestDist = 48;
        for (const el of zones) {
          const parentBlockId = el.dataset.parentBlockId || undefined;
          if (parentBlockId && draggedIds.has(parentBlockId)) continue;
          const ownerBlockId = el.dataset.ownerBlockId || undefined;
          if (ownerBlockId && draggedIds.has(ownerBlockId)) continue;

          const r = el.getBoundingClientRect();
          const horizOk =
            (clientX >= r.left - 64 && clientX <= r.right + 140) ||
            (ghostRight >= r.left - 48 && ghostLeft <= r.right + 140);
          if (!horizOk) continue;
          const dy = Math.min(
            Math.abs(clientY - (r.top + r.height / 2)),
            Math.abs(ghostTop - (r.top + r.height / 2))
          );
          if (dy < bestDist) {
            bestDist = dy;
            best = {
              kind: 'insert',
              stackId: el.dataset.stackId || '',
              parentBlockId,
              branch:
                el.dataset.branch === 'elseChildren'
                  ? 'elseChildren'
                  : el.dataset.branch === 'children'
                  ? 'children'
                  : undefined,
              index: Number(el.dataset.insertIndex ?? 0),
            };
          }
        }
        return best;
      }

      return null;
    },
    []
  );

  const executeDrop = useCallback(
    (
      payload: DragPayload,
      clientX: number,
      clientY: number,
      snap: SnapTarget | null,
      overTrash: boolean
    ) => {
      if (overTrash) {
        if (payload.kind === 'canvas-hat') {
          updateActiveScript((s) => ({
            ...s,
            events: s.events.filter((ev) => ev.id !== payload.stackId),
          }));
        } else if (payload.kind === 'canvas-substack') {
          const firstId = payload.blocks[0]?.id;
          if (!firstId) return;
          updateActiveScript((s) => ({
            ...s,
            events: s.events
              .map((ev) =>
                ev.id === payload.sourceStackId
                  ? { ...ev, blocks: splitSubstackFromTree(ev.blocks, firstId).remaining }
                  : ev
              )
              .filter((ev) => !(ev.detached && ev.blocks.length === 0)),
          }));
        } else if (payload.kind === 'canvas-expr') {
          const fallbackExpr: ScriptExpr = payload.wasHex
            ? { kind: 'boolean', value: true }
            : { kind: 'number', value: 0 };
          updateActiveScript((s) => ({
            ...s,
            events: s.events.map((ev) =>
              ev.id === payload.sourceStackId
                ? {
                    ...ev,
                    blocks: updateBlockInTree(ev.blocks, payload.sourceBlockId, (b) =>
                      setExprAtPath(b, payload.sourceExprPath, fallbackExpr)
                    ),
                  }
                : ev
            ),
          }));
        }
        return;
      }

      const canvasRect = canvasRef.current?.getBoundingClientRect();
      const insideCanvas =
        canvasRect &&
        clientX >= canvasRect.left &&
        clientX <= canvasRect.right &&
        clientY >= canvasRect.top &&
        clientY <= canvasRect.bottom;

      if (payload.kind === 'palette-hat') {
        if (snap && snap.kind === 'hat-attach') {
          updateActiveScript((s) => ({
            ...s,
            events: s.events.map((ev) =>
              ev.id === snap.stackId
                ? {
                    ...ev,
                    detached: false,
                    trigger: payload.trigger,
                    triggerParam: payload.triggerParam,
                  }
                : ev
            ),
          }));
          return;
        }
        if (!insideCanvas) return;
        const pos = clientToCanvas(
          clientX - payload.grabOffsetX,
          clientY - payload.grabOffsetY
        );
        const newStack = createScriptEventStack(payload.trigger, payload.triggerParam);
        newStack.x = pos.x;
        newStack.y = pos.y;
        updateActiveScript((s) => ({ ...s, events: [...s.events, newStack] }));
        return;
      }

      if (payload.kind === 'canvas-hat') {
        if (snap && snap.kind === 'hat-attach') {
          updateActiveScript((s) => {
            const dragged = s.events.find((ev) => ev.id === payload.stackId);
            if (!dragged) return s;
            if (dragged.blocks.length === 0) {
              return {
                ...s,
                events: s.events
                  .filter((ev) => ev.id !== dragged.id)
                  .map((ev) =>
                    ev.id === snap.stackId
                      ? {
                          ...ev,
                          detached: false,
                          trigger: dragged.trigger,
                          triggerParam: dragged.triggerParam,
                        }
                      : ev
                  ),
              };
            }
            const pos = clientToCanvas(
              clientX - payload.grabOffsetX,
              clientY - payload.grabOffsetY
            );
            return {
              ...s,
              events: s.events.map((ev) =>
                ev.id === payload.stackId ? { ...ev, x: pos.x, y: pos.y } : ev
              ),
            };
          });
          return;
        }
        if (!insideCanvas) return;
        const pos = clientToCanvas(
          clientX - payload.grabOffsetX,
          clientY - payload.grabOffsetY
        );
        updateActiveScript((s) => ({
          ...s,
          events: s.events.map((ev) =>
            ev.id === payload.stackId ? { ...ev, x: pos.x, y: pos.y } : ev
          ),
        }));
        return;
      }

      if (payload.kind === 'palette-block') {
        const fresh = cloneBlockWithNewIds(payload.block);
        if (snap && snap.kind === 'insert') {
          updateActiveScript((s) => ({
            ...s,
            events: s.events.map((ev) =>
              ev.id === snap.stackId
                ? {
                    ...ev,
                    blocks: insertBlocksAt(
                      ev.blocks,
                      snap.parentBlockId,
                      snap.branch,
                      snap.index,
                      [fresh]
                    ),
                  }
                : ev
            ),
          }));
          return;
        }
        if (!insideCanvas) return;
        const pos = clientToCanvas(
          clientX - payload.grabOffsetX,
          clientY - payload.grabOffsetY
        );
        const detachedStack: ScriptEventStack = {
          id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          trigger: 'on-object-create',
          blocks: [fresh],
          x: pos.x,
          y: pos.y,
          detached: true,
        };
        updateActiveScript((s) => ({ ...s, events: [...s.events, detachedStack] }));
        return;
      }

      if (payload.kind === 'canvas-substack') {
        const firstId = payload.blocks[0]?.id;
        if (!firstId) return;

        if (snap && snap.kind === 'insert') {
          updateActiveScript((s) => {
            const sourceEv = s.events.find((ev) => ev.id === payload.sourceStackId);
            if (!sourceEv) return s;
            const { remaining, extracted } = splitSubstackFromTree(sourceEv.blocks, firstId);
            if (extracted.length === 0) return s;

            let nextEvents = s.events.map((ev) =>
              ev.id === payload.sourceStackId ? { ...ev, blocks: remaining } : ev
            );
            nextEvents = nextEvents.map((ev) =>
              ev.id === snap.stackId
                ? {
                    ...ev,
                    blocks: insertBlocksAt(
                      ev.blocks,
                      snap.parentBlockId,
                      snap.branch,
                      snap.index,
                      extracted
                    ),
                  }
                : ev
            );
            nextEvents = nextEvents.filter((ev) => !(ev.detached && ev.blocks.length === 0));
            return { ...s, events: nextEvents };
          });
          return;
        }

        if (!insideCanvas) return;
        const pos = clientToCanvas(
          clientX - payload.grabOffsetX,
          clientY - payload.grabOffsetY
        );
        updateActiveScript((s) => {
          const sourceEv = s.events.find((ev) => ev.id === payload.sourceStackId);
          if (!sourceEv) return s;
          if (sourceEv.detached && sourceEv.blocks[0]?.id === firstId) {
            return {
              ...s,
              events: s.events.map((ev) =>
                ev.id === sourceEv.id ? { ...ev, x: pos.x, y: pos.y } : ev
              ),
            };
          }
          const { remaining, extracted } = splitSubstackFromTree(sourceEv.blocks, firstId);
          if (extracted.length === 0) return s;
          const detachedStack: ScriptEventStack = {
            id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            trigger: 'on-object-create',
            blocks: extracted,
            x: pos.x,
            y: pos.y,
            detached: true,
          };
          const nextEvents = s.events
            .map((ev) => (ev.id === sourceEv.id ? { ...ev, blocks: remaining } : ev))
            .filter((ev) => !(ev.detached && ev.blocks.length === 0));
          return { ...s, events: [...nextEvents, detachedStack] };
        });
        return;
      }

      if (payload.kind === 'palette-expr') {
        if (snap && snap.kind === 'expr-slot') {
          const cloned = cloneScriptExpr(payload.expr);
          updateActiveScript((s) => ({
            ...s,
            events: s.events.map((ev) =>
              ev.id === snap.stackId
                ? {
                    ...ev,
                    blocks: updateBlockInTree(ev.blocks, snap.blockId, (b) =>
                      setExprAtPath(b, snap.exprPath, cloned)
                    ),
                  }
                : ev
            ),
          }));
        }
        return;
      }

      if (payload.kind === 'canvas-expr') {
        const fallbackExpr: ScriptExpr = payload.wasHex
          ? { kind: 'boolean', value: true }
          : { kind: 'number', value: 0 };

        updateActiveScript((s) => {
          let nextEvents = s.events.map((ev) =>
            ev.id === payload.sourceStackId
              ? {
                  ...ev,
                  blocks: updateBlockInTree(ev.blocks, payload.sourceBlockId, (b) =>
                    setExprAtPath(b, payload.sourceExprPath, fallbackExpr)
                  ),
                }
              : ev
          );
          if (snap && snap.kind === 'expr-slot') {
            const cloned = cloneScriptExpr(payload.expr);
            nextEvents = nextEvents.map((ev) =>
              ev.id === snap.stackId
                ? {
                    ...ev,
                    blocks: updateBlockInTree(ev.blocks, snap.blockId, (b) =>
                      setExprAtPath(b, snap.exprPath, cloned)
                    ),
                  }
                : ev
            );
          }
          return { ...s, events: nextEvents };
        });
      }
    },
    [clientToCanvas, updateActiveScript]
  );

  // Document-level pointer listeners for smooth desktop + touch dragging
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerMove = (e: PointerEvent) => {
      const cand = dragCandidateRef.current;
      if (!cand) return;

      if (!cand.started) {
        const dist = Math.hypot(e.clientX - cand.startX, e.clientY - cand.startY);
        if (dist < 3) return;
        cand.started = true;
      }

      const toolboxRect = toolboxRef.current?.getBoundingClientRect();
      const overTrash =
        Boolean(toolboxRect && e.clientX <= toolboxRect.right) &&
        (cand.payload.kind === 'canvas-hat' ||
          cand.payload.kind === 'canvas-substack' ||
          cand.payload.kind === 'canvas-expr');

      const snap = computeSnapTarget(cand.payload, e.clientX, e.clientY);
      setDragState({
        payload: cand.payload,
        clientX: e.clientX,
        clientY: e.clientY,
        snap,
        overTrash,
      });
    };

    const handlePointerUp = (e: PointerEvent) => {
      const cand = dragCandidateRef.current;
      dragCandidateRef.current = null;
      if (!cand) return;

      if (!cand.started) {
        setDragState(null);
        cand.onQuickClick?.();
        return;
      }

      const toolboxRect = toolboxRef.current?.getBoundingClientRect();
      const overTrash =
        Boolean(toolboxRect && e.clientX <= toolboxRect.right) &&
        (cand.payload.kind === 'canvas-hat' ||
          cand.payload.kind === 'canvas-substack' ||
          cand.payload.kind === 'canvas-expr');

      const snap = computeSnapTarget(cand.payload, e.clientX, e.clientY);
      executeDrop(cand.payload, e.clientX, e.clientY, snap, overTrash);
      setDragState(null);
    };

    const handlePointerCancel = () => {
      dragCandidateRef.current = null;
      setDragState(null);
    };

    document.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('pointerup', handlePointerUp);
    document.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [isOpen, computeSnapTarget, executeDrop]);

  const beginPointerDrag = (
    e: React.PointerEvent,
    payload: DragPayload,
    onQuickClick?: () => void
  ) => {
    if (e.button !== 0) return;
    const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'option' || tag === 'textarea' || tag === 'button') {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setContextMenu(null);
    setOpenDropdown(null);
    dragCandidateRef.current = {
      payload: {
        ...payload,
        dragWidth: payload.dragWidth ?? rect.width,
        dragHeight: payload.dragHeight ?? rect.height,
      },
      startX: e.clientX,
      startY: e.clientY,
      started: false,
      onQuickClick,
    };
  };

  const formatScopeAttrLabel = (scope: ScriptTargetScope, rawLabel: string): string => {
    const prefix = `${SCOPE_LABELS[scope]} `;
    return rawLabel.startsWith(prefix) ? rawLabel.slice(prefix.length) : rawLabel;
  };

  const renderBlockDropdown = ({
    value,
    options,
    onSelect,
    accentColor,
    placeholder = 'elegir',
    readonly = false,
    pillClass = 'bg-black/20 border border-white/25',
  }: {
    value: string;
    options: { value: string; label: string }[];
    onSelect: (val: string) => void;
    accentColor: string;
    placeholder?: string;
    readonly?: boolean;
    pillClass?: string;
  }) => {
    const selectedOpt = options.find((o) => o.value === value);
    const displayLabel = selectedOpt?.label ?? (value || placeholder);
    return (
      <button
        type="button"
        disabled={readonly}
        onPointerDown={(e) => {
          e.stopPropagation();
        }}
        onClick={(e) => {
          if (readonly) return;
          e.stopPropagation();
          setContextMenu(null);
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const menuWidth = 176;
          const maxLeft = Math.max(8, window.innerWidth - menuWidth - 8);
          const left = Math.min(rect.left, maxLeft);
          const spaceBelow = window.innerHeight - rect.bottom;
          const top = spaceBelow >= 190 ? rect.bottom + 4 : Math.max(8, rect.top - 190);
          setOpenDropdown({
            left,
            top,
            accentColor,
            value,
            options,
            onSelect,
          });
        }}
        className={`h-[22px] px-2 rounded-full ${pillClass} text-white text-[11px] font-bold inline-flex items-center gap-1 focus:outline-none ${
          readonly ? 'pointer-events-none' : 'cursor-pointer hover:bg-black/30'
        }`}
      >
        <span className="truncate max-w-[120px]">{displayLabel}</span>
        <ChevronDown className="w-3 h-3 opacity-85 shrink-0" />
      </button>
    );
  };

  const hiddenDraggedBlockIds = useMemo(() => {
    const ids = new Set<string>();
    if (dragState?.payload.kind === 'canvas-substack') {
      const collect = (list: ScriptBlock[]) => {
        for (const b of list) {
          ids.add(b.id);
          if (b.children) collect(b.children);
          if (b.elseChildren) collect(b.elseChildren);
        }
      };
      collect(dragState.payload.blocks);
    }
    return ids;
  }, [dragState]);

  const hiddenDraggedStackId =
    dragState?.payload.kind === 'canvas-hat' ? dragState.payload.stackId : null;

  const renderExpr = (
    stackId: string,
    blockId: string,
    exprPath: string,
    expr: ScriptExpr | undefined,
    isHexSlot = false,
    readonly = false,
    flexibleInput = false
  ): React.ReactNode => {
    const activeExpr: ScriptExpr =
      expr ?? (isHexSlot ? { kind: 'boolean', value: true } : { kind: 'number', value: 0 });

    const isDropHighlighted =
      dragState?.snap?.kind === 'expr-slot' &&
      dragState.snap.stackId === stackId &&
      dragState.snap.blockId === blockId &&
      dragState.snap.exprPath === exprPath;

    const updateThisExpr = (nextVal: ScriptExpr) => {
      if (readonly) return;
      updateActiveScript((s) => ({
        ...s,
        events: s.events.map((ev) =>
          ev.id === stackId
            ? {
                ...ev,
                blocks: updateBlockInTree(ev.blocks, blockId, (b) =>
                  setExprAtPath(b, exprPath, nextVal)
                ),
              }
            : ev
        ),
      }));
    };

    const dropAttrs = readonly
      ? {}
      : {
          'data-expr-drop': '1',
          'data-stack-id': stackId,
          'data-block-id': blockId,
          'data-expr-path': exprPath,
          'data-is-hex': isHexSlot ? '1' : '0',
        };

    const highlightRing = isDropHighlighted
      ? 'ring-2 ring-white drop-shadow-[0_0_8px_rgba(255,255,255,0.95)] scale-[1.04]'
      : '';

    if (flexibleInput && (activeExpr.kind === 'number' || activeExpr.kind === 'text')) {
      const strVal = String(activeExpr.value);
      return (
        <span
          {...dropAttrs}
          className={`inline-flex items-center min-w-[28px] h-[22px] px-2 rounded-full bg-white text-[#1E293B] border border-black/15 transition ${highlightRing}`}
        >
          <input
            type="text"
            value={strVal}
            readOnly={readonly}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              const raw = e.target.value;
              const trimmed = raw.trim();
              const isCompleteNumber =
                trimmed !== '' &&
                !raw.endsWith('.') &&
                trimmed !== '-' &&
                Number.isFinite(Number(trimmed));
              updateThisExpr(
                isCompleteNumber
                  ? { kind: 'number', value: Number(trimmed) }
                  : { kind: 'text', value: raw }
              );
            }}
            style={{ width: `${Math.max(2.6, Math.min(18, strVal.length + 0.9))}ch` }}
            className="bg-transparent text-center text-[11px] font-bold text-[#1E293B] focus:outline-none"
          />
        </span>
      );
    }

    if (activeExpr.kind === 'number') {
      const strVal = String(activeExpr.value);
      return (
        <span
          {...dropAttrs}
          className={`inline-flex items-center min-w-[26px] h-[22px] px-2 rounded-full bg-white text-[#1E293B] border border-black/15 transition ${highlightRing}`}
        >
          <input
            type="number"
            value={activeExpr.value}
            readOnly={readonly}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) =>
              updateThisExpr({ kind: 'number', value: Number(e.target.value) || 0 })
            }
            style={{ width: `${Math.max(2.2, strVal.length + 0.9)}ch` }}
            className="bg-transparent text-center text-[11px] font-bold text-[#1E293B] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
        </span>
      );
    }

    if (activeExpr.kind === 'text') {
      const len = activeExpr.value.length;
      return (
        <span
          {...dropAttrs}
          className={`inline-flex items-center min-w-[26px] h-[22px] px-2 rounded-full bg-white text-[#1E293B] border border-black/15 transition ${highlightRing}`}
        >
          <input
            type="text"
            value={activeExpr.value}
            readOnly={readonly}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => updateThisExpr({ kind: 'text', value: e.target.value })}
            style={{ width: `${Math.max(2.6, Math.min(18, len + 0.8))}ch` }}
            className="bg-transparent text-center text-[11px] font-bold text-[#1E293B] focus:outline-none"
          />
        </span>
      );
    }

    if (activeExpr.kind === 'color') {
      return (
        <span
          {...dropAttrs}
          className={`inline-flex items-center h-[22px] px-1.5 rounded-full bg-white border border-black/15 transition ${highlightRing}`}
        >
          <input
            type="color"
            value={activeExpr.value}
            disabled={readonly}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => updateThisExpr({ kind: 'color', value: e.target.value })}
            className="w-5 h-3.5 rounded-full border-0 bg-transparent cursor-pointer"
          />
        </span>
      );
    }

    if (activeExpr.kind === 'boolean' && isHexSlot) {
      return (
        <button
          type="button"
          {...dropAttrs}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => updateThisExpr({ kind: 'boolean', value: !activeExpr.value })}
          title="Clic para alternar verdadero/falso o arrastra una condición aquí"
          style={{ clipPath: HEX_CLIP }}
          className={`inline-flex items-center justify-center min-w-[46px] h-[22px] px-2.5 text-[10px] font-bold bg-black/25 hover:bg-black/35 cursor-pointer transition ${
            activeExpr.value ? 'text-white/60' : 'text-[#FCA5A5]'
          } ${highlightRing}`}
        >
          {activeExpr.value ? 'verdadero' : 'falso'}
        </button>
      );
    }

    const colors = getExprColors(activeExpr);
    const hexShape = isBooleanExpr(activeExpr);

    const startDragExpr = (e: React.PointerEvent) => {
      if (readonly) return;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      beginPointerDrag(
        e,
        {
          kind: 'canvas-expr',
          sourceStackId: stackId,
          sourceBlockId: blockId,
          sourceExprPath: exprPath,
          wasHex: isHexSlot,
          expr: cloneScriptExpr(activeExpr),
          grabOffsetX: e.clientX - rect.left,
          grabOffsetY: e.clientY - rect.top,
        },
        activeExpr.kind === 'boolean'
          ? () => updateThisExpr({ kind: 'boolean', value: !activeExpr.value })
          : undefined
      );
    };

    const innerContent = (() => {
      switch (activeExpr.kind) {
        case 'boolean':
          return (
            <span className="text-[11px] font-bold">
              {activeExpr.value ? 'verdadero' : 'falso'}
            </span>
          );
        case 'local-var':
          return (
            <input
              type="text"
              value={activeExpr.name}
              readOnly={readonly}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => updateThisExpr({ kind: 'local-var', name: e.target.value })}
              style={{ width: `${Math.max(4, activeExpr.name.length + 1)}ch` }}
              className="bg-transparent text-center text-[11px] font-bold text-white focus:outline-none"
            />
          );
        case 'local-attr':
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              <span>Local</span>
              {renderBlockDropdown({
                value: activeExpr.name,
                options:
                  ownerLocalAttributes.length === 0
                    ? [{ value: '', label: '(crea un atributo)' }]
                    : ownerLocalAttributes.map((a) => ({ value: a.name, label: a.name })),
                onSelect: (val) => updateThisExpr({ kind: 'local-attr', name: val }),
                accentColor: '#EC4899',
                placeholder: '(crea un atributo)',
                readonly,
                pillClass: 'bg-black/15 border border-white/20',
              })}
            </span>
          );
        case 'game-var':
          return renderBlockDropdown({
            value: activeExpr.variableId,
            options:
              variables.length === 0
                ? [{ value: '', label: '(sin variables)' }]
                : variables.map((v) => ({ value: v.id, label: v.name })),
            onSelect: (val) => updateThisExpr({ kind: 'game-var', variableId: val }),
            accentColor: '#FF8C1A',
            placeholder: '(sin variables)',
            readonly,
            pillClass: 'bg-black/15 border border-white/20',
          });
        case 'table-cell': {
          const tbl =
            variableTables.find(
              (t) => t.id === activeExpr.tableId || t.name === activeExpr.tableId
            ) ?? variableTables[0];
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              {renderBlockDropdown({
                value: tbl?.id ?? activeExpr.tableId,
                options:
                  variableTables.length === 0
                    ? [{ value: '', label: '(sin tablas)' }]
                    : variableTables.map((t) => ({ value: t.id, label: t.name })),
                onSelect: (val) => {
                  const nextT = variableTables.find((t) => t.id === val);
                  updateThisExpr({
                    ...activeExpr,
                    tableId: val,
                    columnId: nextT?.columns[0]?.id ?? activeExpr.columnId,
                  });
                },
                accentColor: '#EA580C',
                placeholder: '(sin tablas)',
                readonly,
              })}
              <span>fila</span>
              {renderExpr(stackId, blockId, `${exprPath}.row`, activeExpr.row, false, readonly)}
              {renderBlockDropdown({
                value: activeExpr.columnId,
                options: (tbl?.columns ?? []).map((c) => ({ value: c.id, label: c.name })),
                onSelect: (val) => updateThisExpr({ ...activeExpr, columnId: val }),
                accentColor: '#EA580C',
                placeholder: 'col',
                readonly,
              })}
            </span>
          );
        }
        case 'table-rows': {
          const tbl =
            variableTables.find(
              (t) => t.id === activeExpr.tableId || t.name === activeExpr.tableId
            ) ?? variableTables[0];
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              <span>filas de</span>
              <span>{tbl?.name ?? 'tabla'}</span>
            </span>
          );
        }
        case 'attr': {
          const opts = SCRIPT_ATTRIBUTE_OPTIONS[activeExpr.scope] ?? [];
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              <span>{SCOPE_LABELS[activeExpr.scope]}</span>
              {renderBlockDropdown({
                value: activeExpr.attr,
                options: opts.map((a) => ({
                  value: a.id,
                  label: formatScopeAttrLabel(activeExpr.scope, a.label),
                })),
                onSelect: (val) => updateThisExpr({ ...activeExpr, attr: val }),
                accentColor: SCOPE_COLORS[activeExpr.scope].bg,
                readonly,
              })}
            </span>
          );
        }
        case 'is-moving':
        case 'is-grounded':
        case 'is-jumping':
        case 'is-falling': {
          const scope = activeExpr.scope ?? 'self';
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              {renderBlockDropdown({
                value: scope,
                options: [
                  { value: 'self', label: 'Self' },
                  { value: 'player', label: 'Player' },
                ],
                onSelect: (val) =>
                  updateThisExpr({
                    kind: activeExpr.kind,
                    scope: val === 'player' ? 'player' : 'self',
                  }),
                accentColor: '#5CB1D6',
                readonly,
              })}
              <span>está</span>
              {renderBlockDropdown({
                value: activeExpr.kind,
                options: [
                  { value: 'is-moving', label: 'moviéndose' },
                  { value: 'is-grounded', label: 'en el suelo' },
                  { value: 'is-jumping', label: 'saltando' },
                  { value: 'is-falling', label: 'cayendo' },
                ],
                onSelect: (val) =>
                  updateThisExpr({
                    kind: val as 'is-moving' | 'is-grounded' | 'is-jumping' | 'is-falling',
                    scope,
                  }),
                accentColor: '#5CB1D6',
                readonly,
              })}
            </span>
          );
        }
        case 'touching': {
          const scope = activeExpr.scope ?? 'self';
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              {renderBlockDropdown({
                value: scope,
                options: [
                  { value: 'self', label: 'Self' },
                  { value: 'player', label: 'Player' },
                ],
                onSelect: (val) =>
                  updateThisExpr({
                    kind: 'touching',
                    scope: val === 'player' ? 'player' : 'self',
                    target: activeExpr.target,
                  }),
                accentColor: '#5CB1D6',
                readonly,
              })}
              <span>detectando</span>
              {renderBlockDropdown({
                value: activeExpr.target,
                options: [
                  { value: 'any', label: 'cualquiera' },
                  { value: 'player', label: 'jugador' },
                  ...teams.map((t) => ({ value: t.id, label: `Equipo: ${t.name}` })),
                  ...objectAssets.map((obj) => ({ value: obj.id, label: `Obj: ${obj.name}` })),
                ],
                onSelect: (val) =>
                  updateThisExpr({ kind: 'touching', scope, target: val }),
                accentColor: '#5CB1D6',
                readonly,
              })}
            </span>
          );
        }
        case 'touching-team': {
          const scope = activeExpr.scope ?? 'self';
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              {renderBlockDropdown({
                value: scope,
                options: [
                  { value: 'self', label: 'Self' },
                  { value: 'player', label: 'Player' },
                ],
                onSelect: (val) =>
                  updateThisExpr({
                    kind: 'touching-team',
                    scope: val === 'player' ? 'player' : 'self',
                    teamId: activeExpr.teamId,
                  }),
                accentColor: '#5CB1D6',
                readonly,
              })}
              <span>detectando equipo</span>
              {renderBlockDropdown({
                value: activeExpr.teamId,
                options:
                  teams.length === 0
                    ? [{ value: '', label: '(crea un equipo)' }]
                    : teams.map((t) => ({ value: t.id, label: t.name })),
                onSelect: (val) =>
                  updateThisExpr({ kind: 'touching-team', scope, teamId: val }),
                accentColor: '#5CB1D6',
                placeholder: '(crea un equipo)',
                readonly,
              })}
            </span>
          );
        }
        case 'key-down':
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              <span>¿tecla</span>
              {renderBlockDropdown({
                value: activeExpr.key,
                options: KEY_OPTION_LIST,
                onSelect: (val) => updateThisExpr({ kind: 'key-down', key: val }),
                accentColor: '#5CB1D6',
                readonly,
              })}
              <span>presionada?</span>
            </span>
          );
        case 'has-component': {
          const scope = activeExpr.scope ?? 'self';
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              {renderBlockDropdown({
                value: scope,
                options: [
                  { value: 'self', label: 'Self' },
                  { value: 'player', label: 'Player' },
                ],
                onSelect: (val) =>
                  updateThisExpr({
                    kind: 'has-component',
                    scope: val === 'player' ? 'player' : 'self',
                    component: activeExpr.component,
                  }),
                accentColor: '#5CB1D6',
                readonly,
              })}
              <span>¿tiene</span>
              {renderBlockDropdown({
                value: activeExpr.component,
                options: BUILTIN_COMPONENT_CATALOG.map((c) => ({ value: c.type, label: c.name })),
                onSelect: (val) =>
                  updateThisExpr({
                    kind: 'has-component',
                    scope,
                    component: val as BuiltinComponentType,
                  }),
                accentColor: '#5CB1D6',
                readonly,
              })}
              <span>?</span>
            </span>
          );
        }
        case 'self-coord': {
          const scope = activeExpr.scope ?? 'self';
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              {renderBlockDropdown({
                value: scope,
                options: [
                  { value: 'self', label: 'Self' },
                  { value: 'player', label: 'Player' },
                ],
                onSelect: (val) =>
                  updateThisExpr({
                    kind: 'self-coord',
                    scope: val === 'player' ? 'player' : 'self',
                    axis: activeExpr.axis,
                  }),
                accentColor: '#5CB1D6',
                readonly,
              })}
              <span>posición</span>
              {renderBlockDropdown({
                value: activeExpr.axis,
                options: [
                  { value: 'x', label: 'X' },
                  { value: 'y', label: 'Y' },
                ],
                onSelect: (val) =>
                  updateThisExpr({
                    kind: 'self-coord',
                    scope,
                    axis: val === 'y' ? 'y' : 'x',
                  }),
                accentColor: '#5CB1D6',
                readonly,
              })}
            </span>
          );
        }
        case 'distance-to': {
          const scope = activeExpr.scope ?? 'self';
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              {renderBlockDropdown({
                value: scope,
                options: [
                  { value: 'self', label: 'Self' },
                  { value: 'player', label: 'Player' },
                ],
                onSelect: (val) =>
                  updateThisExpr({
                    kind: 'distance-to',
                    scope: val === 'player' ? 'player' : 'self',
                    target: activeExpr.target,
                  }),
                accentColor: '#5CB1D6',
                readonly,
              })}
              <span>distancia a</span>
              {renderBlockDropdown({
                value: activeExpr.target,
                options: [
                  { value: 'player', label: 'jugador' },
                  ...teams.map((t) => ({ value: t.id, label: `Equipo: ${t.name}` })),
                  ...objectAssets.map((obj) => ({ value: obj.id, label: `Obj: ${obj.name}` })),
                ],
                onSelect: (val) =>
                  updateThisExpr({ kind: 'distance-to', scope, target: val }),
                accentColor: '#5CB1D6',
                readonly,
              })}
            </span>
          );
        }
        case 'math':
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              {renderExpr(stackId, blockId, `${exprPath}.left`, activeExpr.left, false, readonly)}
              {renderBlockDropdown({
                value: activeExpr.op,
                options: (['+', '-', '*', '/', '%'] as const).map((op) => ({
                  value: op,
                  label: op,
                })),
                onSelect: (val) =>
                  updateThisExpr({
                    ...activeExpr,
                    op: val as '+' | '-' | '*' | '/' | '%',
                  }),
                accentColor: '#59C059',
                readonly,
                pillClass: 'bg-black/15 border border-white/25',
              })}
              {renderExpr(stackId, blockId, `${exprPath}.right`, activeExpr.right, false, readonly)}
            </span>
          );
        case 'math-fn':
          return (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
              {renderBlockDropdown({
                value: activeExpr.fn,
                options: (['abs', 'round', 'floor', 'sqrt', 'sin', 'cos'] as const).map((fn) => ({
                  value: fn,
                  label: fn,
                })),
                onSelect: (val) =>
                  updateThisExpr({
                    ...activeExpr,
                    fn: val as 'sin' | 'cos' | 'abs' | 'round' | 'floor' | 'sqrt',
                  }),
                accentColor: '#59C059',
                readonly,
              })}
              <span>de</span>
              {renderExpr(stackId, blockId, `${exprPath}.arg`, activeExpr.arg, false, readonly)}
            </span>
          );
        case 'random':
          return (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
              <span>aleatorio entre</span>
              {renderExpr(stackId, blockId, `${exprPath}.min`, activeExpr.min, false, readonly)}
              <span>y</span>
              {renderExpr(stackId, blockId, `${exprPath}.max`, activeExpr.max, false, readonly)}
            </span>
          );
        case 'compare':
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              {renderExpr(stackId, blockId, `${exprPath}.left`, activeExpr.left, false, readonly, true)}
              {renderBlockDropdown({
                value: activeExpr.op,
                options: (['=', '!=', '>', '<', '>=', '<='] as const).map((op) => ({
                  value: op,
                  label: op,
                })),
                onSelect: (val) =>
                  updateThisExpr({
                    ...activeExpr,
                    op: val as '=' | '!=' | '>' | '<' | '>=' | '<=',
                  }),
                accentColor: '#59C059',
                readonly,
                pillClass: 'bg-black/15 border border-white/25',
              })}
              {renderExpr(stackId, blockId, `${exprPath}.right`, activeExpr.right, false, readonly, true)}
            </span>
          );
        case 'logic':
          return (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
              {renderExpr(stackId, blockId, `${exprPath}.left`, activeExpr.left, true, readonly)}
              {renderBlockDropdown({
                value: activeExpr.op,
                options: [
                  { value: 'and', label: 'y' },
                  { value: 'or', label: 'o' },
                ],
                onSelect: (val) =>
                  updateThisExpr({
                    ...activeExpr,
                    op: val === 'or' ? 'or' : 'and',
                  }),
                accentColor: '#59C059',
                readonly,
                pillClass: 'bg-black/15 border border-white/25',
              })}
              {renderExpr(stackId, blockId, `${exprPath}.right`, activeExpr.right, true, readonly)}
            </span>
          );
        case 'not':
          return (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
              <span>no</span>
              {renderExpr(stackId, blockId, `${exprPath}.arg`, activeExpr.arg, true, readonly)}
            </span>
          );
        case 'join-text':
          return (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
              <span>unir</span>
              {renderExpr(stackId, blockId, `${exprPath}.left`, activeExpr.left, false, readonly, true)}
              {renderExpr(stackId, blockId, `${exprPath}.right`, activeExpr.right, false, readonly, true)}
            </span>
          );
        default:
          return <span className="text-[11px] font-bold">{(activeExpr as ScriptExpr).kind}</span>;
      }
    })();

    if (hexShape) {
      return (
        <span
          {...dropAttrs}
          draggable={false}
          onPointerDown={startDragExpr}
          style={{ backgroundColor: colors.border, clipPath: HEX_CLIP }}
          className={`inline-flex items-center p-[1px] select-none touch-none transition ${
            readonly ? '' : 'cursor-grab active:cursor-grabbing'
          } ${highlightRing}`}
        >
          <span
            style={{ backgroundColor: colors.bg, clipPath: HEX_CLIP }}
            className="inline-flex items-center px-3.5 py-[3px] text-white text-[11px] font-bold"
          >
            {innerContent}
          </span>
        </span>
      );
    }

    return (
      <span
        {...dropAttrs}
        draggable={false}
        onPointerDown={startDragExpr}
        style={{
          backgroundColor: colors.bg,
          borderColor: colors.border,
        }}
        className={`inline-flex items-center px-2 py-[3px] rounded-full border text-white text-[11px] font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] select-none touch-none transition ${
          readonly ? '' : 'cursor-grab active:cursor-grabbing'
        } ${highlightRing}`}
      >
        {innerContent}
      </span>
    );
  };

  const renderSnapLine = (
    stackId: string,
    parentBlockId: string | undefined,
    branch: 'children' | 'elseChildren' | undefined,
    insertIndex: number,
    ownerBlockId?: string
  ) => {
    const isMatched =
      dragState?.snap?.kind === 'insert' &&
      dragState.snap.stackId === stackId &&
      dragState.snap.parentBlockId === parentBlockId &&
      dragState.snap.branch === branch &&
      dragState.snap.index === insertIndex;

    return (
      <div
        data-snap-zone="1"
        data-stack-id={stackId}
        data-parent-block-id={parentBlockId ?? ''}
        data-branch={branch ?? ''}
        data-insert-index={insertIndex}
        data-owner-block-id={ownerBlockId ?? ''}
        className={`relative transition-all ${
          isMatched ? 'h-[26px] my-0.5' : 'h-[6px] -my-[3px] z-30'
        } w-[180px]`}
      >
        {isMatched && (
          <div
            className="h-[24px] w-[170px] rounded-[4px] bg-black/55 border-2 border-white/85 shadow-lg"
            style={{ clipPath: NOTCH_CLIP }}
          />
        )}
      </div>
    );
  };

  const renderBlockContent = (
    stackId: string,
    block: ScriptBlock,
    readonly = false
  ): React.ReactNode => {
    const updateBlock = (updater: (b: ScriptBlock) => ScriptBlock) => {
      if (readonly) return;
      updateActiveScript((s) => ({
        ...s,
        events: s.events.map((ev) =>
          ev.id === stackId ? { ...ev, blocks: updateBlockInTree(ev.blocks, block.id, updater) } : ev
        ),
      }));
    };

    const scope = block.scope ?? 'self';
    const scopeAttrs = SCRIPT_ATTRIBUTE_OPTIONS[scope] ?? [];
    const cmdDef =
      SCRIPT_COMMAND_OPTIONS.find((c) => c.id === block.command) ?? SCRIPT_COMMAND_OPTIONS[0];

    switch (block.type) {
      case 'create-local-var':
      case 'set-local-var':
        return (
          <>
            <span>{block.type === 'create-local-var' ? 'crear variable' : 'establecer'}</span>
            <span className="inline-flex items-center px-2 h-[24px] rounded-full bg-black/20 border border-white/25">
              <input
                type="text"
                value={block.varName ?? 'mi_variable'}
                readOnly={readonly}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) => updateBlock((b) => ({ ...b, varName: e.target.value }))}
                style={{ width: `${Math.max(6, (block.varName ?? 'mi_variable').length + 1)}ch` }}
                className="bg-transparent text-white text-[11px] font-bold focus:outline-none"
              />
            </span>
            <span>a</span>
            {renderExpr(stackId, block.id, 'expr', block.expr, false, readonly)}
          </>
        );

      case 'set-attribute':
      case 'add-attribute':
        return (
          <>
            <span>{block.type === 'set-attribute' ? 'establecer' : 'sumar a'}</span>
            <span className="px-1.5 py-0.5 rounded bg-black/20 text-[10px] font-extrabold tracking-wide">
              {SCOPE_LABELS[scope]}
            </span>
            {renderBlockDropdown({
              value: block.attr ?? scopeAttrs[0]?.id ?? 'x',
              options: scopeAttrs.map((a) => ({
                value: a.id,
                label: formatScopeAttrLabel(scope, a.label),
              })),
              onSelect: (val) => updateBlock((b) => ({ ...b, attr: val })),
              accentColor: SCOPE_COLORS[scope].bg,
              readonly,
            })}
            <span>{block.type === 'set-attribute' ? 'a' : 'en'}</span>
            {renderExpr(stackId, block.id, 'expr', block.expr, false, readonly)}
          </>
        );

      case 'tween-attribute':
        return (
          <>
            <span>(seg) establecer</span>
            <span className="px-1.5 py-0.5 rounded bg-black/20 text-[10px] font-extrabold tracking-wide">
              {SCOPE_LABELS[scope]}
            </span>
            {renderBlockDropdown({
              value: block.attr ?? scopeAttrs[0]?.id ?? 'x',
              options: scopeAttrs.map((a) => ({
                value: a.id,
                label: formatScopeAttrLabel(scope, a.label),
              })),
              onSelect: (val) => updateBlock((b) => ({ ...b, attr: val })),
              accentColor: SCOPE_COLORS[scope].bg,
              readonly,
            })}
            <span>a</span>
            {renderExpr(stackId, block.id, 'expr', block.expr, false, readonly)}
            <span>en</span>
            <span className="inline-flex items-center h-[24px] px-2 rounded-full bg-white text-[#1E293B] border border-black/15">
              <input
                type="number"
                min={0.05}
                step={0.1}
                value={block.durationSec ?? 0.5}
                readOnly={readonly}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) =>
                  updateBlock((b) => ({
                    ...b,
                    durationSec: Math.max(0.05, Number(e.target.value) || 0.5),
                  }))
                }
                className="w-10 bg-transparent text-center text-[11px] font-bold text-[#1E293B] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
            </span>
            <span>s</span>
          </>
        );

      case 'run-command': {
        if (block.command === 'set-game-var' || block.command === 'add-game-var') {
          const curVar = block.args?.varName;
          const curName = curVar?.kind === 'text' ? curVar.value : variables[0]?.name ?? '';
          const valKey = block.command === 'set-game-var' ? 'value' : 'delta';
          return (
            <>
              <span>{block.command === 'set-game-var' ? 'establecer' : 'sumar a'}</span>
              {renderBlockDropdown({
                value: curName,
                options:
                  variables.length === 0
                    ? [{ value: '', label: '(crea una variable)' }]
                    : variables.map((v) => ({ value: v.name, label: v.name })),
                onSelect: (val) =>
                  updateBlock((b) => ({
                    ...b,
                    args: {
                      ...(b.args ?? {}),
                      varName: { kind: 'text', value: val },
                    },
                  })),
                accentColor: '#FF8C1A',
                placeholder: '(crea una variable)',
                readonly,
              })}
              <span>{block.command === 'set-game-var' ? 'a' : 'por'}</span>
              {renderExpr(
                stackId,
                block.id,
                `arg:${valKey}`,
                block.args?.[valKey] ?? {
                  kind: 'number',
                  value: block.command === 'add-game-var' ? 1 : 0,
                },
                false,
                readonly
              )}
            </>
          );
        }

        if (block.command === 'set-table-cell') {
          const curTable = block.args?.tableName;
          const curCol = block.args?.colName;
          const tName = curTable?.kind === 'text' ? curTable.value : variableTables[0]?.name ?? '';
          const tblObj =
            variableTables.find((t) => t.name === tName || t.id === tName) ?? variableTables[0];
          const cName = curCol?.kind === 'text' ? curCol.value : tblObj?.columns[0]?.name ?? '';
          return (
            <>
              <span>tabla</span>
              {renderBlockDropdown({
                value: tName,
                options:
                  variableTables.length === 0
                    ? [{ value: '', label: '(sin tablas)' }]
                    : variableTables.map((t) => ({ value: t.name, label: t.name })),
                onSelect: (val) => {
                  const nextT = variableTables.find((t) => t.name === val);
                  updateBlock((b) => ({
                    ...b,
                    args: {
                      ...(b.args ?? {}),
                      tableName: { kind: 'text', value: val },
                      colName: { kind: 'text', value: nextT?.columns[0]?.name ?? '' },
                    },
                  }));
                },
                accentColor: '#FF8C1A',
                placeholder: '(sin tablas)',
                readonly,
              })}
              <span>fila</span>
              {renderExpr(stackId, block.id, 'arg:row', block.args?.row, false, readonly)}
              <span>col</span>
              {renderBlockDropdown({
                value: cName,
                options: (tblObj?.columns ?? []).map((c) => ({ value: c.name, label: c.name })),
                onSelect: (val) =>
                  updateBlock((b) => ({
                    ...b,
                    args: {
                      ...(b.args ?? {}),
                      colName: { kind: 'text', value: val },
                    },
                  })),
                accentColor: '#FF8C1A',
                placeholder: 'col',
                readonly,
              })}
              <span>=</span>
              {renderExpr(stackId, block.id, 'arg:value', block.args?.value, false, readonly)}
            </>
          );
        }

        const isEntityScopedCmd =
          cmdDef.id === 'move-by' ||
          cmdDef.id === 'set-position' ||
          cmdDef.id === 'jump' ||
          cmdDef.id === 'destroy-self';

        if (cmdDef.id === 'play-audio') {
          const audioScope: ScriptTargetScope = block.scope ?? 'self';
          const legacyArg = block.args?.audioName;
          const curAudio =
            block.audioName ||
            (legacyArg?.kind === 'text' ? legacyArg.value : '') ||
            audioAssets[0]?.name ||
            '';
          const isLoop = Boolean(block.audioLoop);
          return (
            <>
              <span>ejecutar en</span>
              {renderBlockDropdown({
                value: audioScope,
                options: [
                  { value: 'self', label: 'Self' },
                  { value: 'player', label: 'Player' },
                  { value: 'map', label: 'Map' },
                  { value: 'system', label: 'Game' },
                ],
                onSelect: (val) =>
                  updateBlock((b) => ({ ...b, scope: val as ScriptTargetScope })),
                accentColor: '#9966FF',
                readonly,
              })}
              <span>sonido</span>
              {renderBlockDropdown({
                value: curAudio,
                options:
                  audioAssets.length === 0
                    ? [{ value: '', label: '(sin audios)' }]
                    : audioAssets.map((a) => ({ value: a.name, label: a.name })),
                onSelect: (val) =>
                  updateBlock((b) => ({
                    ...b,
                    audioName: val,
                    args: { ...(b.args ?? {}), audioName: { kind: 'text', value: val } },
                  })),
                accentColor: '#9966FF',
                placeholder: '(sin audios)',
                readonly,
              })}
              {renderBlockDropdown({
                value: isLoop ? 'loop' : 'once',
                options: [
                  { value: 'once', label: 'una vez' },
                  { value: 'loop', label: 'en bucle (loop)' },
                ],
                onSelect: (val) => updateBlock((b) => ({ ...b, audioLoop: val === 'loop' })),
                accentColor: '#9966FF',
                readonly,
              })}
            </>
          );
        }

        if (cmdDef.id === 'spawn-object') {
          const curObjExpr = block.args?.objectName;
          const curObjName =
            curObjExpr?.kind === 'text' ? curObjExpr.value : objectAssets[0]?.name ?? '';
          return (
            <>
              <span>ejecutar crear objeto</span>
              {objectAssets.length > 0 ? (
                renderBlockDropdown({
                  value: curObjName,
                  options: objectAssets.map((o) => ({ value: o.name, label: o.name })),
                  onSelect: (val) =>
                    updateBlock((b) => ({
                      ...b,
                      args: {
                        ...(b.args ?? {}),
                        objectName: { kind: 'text', value: val },
                      },
                    })),
                  accentColor: '#4C97FF',
                  placeholder: '(elige objeto)',
                  readonly,
                })
              ) : (
                renderExpr(
                  stackId,
                  block.id,
                  'arg:objectName',
                  block.args?.objectName ?? { kind: 'text', value: '' },
                  false,
                  readonly
                )
              )}
              <span>X</span>
              {renderExpr(
                stackId,
                block.id,
                'arg:x',
                block.args?.x ?? { kind: 'number', value: 100 },
                false,
                readonly
              )}
              <span>Y</span>
              {renderExpr(
                stackId,
                block.id,
                'arg:y',
                block.args?.y ?? { kind: 'number', value: 100 },
                false,
                readonly
              )}
            </>
          );
        }

        if (cmdDef.id === 'spawn-effect') {
          const fxScope: 'self' | 'player' = block.scope === 'player' ? 'player' : 'self';
          return (
            <>
              <span>ejecutar en</span>
              {renderBlockDropdown({
                value: fxScope,
                options: [
                  { value: 'self', label: 'Self' },
                  { value: 'player', label: 'Player' },
                ],
                onSelect: (val) =>
                  updateBlock((b) => ({ ...b, scope: val as ScriptTargetScope })),
                accentColor: '#4C97FF',
                readonly,
              })}
              <span>generar efecto</span>
              {renderExpr(
                stackId,
                block.id,
                'arg:color',
                block.args?.color ?? { kind: 'color', value: '#FDE68A' },
                false,
                readonly
              )}
              <span>cant.</span>
              {renderExpr(
                stackId,
                block.id,
                'arg:count',
                block.args?.count ?? { kind: 'number', value: 12 },
                false,
                readonly
              )}
            </>
          );
        }

        if (cmdDef.id === 'show-toast') {
          const toastScope: ScriptTargetScope =
            block.scope === 'player' || block.scope === 'system' ? block.scope : 'self';
          return (
            <>
              <span>ejecutar en</span>
              {renderBlockDropdown({
                value: toastScope,
                options: [
                  { value: 'self', label: 'Self' },
                  { value: 'player', label: 'Player' },
                  { value: 'system', label: 'Game (Pantalla)' },
                ],
                onSelect: (val) =>
                  updateBlock((b) => ({ ...b, scope: val as ScriptTargetScope })),
                accentColor: '#4C97FF',
                readonly,
              })}
              <span>generar texto</span>
              {renderExpr(
                stackId,
                block.id,
                'arg:text',
                block.args?.text ?? { kind: 'text', value: 'Hola!' },
                false,
                readonly
              )}
              {renderExpr(
                stackId,
                block.id,
                'arg:color',
                block.args?.color ?? { kind: 'color', value: '#FFFFFF' },
                false,
                readonly
              )}
            </>
          );
        }

        if (cmdDef.id === 'watch-value') {
          return (
            <>
              <span>vigilar valor</span>
              {renderExpr(
                stackId,
                block.id,
                'arg:label',
                block.args?.label ?? { kind: 'text', value: 'Valor' },
                false,
                readonly
              )}
              <span>=</span>
              {renderExpr(
                stackId,
                block.id,
                'arg:value',
                block.args?.value ?? { kind: 'number', value: 0 },
                false,
                readonly
              )}
            </>
          );
        }

        if (isEntityScopedCmd) {
          const entScope: 'self' | 'player' = block.scope === 'player' ? 'player' : 'self';
          const cmdLabel =
            cmdDef.id === 'destroy-self'
              ? 'destruir'
              : COMMAND_LABELS_ES[cmdDef.id] ?? cmdDef.label;
          return (
            <>
              <span>ejecutar en</span>
              {renderBlockDropdown({
                value: entScope,
                options: [
                  { value: 'self', label: 'Self' },
                  { value: 'player', label: 'Player' },
                ],
                onSelect: (val) =>
                  updateBlock((b) => ({ ...b, scope: val as ScriptTargetScope })),
                accentColor: '#4C97FF',
                readonly,
              })}
              <span>{cmdLabel}</span>
              {cmdDef.argKeys.map((arg) => (
                <span key={arg.key} className="inline-flex items-center gap-1">
                  {renderExpr(
                    stackId,
                    block.id,
                    `arg:${arg.key}`,
                    block.args?.[arg.key] ?? arg.defaultExpr,
                    false,
                    readonly
                  )}
                </span>
              ))}
            </>
          );
        }

        return (
          <>
            <span>
              {cmdDef.id === 'broadcast'
                ? COMMAND_LABELS_ES[cmdDef.id] ?? cmdDef.label
                : `ejecutar ${COMMAND_LABELS_ES[cmdDef.id] ?? cmdDef.label}`}
            </span>
            {cmdDef.argKeys.map((arg) => (
              <span key={arg.key} className="inline-flex items-center gap-1">
                {renderExpr(
                  stackId,
                  block.id,
                  `arg:${arg.key}`,
                  block.args?.[arg.key] ?? arg.defaultExpr,
                  false,
                  readonly
                )}
              </span>
            ))}
          </>
        );
      }

      case 'set-local-attr':
      case 'add-local-attr': {
        const curName = block.varName || ownerLocalAttributes[0]?.name || '';
        return (
          <>
            <span>
              {block.type === 'set-local-attr'
                ? 'establecer atributo local'
                : 'sumar a atributo local'}
            </span>
            {renderBlockDropdown({
              value: curName,
              options:
                ownerLocalAttributes.length === 0
                  ? [{ value: '', label: '(crea un atributo local)' }]
                  : ownerLocalAttributes.map((a) => ({ value: a.name, label: a.name })),
              onSelect: (val) => updateBlock((b) => ({ ...b, varName: val })),
              accentColor: '#EC4899',
              placeholder: '(crea un atributo local)',
              readonly,
            })}
            <span>{block.type === 'set-local-attr' ? 'a' : 'en'}</span>
            {renderExpr(stackId, block.id, 'expr', block.expr, false, readonly)}
          </>
        );
      }

      case 'play-anim': {
        const animScope: 'self' | 'player' = block.scope === 'player' ? 'player' : 'self';
        const availableClips = animScope === 'player' ? playerClips : ownerClips;
        const curAnim = block.animName || availableClips[0]?.name || '';
        const isLoop = block.animLoop !== false;
        return (
          <>
            <span>ejecutar en</span>
            {renderBlockDropdown({
              value: animScope,
              options: [
                { value: 'self', label: 'Self' },
                { value: 'player', label: 'Player' },
              ],
              onSelect: (val) => {
                const nextScope = val as 'self' | 'player';
                const nextClips = nextScope === 'player' ? playerClips : ownerClips;
                updateBlock((b) => ({
                  ...b,
                  scope: nextScope,
                  animName:
                    nextClips.some((c) => c.name === b.animName)
                      ? b.animName
                      : nextClips[0]?.name ?? '',
                }));
              },
              accentColor: '#9966FF',
              readonly,
            })}
            <span>animación</span>
            {renderBlockDropdown({
              value: curAnim,
              options:
                availableClips.length === 0
                  ? [{ value: '', label: '(sin animaciones)' }]
                  : availableClips.map((c) => ({ value: c.name, label: c.name })),
              onSelect: (val) => updateBlock((b) => ({ ...b, animName: val })),
              accentColor: '#9966FF',
              placeholder: '(sin animaciones)',
              readonly,
            })}
            {renderBlockDropdown({
              value: isLoop ? 'loop' : 'once',
              options: [
                { value: 'loop', label: 'en bucle' },
                { value: 'once', label: 'una vez' },
              ],
              onSelect: (val) => updateBlock((b) => ({ ...b, animLoop: val === 'loop' })),
              accentColor: '#9966FF',
              readonly,
            })}
          </>
        );
      }

      case 'stop-anim': {
        const animScope: 'self' | 'player' = block.scope === 'player' ? 'player' : 'self';
        return (
          <>
            <span>detener en</span>
            {renderBlockDropdown({
              value: animScope,
              options: [
                { value: 'self', label: 'Self' },
                { value: 'player', label: 'Player' },
              ],
              onSelect: (val) =>
                updateBlock((b) => ({ ...b, scope: val as ScriptTargetScope })),
              accentColor: '#9966FF',
              readonly,
            })}
            <span>animación</span>
          </>
        );
      }

      case 'play-audio': {
        const audioScope: ScriptTargetScope = block.scope ?? 'self';
        const curAudio = block.audioName || audioAssets[0]?.name || '';
        const isLoop = Boolean(block.audioLoop);
        return (
          <>
            <span>ejecutar en</span>
            {renderBlockDropdown({
              value: audioScope,
              options: [
                { value: 'self', label: 'Self' },
                { value: 'player', label: 'Player' },
                { value: 'map', label: 'Map' },
                { value: 'system', label: 'Game' },
              ],
              onSelect: (val) =>
                updateBlock((b) => ({ ...b, scope: val as ScriptTargetScope })),
              accentColor: '#9966FF',
              readonly,
            })}
            <span>sonido</span>
            {renderBlockDropdown({
              value: curAudio,
              options:
                audioAssets.length === 0
                  ? [{ value: '', label: '(sin audios)' }]
                  : audioAssets.map((a) => ({ value: a.name, label: a.name })),
              onSelect: (val) => updateBlock((b) => ({ ...b, audioName: val })),
              accentColor: '#9966FF',
              placeholder: '(sin audios)',
              readonly,
            })}
            {renderBlockDropdown({
              value: isLoop ? 'loop' : 'once',
              options: [
                { value: 'once', label: 'una vez' },
                { value: 'loop', label: 'en bucle (loop)' },
              ],
              onSelect: (val) => updateBlock((b) => ({ ...b, audioLoop: val === 'loop' })),
              accentColor: '#9966FF',
              readonly,
            })}
          </>
        );
      }

      case 'stop-audio': {
        const audioScope: ScriptTargetScope = block.scope ?? 'self';
        const curAudio = block.audioName ?? '';
        return (
          <>
            <span>detener en</span>
            {renderBlockDropdown({
              value: audioScope,
              options: [
                { value: 'self', label: 'Self' },
                { value: 'player', label: 'Player' },
                { value: 'map', label: 'Map' },
                { value: 'system', label: 'Game' },
              ],
              onSelect: (val) =>
                updateBlock((b) => ({ ...b, scope: val as ScriptTargetScope })),
              accentColor: '#9966FF',
              readonly,
            })}
            <span>sonido</span>
            {renderBlockDropdown({
              value: curAudio,
              options: [
                { value: '', label: 'todos los sonidos' },
                ...audioAssets.map((a) => ({ value: a.name, label: a.name })),
              ],
              onSelect: (val) => updateBlock((b) => ({ ...b, audioName: val })),
              accentColor: '#9966FF',
              readonly,
            })}
          </>
        );
      }

      case 'wait-seconds':
        return (
          <>
            <span>esperar</span>
            <span className="inline-flex items-center h-[24px] px-2 rounded-full bg-white text-[#1E293B] border border-black/15">
              <input
                type="number"
                min={0.05}
                step={0.1}
                value={block.durationSec ?? 1}
                readOnly={readonly}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) =>
                  updateBlock((b) => ({
                    ...b,
                    durationSec: Math.max(0.05, Number(e.target.value) || 1),
                  }))
                }
                className="w-10 bg-transparent text-center text-[11px] font-bold text-[#1E293B] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
            </span>
            <span>segundos</span>
          </>
        );

      case 'wait-until':
        return (
          <>
            <span>esperar hasta que</span>
            {renderExpr(stackId, block.id, 'condition', block.condition, true, readonly)}
          </>
        );

      case 'loop-forever':
        return <span>por siempre</span>;

      case 'loop-until':
        return (
          <>
            <span>repetir hasta que</span>
            {renderExpr(stackId, block.id, 'condition', block.condition, true, readonly)}
          </>
        );

      case 'loop-times':
        return (
          <>
            <span>repetir</span>
            {renderExpr(stackId, block.id, 'count', block.count, false, readonly)}
            <span>veces</span>
          </>
        );

      case 'if-else':
        return (
          <>
            <span>si</span>
            {renderExpr(stackId, block.id, 'condition', block.condition, true, readonly)}
            <span>entonces</span>
          </>
        );

      case 'random-chance':
        return (
          <>
            <span>probabilidad</span>
            {renderExpr(
              stackId,
              block.id,
              'expr',
              block.expr ?? { kind: 'number', value: 50 },
              false,
              readonly
            )}
            <span>% entonces</span>
          </>
        );

      case 'loop-for-range':
        return (
          <>
            <span>para</span>
            <span className="inline-flex items-center px-2 h-[24px] rounded-full bg-black/20 border border-white/25">
              <input
                type="text"
                value={block.varName ?? 'i'}
                readOnly={readonly}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) => updateBlock((b) => ({ ...b, varName: e.target.value }))}
                style={{ width: `${Math.max(2, (block.varName ?? 'i').length + 1)}ch` }}
                className="bg-transparent text-white text-[11px] font-bold text-center focus:outline-none"
              />
            </span>
            <span>de</span>
            {renderExpr(
              stackId,
              block.id,
              'fromExpr',
              block.fromExpr ?? { kind: 'number', value: 1 },
              false,
              readonly
            )}
            <span>a</span>
            {renderExpr(
              stackId,
              block.id,
              'toExpr',
              block.toExpr ?? { kind: 'number', value: 10 },
              false,
              readonly
            )}
          </>
        );

      case 'break':
        return <span>salir del bucle</span>;

      case 'continue':
        return <span>siguiente iteración</span>;

      case 'exit-script':
        return <span>terminar script</span>;

      default:
        return <span>{block.type}</span>;
    }
  };

  const renderScratchBlock = (
    stackId: string,
    block: ScriptBlock,
    readonly = false
  ): React.ReactNode => {
    if (!readonly && hiddenDraggedBlockIds.has(block.id)) {
      return null;
    }

    const { bg, border } = getBlockVisualPalette(block);
    const isCBlock = isCBlockType(block.type);
    const isCap = isCapBlockType(block.type);
    const isIfElse = block.type === 'if-else' || block.type === 'random-chance';

    const handleBlockPointerDown = (e: React.PointerEvent) => {
      if (readonly) return;
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const evObj = activeScript?.events.find((ev) => ev.id === stackId);
      if (!evObj) return;
      const { extracted } = splitSubstackFromTree(evObj.blocks, block.id);
      if (extracted.length === 0) return;

      beginPointerDrag(e, {
        kind: 'canvas-substack',
        sourceStackId: stackId,
        blocks: extracted,
        grabOffsetX: e.clientX - rect.left,
        grabOffsetY: e.clientY - rect.top,
      });
    };

    const handleContextMenu = (e: React.MouseEvent) => {
      if (readonly) return;
      e.preventDefault();
      e.stopPropagation();
      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        stackId,
        blockId: block.id,
      });
    };

    if (isCBlock) {
      const children = (block.children ?? []).filter(
        (c) => readonly || !hiddenDraggedBlockIds.has(c.id)
      );
      const elseChildren = (block.elseChildren ?? []).filter(
        (c) => readonly || !hiddenDraggedBlockIds.has(c.id)
      );

      return (
        <div
          key={block.id}
          onContextMenu={handleContextMenu}
          className="relative inline-flex flex-col items-start select-none touch-none"
        >
          <div
            draggable={false}
            onPointerDown={handleBlockPointerDown}
            className={`relative inline-flex items-center min-h-[38px] px-3 pt-[7px] pb-[6px] touch-none ${
              readonly ? '' : 'cursor-grab active:cursor-grabbing'
            }`}
          >
            <div
              className="absolute inset-0 rounded-t-[4px] rounded-r-[4px]"
              style={{
                backgroundColor: bg,
                border: `1px solid ${border}`,
                clipPath: NOTCH_CLIP,
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
              }}
            />
            <div className="relative z-10 flex items-center gap-1.5 flex-wrap text-white text-[12px] font-bold drop-shadow-[0_1px_0_rgba(0,0,0,0.25)]">
              {renderBlockContent(stackId, block, readonly)}
            </div>
            <PuzzleTab fill={bg} border={border} leftClass="left-[30px]" />
          </div>

          <div className="flex items-stretch -mt-[1px]">
            <div
              className="w-[16px] shrink-0"
              style={{
                backgroundColor: bg,
                borderLeft: `1px solid ${border}`,
                borderRight: `1px solid ${border}`,
              }}
            />
            <div className="flex flex-col items-start min-h-[24px] min-w-[140px]">
              {!readonly && renderSnapLine(stackId, block.id, 'children', 0, block.id)}
              {children.map((child, idx) => (
                <React.Fragment key={child.id}>
                  {renderScratchBlock(stackId, child, readonly)}
                  {!readonly &&
                    !isCapBlockType(child.type) &&
                    renderSnapLine(stackId, block.id, 'children', idx + 1, block.id)}
                </React.Fragment>
              ))}
            </div>
          </div>

          {isIfElse && (
            <>
              <div
                onPointerDown={handleBlockPointerDown}
                className="relative inline-flex items-center min-h-[28px] px-3 py-1 -mt-[1px] touch-none"
                style={{
                  backgroundColor: bg,
                  border: `1px solid ${border}`,
                  borderTopRightRadius: '4px',
                  borderBottomRightRadius: '4px',
                }}
              >
                <span className="text-white text-[12px] font-bold drop-shadow-[0_1px_0_rgba(0,0,0,0.25)]">
                  si no
                </span>
                <PuzzleTab fill={bg} border={border} leftClass="left-[30px]" />
              </div>
              <div className="flex items-stretch -mt-[1px]">
                <div
                  className="w-[16px] shrink-0"
                  style={{
                    backgroundColor: bg,
                    borderLeft: `1px solid ${border}`,
                    borderRight: `1px solid ${border}`,
                  }}
                />
                <div className="flex flex-col items-start min-h-[24px] min-w-[140px]">
                  {!readonly && renderSnapLine(stackId, block.id, 'elseChildren', 0, block.id)}
                  {elseChildren.map((child, idx) => (
                    <React.Fragment key={child.id}>
                      {renderScratchBlock(stackId, child, readonly)}
                      {!readonly &&
                        !isCapBlockType(child.type) &&
                        renderSnapLine(stackId, block.id, 'elseChildren', idx + 1, block.id)}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </>
          )}

          <div
            onPointerDown={handleBlockPointerDown}
            className="relative min-w-[84px] h-[18px] -mt-[1px] rounded-b-[4px] rounded-r-[4px] touch-none"
            style={{
              backgroundColor: bg,
              border: `1px solid ${border}`,
              boxShadow: 'inset 0 -2px 0 rgba(0,0,0,0.16)',
            }}
          >
            {!isCap && <PuzzleTab fill={bg} border={border} leftClass="left-[14px]" />}
          </div>
        </div>
      );
    }

    return (
      <div
        key={block.id}
        draggable={false}
        onPointerDown={handleBlockPointerDown}
        onContextMenu={handleContextMenu}
        className={`relative inline-flex items-center min-h-[38px] px-3 pt-[7px] pb-[6px] select-none touch-none ${
          readonly ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div
          className="absolute inset-0 rounded-[4px]"
          style={{
            backgroundColor: bg,
            border: `1px solid ${border}`,
            clipPath: NOTCH_CLIP,
            boxShadow:
              'inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -2px 0 rgba(0,0,0,0.16)',
          }}
        />
        <div className="relative z-10 flex items-center gap-1.5 flex-wrap text-white text-[12px] font-bold drop-shadow-[0_1px_0_rgba(0,0,0,0.25)]">
          {renderBlockContent(stackId, block, readonly)}
        </div>
        {!isCap && <PuzzleTab fill={bg} border={border} leftClass="left-[14px]" />}
      </div>
    );
  };

  const renderHatBlock = (stack: ScriptEventStack, readonly = false): React.ReactNode => {
    const meta = SCRIPT_TRIGGERS.find((t) => t.id === stack.trigger) ?? SCRIPT_TRIGGERS[0];
    const labelEs = TRIGGER_LABELS_ES[stack.trigger] ?? meta.label;

    return (
      <div
        draggable={false}
        onPointerDown={(e) => {
          if (readonly) return;
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          beginPointerDrag(e, {
            kind: 'canvas-hat',
            stackId: stack.id,
            stack,
            grabOffsetX: e.clientX - rect.left,
            grabOffsetY: e.clientY - rect.top,
          });
        }}
        onContextMenu={(e) => {
          if (readonly) return;
          e.preventDefault();
          e.stopPropagation();
          setContextMenu({ x: e.clientX, y: e.clientY, stackId: stack.id });
        }}
        className={`relative inline-flex items-center min-h-[42px] px-3.5 pt-[10px] pb-[7px] rounded-tl-[26px] rounded-tr-[10px] rounded-b-[4px] bg-[#FFBF00] border border-[#CC9900] text-white text-[12px] font-bold select-none touch-none shadow-[inset_0_2px_0_rgba(255,255,255,0.28),inset_0_-2px_0_rgba(0,0,0,0.15)] ${
          readonly ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div className="flex items-center gap-1.5 flex-wrap drop-shadow-[0_1px_0_rgba(0,0,0,0.28)]">
          <span>{labelEs}</span>
          {meta.hasParam && (
            stack.trigger === 'on-collision' ? (
              renderBlockDropdown({
                value: stack.triggerParam ?? 'any',
                options: [
                  { value: 'any', label: 'cualquiera' },
                  { value: 'player', label: 'jugador' },
                  ...teams.map((t) => ({ value: t.id, label: `Equipo: ${t.name}` })),
                  ...objectAssets.map((obj) => ({ value: obj.id, label: `Obj: ${obj.name}` })),
                ],
                onSelect: (val) =>
                  updateActiveScript((s) => ({
                    ...s,
                    events: s.events.map((ev) =>
                      ev.id === stack.id ? { ...ev, triggerParam: val } : ev
                    ),
                  })),
                accentColor: '#FFBF00',
                readonly,
                pillClass: 'bg-black/15 border border-white/30',
              })
            ) : stack.trigger === 'on-key-press' ? (
              renderBlockDropdown({
                value: stack.triggerParam || 'Space',
                options: KEY_OPTION_LIST.some((k) => k.value === stack.triggerParam)
                  ? KEY_OPTION_LIST
                  : [
                      ...(stack.triggerParam
                        ? [{ value: stack.triggerParam, label: stack.triggerParam }]
                        : []),
                      ...KEY_OPTION_LIST,
                    ],
                onSelect: (val) =>
                  updateActiveScript((s) => ({
                    ...s,
                    events: s.events.map((ev) =>
                      ev.id === stack.id ? { ...ev, triggerParam: val } : ev
                    ),
                  })),
                accentColor: '#FFBF00',
                readonly,
                pillClass: 'bg-black/15 border border-white/30',
              })
            ) : (
              <span className="inline-flex items-center h-[24px] px-2 rounded-full bg-black/15 border border-white/30">
                <input
                  type="text"
                  value={stack.triggerParam ?? ''}
                  readOnly={readonly}
                  placeholder={meta.paramPlaceholder ?? 'canal'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateActiveScript((s) => ({
                      ...s,
                      events: s.events.map((ev) =>
                        ev.id === stack.id ? { ...ev, triggerParam: e.target.value } : ev
                      ),
                    }))
                  }
                  style={{
                    width: `${Math.max(5, (stack.triggerParam ?? '').length + 2)}ch`,
                  }}
                  className="bg-transparent text-white placeholder:text-white/60 text-[11px] font-bold focus:outline-none"
                />
              </span>
            )
          )}
        </div>
        <PuzzleTab fill="#FFBF00" border="#CC9900" leftClass="left-[14px]" />
      </div>
    );
  };

  const makeCommandBlock = (cmdId: ScriptCommandId): ScriptBlock => {
    const b = createScriptBlock('run-command');
    const def = SCRIPT_COMMAND_OPTIONS.find((c) => c.id === cmdId);
    b.command = cmdId;
    if (def) {
      b.args = {};
      for (const a of def.argKeys) b.args[a.key] = cloneScriptExpr(a.defaultExpr);
      if (cmdId === 'spawn-object') {
        b.args.objectName = { kind: 'text', value: objectAssets[0]?.name ?? '' };
      }
      if (cmdId === 'set-game-var' || cmdId === 'add-game-var') {
        b.args.varName = { kind: 'text', value: variables[0]?.name ?? '' };
      }
      if (cmdId === 'set-table-cell') {
        b.args.tableName = { kind: 'text', value: variableTables[0]?.name ?? '' };
        b.args.colName = { kind: 'text', value: variableTables[0]?.columns[0]?.name ?? '' };
      }
    }
    return b;
  };

  const makeAttrBlock = (
    type: 'set-attribute' | 'add-attribute' | 'tween-attribute',
    scope: ScriptTargetScope
  ): ScriptBlock => {
    const b = createScriptBlock(type);
    b.scope = scope;
    b.attr = SCRIPT_ATTRIBUTE_OPTIONS[scope]?.[0]?.id ?? 'x';
    return b;
  };

  const makeLocalAttrBlock = (
    type: 'set-local-attr' | 'add-local-attr'
  ): ScriptBlock => {
    const b = createScriptBlock(type);
    b.varName = ownerLocalAttributes[0]?.name ?? '';
    return b;
  };

  const makePlayAnimBlock = (scope: 'self' | 'player', loop: boolean): ScriptBlock => {
    const b = createScriptBlock('play-anim');
    const clips = scope === 'player' ? playerClips : ownerClips;
    b.scope = scope;
    b.animName = clips[0]?.name ?? '';
    b.animLoop = loop;
    return b;
  };

  const makeStopAnimBlock = (scope: 'self' | 'player' = 'self'): ScriptBlock => {
    const b = createScriptBlock('stop-anim');
    b.scope = scope;
    return b;
  };

  const makePlayAudioBlock = (
    scope: ScriptTargetScope = 'self',
    loop = false
  ): ScriptBlock => {
    const b = createScriptBlock('play-audio');
    b.scope = scope;
    b.audioName = audioAssets[0]?.name ?? '';
    b.audioLoop = loop;
    return b;
  };

  const makeStopAudioBlock = (scope: ScriptTargetScope = 'self'): ScriptBlock => {
    const b = createScriptBlock('stop-audio');
    b.scope = scope;
    b.audioName = '';
    return b;
  };

  const addPaletteHatToCanvas = (trigger: ScriptTriggerType, param?: string) => {
    updateActiveScript((s) => {
      const idx = s.events.length;
      const newStack: ScriptEventStack = {
        ...createScriptEventStack(trigger, param),
        x: 48 + (idx % 3) * 350,
        y: 48 + Math.floor(idx / 3) * 240,
      };
      return { ...s, events: [...s.events, newStack] };
    });
  };

  const addPaletteBlockToCanvas = (template: ScriptBlock) => {
    const cloned = cloneBlockWithNewIds(template);
    updateActiveScript((s) => {
      if (s.events.length === 0) {
        const detached: ScriptEventStack = {
          id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          trigger: 'on-object-create',
          blocks: [cloned],
          x: 64,
          y: 64,
          detached: true,
        };
        return { ...s, events: [detached] };
      }
      const targetStack =
        [...s.events].reverse().find((ev) => {
          const last = ev.blocks[ev.blocks.length - 1];
          return !last || !isCapBlockType(last.type);
        }) ?? s.events[s.events.length - 1];
      return {
        ...s,
        events: s.events.map((ev) =>
          ev.id === targetStack.id ? { ...ev, blocks: [...ev.blocks, cloned] } : ev
        ),
      };
    });
  };

  const renderPaletteBlock = (template: ScriptBlock, keySuffix?: string) => {
    return (
      <div
        key={`${template.type}-${template.command ?? ''}-${template.scope ?? ''}-${template.attr ?? ''}-${keySuffix ?? ''}`}
        draggable={false}
        onPointerDown={(e) => {
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          beginPointerDrag(
            e,
            {
              kind: 'palette-block',
              block: template,
              grabOffsetX: e.clientX - rect.left,
              grabOffsetY: e.clientY - rect.top,
            },
            () => addPaletteBlockToCanvas(template)
          );
        }}
        title="Clic para añadir al script o arrastra al lienzo"
        className="inline-block cursor-grab active:cursor-grabbing hover:brightness-105 transition touch-none select-none"
      >
        <div className="pointer-events-none">
          {renderScratchBlock('palette-preview', template, true)}
        </div>
      </div>
    );
  };

  const addPaletteExprToCanvas = (expr: ScriptExpr) => {
    const cloned = cloneScriptExpr(expr);
    const exprIsBool = isBooleanExpr(expr);
    updateActiveScript((s) => {
      let inserted = false;
      const tryFillBlocks = (blocks: ScriptBlock[]): ScriptBlock[] => {
        const next = [...blocks];
        for (let i = next.length - 1; i >= 0; i--) {
          const b = next[i];
          if (b.elseChildren && !inserted) {
            const updatedElse = tryFillBlocks(b.elseChildren);
            if (inserted) {
              next[i] = { ...b, elseChildren: updatedElse };
              return next;
            }
          }
          if (b.children && !inserted) {
            const updatedChildren = tryFillBlocks(b.children);
            if (inserted) {
              next[i] = { ...b, children: updatedChildren };
              return next;
            }
          }
          if (exprIsBool) {
            if (
              (b.type === 'if-else' || b.type === 'wait-until' || b.type === 'loop-until') &&
              (!b.condition || b.condition.kind === 'boolean')
            ) {
              next[i] = { ...b, condition: cloned };
              inserted = true;
              return next;
            }
          } else {
            if (b.condition?.kind === 'compare') {
              if (b.condition.left.kind === 'number' && b.condition.left.value === 0) {
                next[i] = { ...b, condition: { ...b.condition, left: cloned } };
                inserted = true;
                return next;
              }
              if (b.condition.right.kind === 'number' && b.condition.right.value === 0) {
                next[i] = { ...b, condition: { ...b.condition, right: cloned } };
                inserted = true;
                return next;
              }
            }
            if (
              (b.type === 'set-attribute' ||
                b.type === 'set-local-attr' ||
                b.type === 'set-local-var') &&
              b.expr?.kind === 'number' &&
              b.expr.value === 0
            ) {
              next[i] = { ...b, expr: cloned };
              inserted = true;
              return next;
            }
          }
        }
        return next;
      };

      const nextEvents = [...s.events];
      for (let i = nextEvents.length - 1; i >= 0; i--) {
        const updatedBlocks = tryFillBlocks(nextEvents[i].blocks);
        if (inserted) {
          nextEvents[i] = { ...nextEvents[i], blocks: updatedBlocks };
          return { ...s, events: nextEvents };
        }
      }

      if (exprIsBool) {
        const ifBlk = createScriptBlock('if-else');
        ifBlk.condition = cloned;
        if (nextEvents.length === 0) {
          return {
            ...s,
            events: [
              {
                id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                trigger: 'on-object-create',
                blocks: [ifBlk],
                x: 64,
                y: 64,
                detached: true,
              },
            ],
          };
        }
        const target =
          [...nextEvents].reverse().find((ev) => {
            const last = ev.blocks[ev.blocks.length - 1];
            return !last || !isCapBlockType(last.type);
          }) ?? nextEvents[nextEvents.length - 1];
        return {
          ...s,
          events: nextEvents.map((ev) =>
            ev.id === target.id ? { ...ev, blocks: [...ev.blocks, ifBlk] } : ev
          ),
        };
      }

      return s;
    });
  };

  const renderPaletteExpr = (expr: ScriptExpr, label?: string, key?: string) => {
    const colors = getExprColors(expr);
    const isHex = isBooleanExpr(expr);
    const onPointerDown = (e: React.PointerEvent) => {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      beginPointerDrag(
        e,
        {
          kind: 'palette-expr',
          expr,
          grabOffsetX: e.clientX - rect.left,
          grabOffsetY: e.clientY - rect.top,
        },
        () => addPaletteExprToCanvas(expr)
      );
    };

    if (!label) {
      return (
        <div
          key={key}
          draggable={false}
          onPointerDown={onPointerDown}
          title="Arrastra a un hueco o haz clic para insertar"
          className="inline-flex cursor-grab active:cursor-grabbing hover:brightness-105 transition select-none touch-none"
        >
          <span className="pointer-events-none inline-flex">
            {renderExpr('palette-preview', 'palette', 'expr', expr, isHex, true)}
          </span>
        </div>
      );
    }

    return (
      <div
        key={key}
        draggable={false}
        onPointerDown={onPointerDown}
        title="Arrastra a un hueco o haz clic para insertar"
        style={{
          backgroundColor: colors.bg,
          borderColor: colors.border,
          ...(isHex ? { clipPath: HEX_CLIP } : {}),
        }}
        className={`inline-flex items-center min-h-[28px] py-1 text-white text-[11px] font-bold shadow-[0_2px_0_rgba(0,0,0,0.22)] cursor-grab active:cursor-grabbing hover:brightness-105 transition select-none touch-none ${
          isHex ? 'px-4' : 'px-3 rounded-full border'
        }`}
      >
        <span className="pointer-events-none">{label}</span>
      </div>
    );
  };

  const renderPaletteHat = (trigger: ScriptTriggerType, param?: string) => {
    const labelEs = TRIGGER_LABELS_ES[trigger] ?? trigger;
    return (
      <div
        key={`${trigger}-${param ?? ''}`}
        draggable={false}
        onPointerDown={(e) => {
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          beginPointerDrag(
            e,
            {
              kind: 'palette-hat',
              trigger,
              triggerParam: param,
              label: labelEs,
              grabOffsetX: e.clientX - rect.left,
              grabOffsetY: e.clientY - rect.top,
            },
            () => addPaletteHatToCanvas(trigger, param)
          );
        }}
        title="Clic para añadir evento o arrastra al lienzo"
        className="relative inline-flex items-center min-h-[40px] px-3.5 pt-[9px] pb-[6px] rounded-tl-[24px] rounded-tr-[10px] rounded-b-[4px] bg-[#FFBF00] border border-[#CC9900] text-white text-[11px] font-bold shadow-[inset_0_2px_0_rgba(255,255,255,0.28)] cursor-grab active:cursor-grabbing hover:brightness-105 transition select-none touch-none"
      >
        <span className="drop-shadow-[0_1px_0_rgba(0,0,0,0.28)] pointer-events-none">
          {labelEs}
          {param ? ` [${param}]` : ''}
        </span>
        <PuzzleTab fill="#FFBF00" border="#CC9900" leftClass="left-[14px]" />
      </div>
    );
  };

  const renderScopeAttrPalette = (scope: 'self' | 'player' | 'map', title: string) => {
    const color = SCOPE_COLORS[scope].bg;
    const attrs = SCRIPT_ATTRIBUTE_OPTIONS[scope] ?? [];
    const defaultAttrId = attrs[0]?.id ?? 'x';
    return (
      <div className="flex flex-col items-start gap-3">
        <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color }}>
          {title}
        </span>
        {renderPaletteBlock(makeAttrBlock('set-attribute', scope))}
        {renderPaletteBlock(makeAttrBlock('add-attribute', scope))}
        {renderPaletteBlock(makeAttrBlock('tween-attribute', scope))}
        <div className="w-full border-t border-white/10 pt-2.5 flex flex-col items-start gap-2">
          {renderPaletteExpr(
            { kind: 'attr', scope, attr: defaultAttrId },
            undefined,
            `attr-pill-${scope}`
          )}
          <p className="text-[10px] text-[#9CA4BA] leading-relaxed">
            Arrastra {SCOPE_LABELS[scope]} y elige el atributo que necesites desde el desplegable.
          </p>
        </div>
      </div>
    );
  };

  const contextualTriggers = useMemo(
    () =>
      filterTriggersForOwner(ownerContext, {
        hasTouchable: ownerHasTouchable,
        hasInteraction: ownerHasInteraction,
        objectType: ownerObjectType,
      }),
    [ownerContext, ownerHasTouchable, ownerHasInteraction, ownerObjectType]
  );

  const handleDeleteScriptTab = (scriptId: string) => {
    const remaining = draftScripts.filter((s) => s.id !== scriptId);
    commitScripts(remaining);
    if (activeScript?.id === scriptId) {
      const nextId = remaining[0]?.id ?? null;
      activeScriptIdRef.current = nextId;
      setActiveScriptId(nextId);
    }
  };

  const handleToggleScriptEnabled = (scriptId: string) => {
    commitScripts(
      draftScripts.map((s) =>
        s.id === scriptId ? { ...s, enabled: !s.enabled, updatedAt: new Date().toISOString() } : s
      )
    );
  };

  const handleCommitScriptRename = () => {
    if (!editingScriptId) return;
    const clean = editingScriptName.trim();
    if (clean) {
      commitScripts(
        draftScripts.map((s) =>
          s.id === editingScriptId ? { ...s, name: clean, updatedAt: new Date().toISOString() } : s
        )
      );
    }
    setEditingScriptId(null);
    setEditingScriptName('');
  };

  const handleAutoArrange = () => {
    if (!activeScript || activeScript.events.length === 0) return;
    const colCount = activeScript.events.length <= 2 ? activeScript.events.length : 3;
    const colHeights = new Array<number>(colCount).fill(48);
    const arranged = activeScript.events.map((ev) => {
      let shortestCol = 0;
      for (let c = 1; c < colCount; c++) {
        if (colHeights[c] < colHeights[shortestCol]) shortestCol = c;
      }
      const x = 48 + shortestCol * 360;
      const y = colHeights[shortestCol];
      colHeights[shortestCol] += estimateStackHeight(ev) + 38;
      return { ...ev, x, y };
    });
    updateActiveScript((s) => ({ ...s, events: arranged }));
    if (canvasRef.current) {
      canvasRef.current.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    }
  };

  const handleCenterCanvas = () => {
    setZoom(1);
    if (canvasRef.current) {
      canvasRef.current.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
    }
  };

  const searchablePaletteItems = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    if (!q) return [];
    const defaultEntityScope: 'self' | 'player' =
      ownerContext === 'object' ? 'self' : 'player';
    const defaultAudioScope: ScriptTargetScope =
      ownerContext === 'map'
        ? 'map'
        : ownerContext === 'ui'
        ? 'system'
        : 'self';

    const items: { key: string; keywords: string; node: React.ReactNode }[] = [
      ...contextualTriggers.map((tr) => ({
        key: `search-hat-${tr.id}`,
        keywords: `${TRIGGER_LABELS_ES[tr.id] ?? tr.id} ${tr.label} evento trigger`,
        node: renderPaletteHat(
          tr.id,
          tr.id === 'on-collision'
            ? 'any'
            : tr.id === 'on-broadcast'
            ? 'signal1'
            : tr.id === 'on-key-press'
            ? 'Space'
            : undefined
        ),
      })),
      { key: 'search-wait', keywords: 'esperar segundos pausa control wait', node: renderPaletteBlock(createScriptBlock('wait-seconds'), 'srch') },
      { key: 'search-wait-until', keywords: 'esperar hasta condicion control wait until', node: renderPaletteBlock(createScriptBlock('wait-until'), 'srch') },
      { key: 'search-ifelse', keywords: 'si entonces sino condicion control if else', node: renderPaletteBlock(createScriptBlock('if-else'), 'srch') },
      { key: 'search-chance', keywords: 'probabilidad aleatorio porcentaje control random chance', node: renderPaletteBlock(createScriptBlock('random-chance'), 'srch') },
      { key: 'search-looptimes', keywords: 'repetir veces bucle loop control', node: renderPaletteBlock(createScriptBlock('loop-times'), 'srch') },
      { key: 'search-loopuntil', keywords: 'repetir hasta condicion bucle loop', node: renderPaletteBlock(createScriptBlock('loop-until'), 'srch') },
      { key: 'search-forever', keywords: 'por siempre bucle infinito forever loop', node: renderPaletteBlock(createScriptBlock('loop-forever'), 'srch') },
      { key: 'search-forrange', keywords: 'repetir desde hasta bucle contador for range', node: renderPaletteBlock(createScriptBlock('loop-for-range'), 'srch') },
      { key: 'search-break', keywords: 'salir del bucle break romper', node: renderPaletteBlock(createScriptBlock('break'), 'srch') },
      { key: 'search-continue', keywords: 'siguiente ciclo continuar continue', node: renderPaletteBlock(createScriptBlock('continue'), 'srch') },
      { key: 'search-exit', keywords: 'terminar script detener exit stop', node: renderPaletteBlock(createScriptBlock('exit-script'), 'srch') },
      { key: 'search-anim-loop', keywords: 'ejecutar animacion bucle loop anim', node: renderPaletteBlock(makePlayAnimBlock(defaultEntityScope, true), 'srch-loop') },
      { key: 'search-anim-once', keywords: 'ejecutar animacion una vez anim', node: renderPaletteBlock(makePlayAnimBlock(defaultEntityScope, false), 'srch-once') },
      { key: 'search-anim-stop', keywords: 'detener animacion parar anim', node: renderPaletteBlock(makeStopAnimBlock(defaultEntityScope), 'srch') },
      { key: 'search-audio-once', keywords: 'ejecutar sonido audio reproducir efecto sfx', node: renderPaletteBlock(makePlayAudioBlock(defaultAudioScope, false), 'srch-once') },
      { key: 'search-audio-loop', keywords: 'ejecutar sonido musica en loop bucle audio', node: renderPaletteBlock(makePlayAudioBlock('system', true), 'srch-loop') },
      { key: 'search-audio-stop', keywords: 'detener sonido audio parar silenciar', node: renderPaletteBlock(makeStopAudioBlock(defaultAudioScope), 'srch') },
      { key: 'search-broadcast', keywords: 'enviar señal mensaje broadcast evento', node: renderPaletteBlock(makeCommandBlock('broadcast'), 'srch') },
      { key: 'search-destroy-self', keywords: 'destruir eliminar objeto self', node: renderPaletteBlock({ ...makeCommandBlock('destroy-self'), scope: defaultEntityScope }, 'srch') },
      { key: 'search-destroy-other', keywords: 'destruir otro colision enemigo', node: renderPaletteBlock(makeCommandBlock('destroy-other'), 'srch') },
      { key: 'search-spawn-obj', keywords: 'generar crear instanciar objeto spawn', node: renderPaletteBlock(makeCommandBlock('spawn-object'), 'srch') },
      { key: 'search-spawn-fx', keywords: 'generar efecto particulas flash burst', node: renderPaletteBlock({ ...makeCommandBlock('spawn-effect'), scope: defaultEntityScope }, 'srch') },
      { key: 'search-toast', keywords: 'generar texto mensaje flotante toast daño', node: renderPaletteBlock({ ...makeCommandBlock('show-toast'), scope: defaultEntityScope }, 'srch') },
      { key: 'search-watch', keywords: 'vigilar valor hud monitor variable', node: renderPaletteBlock(makeCommandBlock('watch-value'), 'srch') },
      { key: 'search-moveby', keywords: 'mover desplazar x y posicion', node: renderPaletteBlock({ ...makeCommandBlock('move-by'), scope: defaultEntityScope }, 'srch') },
      { key: 'search-setpos', keywords: 'ir a posicion teletransportar x y', node: renderPaletteBlock({ ...makeCommandBlock('set-position'), scope: defaultEntityScope }, 'srch') },
      { key: 'search-jump', keywords: 'saltar impulso fisica jump', node: renderPaletteBlock({ ...makeCommandBlock('jump'), scope: defaultEntityScope }, 'srch') },
      { key: 'search-changemap', keywords: 'cambiar mapa escena nivel', node: renderPaletteBlock(makeCommandBlock('change-map'), 'srch') },
      { key: 'search-resetmap', keywords: 'reiniciar mapa nivel reset', node: renderPaletteBlock(makeCommandBlock('reset-map'), 'srch') },
      { key: 'search-showui', keywords: 'mostrar ui interfaz panel', node: renderPaletteBlock(makeCommandBlock('show-ui'), 'srch') },
      { key: 'search-hideui', keywords: 'ocultar esconder ui interfaz', node: renderPaletteBlock(makeCommandBlock('hide-ui'), 'srch') },
      { key: 'search-setuitext', keywords: 'cambiar texto ui label', node: renderPaletteBlock(makeCommandBlock('set-ui-text'), 'srch') },
      { key: 'search-local-set', keywords: 'establecer atributo local instancia vida', node: renderPaletteBlock(makeLocalAttrBlock('set-local-attr'), 'srch') },
      { key: 'search-local-add', keywords: 'sumar atributo local instancia vida daño', node: renderPaletteBlock(makeLocalAttrBlock('add-local-attr'), 'srch') },
      ...(ownerLocalAttributes.length > 0
        ? [{ key: 'search-local-pill', keywords: 'atributo local pastilla valor instancia', node: renderPaletteExpr({ kind: 'local-attr', name: ownerLocalAttributes[0].name }, undefined, 'srch-local-pill') }]
        : []),
      { key: 'search-self-set', keywords: 'establecer atributo self propio vida velocidad', node: renderPaletteBlock(makeAttrBlock('set-attribute', 'self'), 'srch') },
      { key: 'search-self-tween', keywords: 'animar atributo suavizado segundos tween self', node: renderPaletteBlock(makeAttrBlock('tween-attribute', 'self'), 'srch') },
      { key: 'search-self-pill', keywords: 'self atributo pastilla x y velocidad salto gravedad opacidad color equipo activo', node: renderPaletteExpr({ kind: 'attr', scope: 'self', attr: 'x' }, undefined, 'srch-self-pill') },
      { key: 'search-player-set', keywords: 'establecer atributo player jugador vida', node: renderPaletteBlock(makeAttrBlock('set-attribute', 'player'), 'srch') },
      { key: 'search-player-pill', keywords: 'player jugador atributo pastilla x y velocidad salto gravedad color equipo', node: renderPaletteExpr({ kind: 'attr', scope: 'player', attr: 'x' }, undefined, 'srch-player-pill') },
      { key: 'search-map-set', keywords: 'establecer atributo map mapa gravedad', node: renderPaletteBlock(makeAttrBlock('set-attribute', 'map'), 'srch') },
      { key: 'search-map-pill', keywords: 'map mapa atributo pastilla gravedad fondo camara', node: renderPaletteExpr({ kind: 'attr', scope: 'map', attr: SCRIPT_ATTRIBUTE_OPTIONS.map?.[0]?.id ?? 'gravityScale' }, undefined, 'srch-map-pill') },
      { key: 'search-var-create', keywords: 'crear variable local', node: renderPaletteBlock(createScriptBlock('create-local-var'), 'srch') },
      { key: 'search-var-set', keywords: 'establecer variable local', node: renderPaletteBlock(createScriptBlock('set-local-var'), 'srch') },
      { key: 'search-gvar-set', keywords: 'establecer variable global juego', node: renderPaletteBlock(makeCommandBlock('set-game-var'), 'srch') },
      { key: 'search-gvar-add', keywords: 'sumar variable global juego puntos', node: renderPaletteBlock(makeCommandBlock('add-game-var'), 'srch') },
      { key: 'search-s-moving', keywords: 'sensor esta moviendo suelo saltando cayendo movimiento estado self player', node: renderPaletteExpr({ kind: 'is-moving', scope: defaultEntityScope }, undefined, 'srch-moving') },
      { key: 'search-s-touch', keywords: 'sensor detectando tocando colision objeto jugador equipo self player', node: renderPaletteExpr({ kind: 'touching', scope: defaultEntityScope, target: 'any' }, undefined, 'srch-touch') },
      { key: 'search-s-key', keywords: 'sensor tecla presionada teclado input', node: renderPaletteExpr({ kind: 'key-down', key: 'Space' }, undefined, 'srch-key') },
      { key: 'search-s-dist', keywords: 'sensor distancia a objeto jugador self player', node: renderPaletteExpr({ kind: 'distance-to', scope: defaultEntityScope, target: 'player' }, undefined, 'srch-dist') },
      { key: 'search-op-true', keywords: 'verdadero true booleano si operador', node: renderPaletteExpr({ kind: 'boolean', value: true }, 'verdadero', 'srch-true') },
      { key: 'search-op-false', keywords: 'falso false booleano no operador', node: renderPaletteExpr({ kind: 'boolean', value: false }, 'falso', 'srch-false') },
      { key: 'search-op-math', keywords: 'operador matematico sumar restar multiplicar dividir + - * /', node: renderPaletteExpr({ kind: 'math', op: '+', left: { kind: 'number', value: 1 }, right: { kind: 'number', value: 1 } }, undefined, 'srch-math') },
      { key: 'search-op-random', keywords: 'operador aleatorio entre min max random', node: renderPaletteExpr({ kind: 'random', mode: 'int', min: { kind: 'number', value: 1 }, max: { kind: 'number', value: 10 } }, undefined, 'srch-rand') },
      { key: 'search-op-cmp', keywords: 'operador comparar igual mayor menor = > <', node: renderPaletteExpr({ kind: 'compare', op: '=', left: { kind: 'number', value: 0 }, right: { kind: 'number', value: 0 } }, undefined, 'srch-cmp') },
      { key: 'search-op-logic', keywords: 'operador logico y o and or', node: renderPaletteExpr({ kind: 'logic', op: 'and', left: { kind: 'boolean', value: true }, right: { kind: 'boolean', value: true } }, undefined, 'srch-logic') },
      { key: 'search-op-not', keywords: 'operador logico no negar not', node: renderPaletteExpr({ kind: 'not', arg: { kind: 'boolean', value: true } }, undefined, 'srch-not') },
      { key: 'search-op-join', keywords: 'operador unir texto concatenar join', node: renderPaletteExpr({ kind: 'join-text', left: { kind: 'text', value: 'hola ' }, right: { kind: 'text', value: 'mundo' } }, undefined, 'srch-join') },
    ];

    return items.filter((item) => item.keywords.toLowerCase().includes(q));
  }, [paletteSearch, contextualTriggers, ownerContext, audioAssets, objectAssets, ownerClips, playerClips, ownerLocalAttributes, variables, variableTables]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#11131A] text-[#E4E6F0] flex flex-col select-none overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`Editor de bloques para ${ownerLabel}`}
      onClick={() => {
        setContextMenu(null);
        setOpenDropdown(null);
      }}
    >
      {/* Clean Top Header with Salir button */}
      <header className="px-3 sm:px-4 h-12 bg-[#171A23] border-b border-white/10 flex items-center justify-between gap-2 sm:gap-3 shrink-0 min-w-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={handleAttemptClose}
            className="m3-motion m3-press h-8 px-3.5 sm:px-4 rounded-full bg-[#FF4D4D] hover:bg-[#E04343] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-md shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Salir</span>
          </button>

          <span className="hidden sm:inline text-xs font-bold text-white/90 truncate max-w-[140px] shrink-0">
            {ownerLabel}
          </span>
          {hasUnsavedChanges && (
            <span
              title="Cambios sin guardar"
              className="w-2 h-2 rounded-full bg-[#FBBF24] shrink-0"
            />
          )}

          <div className="flex items-center gap-1 overflow-x-auto flex-1 min-w-0">
            {draftScripts.map((scr) => {
              const isSelected = scr.id === activeScript?.id;
              const isEditing = editingScriptId === scr.id;
              return (
                <div
                  key={scr.id}
                  className={`h-7 pl-2 pr-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition ${
                    isSelected
                      ? 'bg-[#244075] text-[#D6E3FF]'
                      : 'text-[#9CA4BA] hover:text-white hover:bg-white/5'
                  } ${!scr.enabled ? 'opacity-60' : ''}`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleScriptEnabled(scr.id);
                    }}
                    title={scr.enabled ? 'Script activo (clic para pausar)' : 'Script pausado (clic para activar)'}
                    aria-label={scr.enabled ? `Pausar ${scr.name}` : `Activar ${scr.name}`}
                    className={`w-4 h-4 rounded-full flex items-center justify-center cursor-pointer shrink-0 transition ${
                      scr.enabled
                        ? 'text-[#34D399] hover:bg-white/10'
                        : 'text-[#FBBF24] hover:bg-white/10'
                    }`}
                  >
                    {scr.enabled ? <Play className="w-2.5 h-2.5 fill-current" /> : <Pause className="w-2.5 h-2.5" />}
                  </button>

                  {isEditing ? (
                    <input
                      type="text"
                      autoFocus
                      value={editingScriptName}
                      onChange={(e) => setEditingScriptName(e.target.value)}
                      onBlur={handleCommitScriptRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleCommitScriptRename();
                        } else if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingScriptId(null);
                          setEditingScriptName('');
                        }
                      }}
                      className="w-24 bg-[#11131A] text-white px-1.5 py-0.5 rounded text-xs font-semibold focus:outline-none ring-1 ring-[#60A5FA]"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        activeScriptIdRef.current = scr.id;
                        setActiveScriptId(scr.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingScriptId(scr.id);
                        setEditingScriptName(scr.name);
                      }}
                      title="Doble clic para renombrar"
                      className="truncate max-w-[110px] cursor-pointer"
                    >
                      {scr.name}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteScriptTab(scr.id);
                    }}
                    title={`Eliminar ${scr.name}`}
                    aria-label={`Eliminar ${scr.name}`}
                    className="w-4 h-4 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#FF4D4D]/30 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => {
                const created = createObjectScript(`Script ${draftScripts.length + 1}`, true);
                commitScripts([...draftScripts, created]);
                activeScriptIdRef.current = created.id;
                setActiveScriptId(created.id);
              }}
              title="Nuevo script"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleSaveScripts}
            title="Guardar scripts (Ctrl+S)"
            className={`h-8 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
              hasUnsavedChanges
                ? 'bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] shadow-sm'
                : savedNotice
                ? 'bg-[#1A3526] text-[#B8F3CD]'
                : 'bg-[#1E222E] text-[#CBD5E1] hover:text-white hover:bg-[#262B3A]'
            }`}
          >
            {savedNotice && !hasUnsavedChanges ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Guardado</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>{hasUnsavedChanges ? 'Guardar*' : 'Guardar'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setBackpackEntries(loadScriptBackpack());
              setShowBackpack((prev) => !prev);
            }}
            title="Mochila de scripts (guardar y reutilizar entre objetos y proyectos)"
            className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
              showBackpack
                ? 'bg-[#244075] text-[#D6E3FF]'
                : 'bg-[#1E222E] text-[#CBD5E1] hover:text-white hover:bg-[#262B3A]'
            }`}
          >
            <Backpack className="w-3.5 h-3.5 text-[#A8C7FA]" />
            <span className="hidden sm:inline">Mochila</span>
            {backpackEntries.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-white/12 text-[10px] font-mono tabular-nums">
                {backpackEntries.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Deshacer (Ctrl+Z)"
            className="w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] disabled:opacity-30 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Rehacer (Ctrl+Shift+Z)"
            className="w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] disabled:opacity-30 cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Scratch 2-Column Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <aside
          ref={toolboxRef}
          className="relative flex shrink-0 border-r border-white/10 bg-[#171A23] z-20"
        >
          {/* Category Rail */}
          <div className="w-[70px] py-2 px-1 flex flex-col items-center gap-1 border-r border-white/8 bg-[#141720] overflow-y-auto">
            {SCRATCH_CATEGORIES.map((cat, idx) => {
              const selected = activeCategory === cat.id && isPaletteOpen && !paletteSearch.trim();
              const prevGroup = idx > 0 ? SCRATCH_CATEGORIES[idx - 1].group : undefined;
              const showGroupHeader = cat.group && cat.group !== prevGroup;
              return (
                <React.Fragment key={cat.id}>
                  {showGroupHeader && (
                    <span className="text-[8px] font-extrabold uppercase tracking-wider text-[#6E7690] pt-1.5 pb-0.5">
                      {cat.group}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPaletteSearch('');
                      if (activeCategory === cat.id && !paletteSearch.trim()) {
                        setIsPaletteOpen((v) => !v);
                      } else {
                        setActiveCategory(cat.id);
                        setIsPaletteOpen(true);
                      }
                    }}
                    className={`w-full py-1.5 px-1 rounded-xl flex flex-col items-center gap-1 text-[10px] font-bold transition cursor-pointer ${
                      selected
                        ? 'bg-[#242A3B] text-white'
                        : 'text-[#9CA4BA] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full shadow-sm border"
                      style={{ backgroundColor: cat.color, borderColor: cat.border }}
                    />
                    <span className="leading-tight text-center truncate w-full">{cat.label}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          {/* Collapse/Expand Toggle Tab */}
          <button
            type="button"
            onClick={() => setIsPaletteOpen((v) => !v)}
            title={isPaletteOpen ? 'Ocultar bloques' : 'Mostrar bloques'}
            className="absolute -right-3.5 top-1/2 -translate-y-1/2 z-30 w-3.5 h-12 rounded-r-lg bg-[#232838] border border-l-0 border-white/15 flex items-center justify-center text-[#9CA4BA] hover:text-white cursor-pointer"
          >
            {isPaletteOpen ? (
              <ChevronLeft className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>

          {/* Block Flyout */}
          {isPaletteOpen && (
            <div className="relative w-[225px] sm:w-[270px] overflow-y-auto p-3.5 space-y-3.5 bg-[#191D28]">
              {dragState?.overTrash && (
                <div className="absolute inset-0 z-40 bg-[#FF4D4D]/20 backdrop-blur-[1px] border-2 border-dashed border-[#FF4D4D] flex flex-col items-center justify-center gap-2 text-white pointer-events-none">
                  <Trash2 className="w-8 h-8 text-[#FF8A8A]" />
                  <span className="text-xs font-bold bg-[#991B1B]/90 px-3 py-1 rounded-full">
                    Soltar para eliminar
                  </span>
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#7F88A3] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={paletteSearch}
                  onChange={(e) => setPaletteSearch(e.target.value)}
                  placeholder="Buscar bloque..."
                  className="w-full h-8 pl-8 pr-7 rounded-xl bg-[#12151E] border border-white/10 text-xs text-white placeholder:text-[#6E7690] focus:outline-none focus:border-[#4C97FF]"
                />
                {paletteSearch && (
                  <button
                    type="button"
                    onClick={() => setPaletteSearch('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7F88A3] hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {paletteSearch.trim() ? (
                <div className="flex flex-col items-start gap-3">
                  <span className="text-[11px] font-bold text-[#9CA4BA] uppercase tracking-wider">
                    Resultados ({searchablePaletteItems.length})
                  </span>
                  {searchablePaletteItems.length === 0 ? (
                    <p className="text-xs text-[#7F88A3]">
                      Sin bloques que coincidan con &ldquo;{paletteSearch.trim()}&rdquo;.
                    </p>
                  ) : (
                    searchablePaletteItems.map((item) => (
                      <React.Fragment key={item.key}>{item.node}</React.Fragment>
                    ))
                  )}
                </div>
              ) : (
                <>

              {activeCategory === 'events' && (
                <div className="flex flex-col items-start gap-3.5">
                  <span className="text-[11px] font-bold text-[#FFBF00] uppercase tracking-wider">
                    Eventos
                  </span>
                  {contextualTriggers.map((tr) =>
                    renderPaletteHat(
                      tr.id,
                      tr.id === 'on-collision'
                        ? 'any'
                        : tr.id === 'on-broadcast'
                        ? 'signal1'
                        : tr.id === 'on-key-press'
                        ? 'Space'
                        : undefined
                    )
                  )}
                  <div className="w-full border-t border-white/10 pt-3 flex flex-col items-start gap-3">
                    {renderPaletteBlock(makeCommandBlock('broadcast'))}
                  </div>
                  {ownerContext === 'object' && (!ownerHasTouchable || !ownerHasInteraction) && (
                    <p className="text-[10px] text-[#9CA4BA] leading-relaxed pt-1">
                      {!ownerHasTouchable && !ownerHasInteraction
                        ? 'Añade el componente Touchable o Interacción al objeto para usar On Touch, On Release o Al interactuar.'
                        : !ownerHasTouchable
                        ? 'Añade el componente Touchable para usar On Touch y On Release.'
                        : 'Añade el componente Interacción para usar Al interactuar.'}
                    </p>
                  )}
                  {ownerContext === 'ui' && !ownerHasTouchable && (
                    <p className="text-[10px] text-[#9CA4BA] leading-relaxed pt-1">
                      Activa "Detectar toque" en este elemento de UI para usar On Touch y On Release.
                    </p>
                  )}
                </div>
              )}

              {activeCategory === 'control' && (
                <div className="flex flex-col items-start gap-3.5">
                  <span className="text-[11px] font-bold text-[#FFAB19] uppercase tracking-wider">
                    Control (Pausa y Flujo)
                  </span>
                  {renderPaletteBlock(createScriptBlock('wait-seconds'))}
                  {renderPaletteBlock(createScriptBlock('wait-until'))}
                  {renderPaletteBlock(createScriptBlock('if-else'))}
                  {renderPaletteBlock(createScriptBlock('random-chance'))}
                  {renderPaletteBlock(createScriptBlock('loop-times'))}
                  {renderPaletteBlock(createScriptBlock('loop-until'))}
                  {renderPaletteBlock(createScriptBlock('loop-forever'))}
                  {renderPaletteBlock(createScriptBlock('loop-for-range'))}
                  {renderPaletteBlock(createScriptBlock('break'))}
                  {renderPaletteBlock(createScriptBlock('continue'))}
                  {renderPaletteBlock(createScriptBlock('exit-script'))}
                </div>
              )}

              {activeCategory === 'execute' && (() => {
                const defaultEntityScope: 'self' | 'player' =
                  ownerContext === 'object' ? 'self' : 'player';
                const defaultAudioScope: ScriptTargetScope =
                  ownerContext === 'map'
                    ? 'map'
                    : ownerContext === 'ui'
                    ? 'system'
                    : 'self';
                return (
                  <div className="flex flex-col items-start gap-3.5">
                    <span className="text-[11px] font-bold text-[#A78BFA] uppercase tracking-wider">
                      Ejecutar · Comando
                    </span>
                    {renderPaletteBlock(makePlayAnimBlock(defaultEntityScope, true), 'anim-loop')}
                    {renderPaletteBlock(makePlayAnimBlock(defaultEntityScope, false), 'anim-once')}
                    {renderPaletteBlock(makeStopAnimBlock(defaultEntityScope), 'anim-stop')}
                    {renderPaletteBlock(
                      makePlayAudioBlock(defaultAudioScope, false),
                      'audio-self-once'
                    )}
                    {renderPaletteBlock(makePlayAudioBlock('system', true), 'audio-game-loop')}
                    {renderPaletteBlock(makeStopAudioBlock(defaultAudioScope), 'audio-stop')}
                    {renderPaletteBlock(makeCommandBlock('broadcast'))}
                    {renderPaletteBlock({
                      ...makeCommandBlock('destroy-self'),
                      scope: defaultEntityScope,
                    })}
                    {renderPaletteBlock(makeCommandBlock('destroy-other'))}
                    {audioAssets.length === 0 && (
                      <p className="text-[10px] text-[#9CA4BA] leading-relaxed">
                        Sube o importa archivos de audio en Assets para elegir sonidos en los bloques.
                      </p>
                    )}

                    <div className="w-full border-t border-white/10 pt-3 flex flex-col items-start gap-3">
                      <span className="text-[10px] font-bold text-[#60A5FA] uppercase tracking-wider">
                        Ejecutar · Mecánicas
                      </span>
                      {renderPaletteBlock(makeCommandBlock('spawn-object'))}
                      {renderPaletteBlock({
                        ...makeCommandBlock('spawn-effect'),
                        scope: defaultEntityScope,
                      })}
                      {renderPaletteBlock({
                        ...makeCommandBlock('show-toast'),
                        scope: defaultEntityScope,
                      })}
                      {renderPaletteBlock(makeCommandBlock('watch-value'))}
                      {renderPaletteBlock({
                        ...makeCommandBlock('move-by'),
                        scope: defaultEntityScope,
                      })}
                      {renderPaletteBlock({
                        ...makeCommandBlock('set-position'),
                        scope: defaultEntityScope,
                      })}
                      {renderPaletteBlock({
                        ...makeCommandBlock('jump'),
                        scope: defaultEntityScope,
                      })}
                      {renderPaletteBlock(makeCommandBlock('change-map'))}
                      {renderPaletteBlock(makeCommandBlock('reset-map'))}
                      {renderPaletteBlock(makeCommandBlock('show-ui'))}
                      {renderPaletteBlock(makeCommandBlock('hide-ui'))}
                      {renderPaletteBlock(makeCommandBlock('set-ui-text'))}
                    </div>
                  </div>
                );
              })()}

              {activeCategory === 'sensors' && (() => {
                const defaultSensorScope: 'self' | 'player' =
                  ownerContext === 'object' ? 'self' : 'player';
                return (
                  <div className="flex flex-col items-start gap-2.5">
                    <span className="text-[11px] font-bold text-[#5CB1D6] uppercase tracking-wider">
                      Sensores
                    </span>
                    {renderPaletteExpr(
                      { kind: 'touching', scope: defaultSensorScope, target: 'any' },
                      undefined,
                      's-touch'
                    )}
                    {renderPaletteExpr(
                      { kind: 'is-moving', scope: defaultSensorScope },
                      undefined,
                      's-moving'
                    )}
                    {renderPaletteExpr({ kind: 'key-down', key: 'Space' }, undefined, 's-key')}
                    {renderPaletteExpr(
                      { kind: 'distance-to', scope: defaultSensorScope, target: 'player' },
                      undefined,
                      's-dist'
                    )}
                    {renderPaletteExpr(
                      { kind: 'has-component', scope: defaultSensorScope, component: 'physics' },
                      undefined,
                      's-comp'
                    )}
                    {renderPaletteExpr(
                      { kind: 'self-coord', scope: defaultSensorScope, axis: 'x' },
                      undefined,
                      's-coord'
                    )}
                    <p className="text-[10px] text-[#9CA4BA] leading-relaxed">
                      Elige <strong className="text-white">Self</strong> o{' '}
                      <strong className="text-white">Player</strong> y encaja el sensor en un{' '}
                      <strong className="text-white">si</strong> o compáralo con{' '}
                      <strong className="text-white">verdadero / falso</strong>.
                    </p>
                  </div>
                );
              })()}

              {activeCategory === 'operators' && (
                <div className="flex flex-col items-start gap-2.5">
                  <span className="text-[11px] font-bold text-[#59C059] uppercase tracking-wider">
                    Operadores
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {renderPaletteExpr({ kind: 'boolean', value: true }, 'verdadero', 'op-true')}
                    {renderPaletteExpr({ kind: 'boolean', value: false }, 'falso', 'op-false')}
                  </div>
                  {(['+', '-', '*', '/', '%'] as const).map((op) =>
                    renderPaletteExpr(
                      {
                        kind: 'math',
                        op,
                        left: { kind: 'number', value: 1 },
                        right: { kind: 'number', value: 1 },
                      },
                      undefined,
                      `math-${op}`
                    )
                  )}
                  {renderPaletteExpr(
                    {
                      kind: 'random',
                      mode: 'int',
                      min: { kind: 'number', value: 1 },
                      max: { kind: 'number', value: 10 },
                    },
                    undefined,
                    'op-random'
                  )}
                  {(['=', '!=', '>', '<', '>=', '<='] as const).map((op) =>
                    renderPaletteExpr(
                      {
                        kind: 'compare',
                        op,
                        left: { kind: 'number', value: 0 },
                        right: { kind: 'number', value: 0 },
                      },
                      undefined,
                      `cmp-${op}`
                    )
                  )}
                  {renderPaletteExpr(
                    {
                      kind: 'logic',
                      op: 'and',
                      left: { kind: 'boolean', value: true },
                      right: { kind: 'boolean', value: true },
                    },
                    undefined,
                    'op-and'
                  )}
                  {renderPaletteExpr(
                    {
                      kind: 'logic',
                      op: 'or',
                      left: { kind: 'boolean', value: true },
                      right: { kind: 'boolean', value: true },
                    },
                    undefined,
                    'op-or'
                  )}
                  {renderPaletteExpr(
                    { kind: 'not', arg: { kind: 'boolean', value: true } },
                    undefined,
                    'op-not'
                  )}
                  {renderPaletteExpr(
                    {
                      kind: 'join-text',
                      left: { kind: 'text', value: 'hola ' },
                      right: { kind: 'text', value: 'mundo' },
                    },
                    undefined,
                    'op-join'
                  )}
                  {renderPaletteExpr(
                    { kind: 'math-fn', fn: 'abs', arg: { kind: 'number', value: -5 } },
                    undefined,
                    'op-math-fn'
                  )}
                </div>
              )}

              {activeCategory === 'local-attrs' && (
                <div className="flex flex-col items-start gap-3">
                  <span className="text-[11px] font-bold text-[#F472B6] uppercase tracking-wider">
                    Atributos Locales (Por Instancia)
                  </span>
                  {renderPaletteBlock(makeLocalAttrBlock('set-local-attr'))}
                  {renderPaletteBlock(makeLocalAttrBlock('add-local-attr'))}
                  <div className="w-full border-t border-white/10 pt-2.5 flex flex-col items-start gap-2">
                    {ownerLocalAttributes.length === 0 ? (
                      <p className="text-[10px] text-[#9CA4BA] leading-relaxed">
                        Crea atributos locales en el inspector del personaje u objeto (por ejemplo: vida, energía, munición). Cada copia en el mapa tendrá su propio valor aislado.
                      </p>
                    ) : (
                      <>
                        {renderPaletteExpr(
                          { kind: 'local-attr', name: ownerLocalAttributes[0].name },
                          undefined,
                          'local-attr-pill'
                        )}
                        <p className="text-[10px] text-[#9CA4BA] leading-relaxed">
                          Arrastra Local y elige cualquiera de tus atributos desde el desplegable.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              )}

              {activeCategory === 'attr-self' &&
                renderScopeAttrPalette('self', 'Atributos · Self')}

              {activeCategory === 'attr-player' &&
                renderScopeAttrPalette('player', 'Atributos · Player')}

              {activeCategory === 'attr-map' &&
                renderScopeAttrPalette('map', 'Atributos · Map / System')}

              {activeCategory === 'variables' && (
                <div className="flex flex-col items-start gap-3">
                  <span className="text-[11px] font-bold text-[#FF8C1A] uppercase tracking-wider">
                    Variables
                  </span>
                  {renderPaletteBlock(createScriptBlock('create-local-var'))}
                  {renderPaletteBlock(createScriptBlock('set-local-var'))}
                  {renderPaletteBlock(makeCommandBlock('set-game-var'))}
                  {renderPaletteBlock(makeCommandBlock('add-game-var'))}
                  {renderPaletteBlock(makeCommandBlock('set-table-cell'))}

                  <div className="w-full border-t border-white/10 pt-2.5 space-y-2">
                    <span className="text-[10px] font-bold text-[#9CA4BA] uppercase block">
                      Pastillas
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {localVarSuggestions.map((name) => (
                        <div key={name} className="inline-flex">
                          {renderPaletteExpr({ kind: 'local-var', name }, `(${name})`)}
                        </div>
                      ))}
                      {variables.map((v) => (
                        <div key={v.id} className="inline-flex">
                          {renderPaletteExpr({ kind: 'game-var', variableId: v.id }, `(${v.name})`)}
                        </div>
                      ))}
                      {variableTables.map((t) => (
                        <div key={t.id} className="inline-flex flex-wrap gap-1.5">
                          {renderPaletteExpr(
                            {
                              kind: 'table-cell',
                              tableId: t.id,
                              row: { kind: 'number', value: 1 },
                              columnId: t.columns[0]?.id ?? 'col',
                            },
                            `(${t.name}[1].${t.columns[0]?.name ?? 'col'})`
                          )}
                          {renderPaletteExpr({ kind: 'table-rows', tableId: t.id }, `(${t.name}.filas)`)}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              </>
              )}
            </div>
          )}
        </aside>

        {/* Open Scratch Workspace Canvas (Pure Blocks Directly on Dot Grid — NO Enclosing Cards!) */}
        <main
          ref={canvasRef}
          data-canvas-bg="1"
          onPointerDown={(e) => {
            if (e.button !== 0 && e.button !== 1) return;
            const target = e.target as HTMLElement;
            if (target !== e.currentTarget && target.dataset.canvasBg !== '1') return;
            const el = canvasRef.current;
            if (!el) return;
            setContextMenu(null);
            setOpenDropdown(null);
            panStateRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              scrollLeft: el.scrollLeft,
              scrollTop: el.scrollTop,
            };
            setIsPanning(true);
          }}
          className={`flex-1 relative overflow-auto bg-[#13161F] ${
            isPanning ? 'cursor-grabbing' : 'cursor-default'
          }`}
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(255,255,255,0.09) 1.2px, transparent 1.2px)',
            backgroundSize: `${Math.round(24 * zoom)}px ${Math.round(24 * zoom)}px`,
          }}
        >
          <div
            data-canvas-bg="1"
            className="relative min-w-[2400px] min-h-[1600px] origin-top-left"
            style={{ transform: `scale(${zoom})` }}
          >
            {(!activeScript || activeScript.events.length === 0) && (
              <div className="p-12 text-sm text-[#9CA4BA] pointer-events-none">
                Haz clic o arrastra los bloques desde la izquierda hacia aquí.
              </div>
            )}

            {activeScript?.events.map((ev, stackIdx) => {
              if (ev.id === hiddenDraggedStackId) return null;

              const posX = typeof ev.x === 'number' ? ev.x : 40 + (stackIdx % 3) * 320;
              const posY = typeof ev.y === 'number' ? ev.y : 40 + Math.floor(stackIdx / 3) * 240;
              const visibleBlocks = ev.blocks.filter((b) => !hiddenDraggedBlockIds.has(b.id));
              const isHatAttachHighlighted =
                dragState?.snap?.kind === 'hat-attach' && dragState.snap.stackId === ev.id;

              return (
                <div
                  key={ev.id}
                  style={{ left: posX, top: posY }}
                  className="absolute inline-flex flex-col items-start select-none filter drop-shadow-[0_4px_10px_rgba(0,0,0,0.4)]"
                >
                  {!ev.detached ? (
                    renderHatBlock(ev)
                  ) : (
                    <div
                      data-hat-attach="1"
                      data-stack-id={ev.id}
                      className={`transition-all ${
                        isHatAttachHighlighted
                          ? 'h-[34px] w-[190px] mb-1 rounded-tl-[22px] rounded-tr-[10px] rounded-b-[4px] bg-[#FFBF00]/40 border-2 border-white/85'
                          : 'h-[8px] w-[140px]'
                      }`}
                    />
                  )}

                  <div className="flex flex-col items-start -mt-[1px]">
                    {!ev.detached && renderSnapLine(ev.id, undefined, undefined, 0)}
                    {visibleBlocks.map((blk, blkIdx) => (
                      <React.Fragment key={blk.id}>
                        {renderScratchBlock(ev.id, blk)}
                        {!isCapBlockType(blk.type) &&
                          renderSnapLine(ev.id, undefined, undefined, blkIdx + 1)}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="fixed bottom-4 right-4 z-30 flex items-center gap-1 bg-[#1C202C]/90 border border-white/10 rounded-full px-2 py-1 shadow-xl backdrop-blur-md">
            <button
              type="button"
              onClick={handleAutoArrange}
              disabled={!activeScript || activeScript.events.length === 0}
              title="Ordenar bloques automáticamente"
              className="h-7 px-2.5 rounded-full flex items-center gap-1 text-[11px] font-bold text-[#9CA4BA] hover:text-white hover:bg-white/10 disabled:opacity-35 cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ordenar</span>
            </button>
            <div className="w-px h-4 bg-white/10 mx-0.5" />
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
              title="Alejar"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-bold text-white w-10 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
              title="Acercar"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleCenterCanvas}
              title="Centrar y restablecer zoom (100%)"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </main>
      </div>

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[95] min-w-[180px] bg-[#1E222E] border border-white/15 rounded-2xl shadow-2xl py-1.5 text-xs font-semibold text-white"
        >
          {contextMenu.blockId && (
            <button
              type="button"
              onClick={() => {
                const { stackId, blockId } = contextMenu;
                if (!blockId) return;
                updateActiveScript((s) => {
                  const foundStack = s.events.find((ev) => ev.id === stackId);
                  if (!foundStack) return s;
                  const single = findBlockInTree(foundStack.blocks, blockId);
                  if (!single) return s;
                  const detachedCopy: ScriptEventStack = {
                    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    trigger: 'on-object-create',
                    blocks: [cloneBlockWithNewIds(single)],
                    x: (foundStack.x ?? 40) + 40,
                    y: (foundStack.y ?? 40) + 44,
                    detached: true,
                  };
                  return { ...s, events: [...s.events, detachedCopy] };
                });
                setContextMenu(null);
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-white/10 flex items-center gap-2 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5 text-[#9CA4BA]" />
              <span>Duplicar bloque</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const { stackId, blockId } = contextMenu;
              updateActiveScript((s) => {
                if (!blockId) {
                  const found = s.events.find((ev) => ev.id === stackId);
                  if (!found) return s;
                  const copy = cloneEventStack(found);
                  copy.x = (found.x ?? 40) + 32;
                  copy.y = (found.y ?? 40) + 32;
                  return { ...s, events: [...s.events, copy] };
                }
                const foundStack = s.events.find((ev) => ev.id === stackId);
                if (!foundStack) return s;
                const { extracted } = splitSubstackFromTree(foundStack.blocks, blockId);
                if (extracted.length === 0) return s;
                const dupBlocks = extracted.map(cloneBlockWithNewIds);
                const detachedCopy: ScriptEventStack = {
                  id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  trigger: 'on-object-create',
                  blocks: dupBlocks,
                  x: (foundStack.x ?? 40) + 40,
                  y: (foundStack.y ?? 40) + 60,
                  detached: true,
                };
                return { ...s, events: [...s.events, detachedCopy] };
              });
              setContextMenu(null);
            }}
            className="w-full px-3.5 py-2 text-left hover:bg-white/10 flex items-center gap-2 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-[#9CA4BA]" />
            <span>{contextMenu.blockId ? 'Duplicar cadena' : 'Duplicar grupo'}</span>
          </button>
          {!contextMenu.blockId && (
            <button
              type="button"
              onClick={() => {
                const { stackId } = contextMenu;
                const found = activeScript?.events.find((ev) => ev.id === stackId);
                if (found) {
                  const triggerLabel = TRIGGER_LABELS_ES[found.trigger] ?? found.trigger;
                  const snippet = createObjectScript(`${activeScript?.name ?? 'Script'} · ${triggerLabel}`, true);
                  snippet.events = [cloneEventStack(found)];
                  const nextEntries = addScriptToBackpack(snippet, ownerLabel);
                  setBackpackEntries(nextEntries);
                  setBackpackNotice(`Grupo guardado en la mochila`);
                  setShowBackpack(true);
                }
                setContextMenu(null);
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-white/10 flex items-center gap-2 cursor-pointer"
            >
              <Backpack className="w-3.5 h-3.5 text-[#A8C7FA]" />
              <span>Guardar en mochila</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const { stackId, blockId } = contextMenu;
              updateActiveScript((s) => {
                if (!blockId) {
                  return { ...s, events: s.events.filter((ev) => ev.id !== stackId) };
                }
                return {
                  ...s,
                  events: s.events
                    .map((ev) =>
                      ev.id === stackId
                        ? { ...ev, blocks: removeSingleBlockFromTree(ev.blocks, blockId) }
                        : ev
                    )
                    .filter((ev) => !(ev.detached && ev.blocks.length === 0)),
                };
              });
              setContextMenu(null);
            }}
            className="w-full px-3.5 py-2 text-left hover:bg-[#FF4D4D]/20 text-[#FFDAD6] flex items-center gap-2 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Eliminar</span>
          </button>
        </div>
      )}

      {/* Mochila de Scripts Drawer */}
      {showBackpack && (
        <aside
          onClick={(e) => e.stopPropagation()}
          aria-label="Mochila de scripts"
          className="fixed top-12 right-0 bottom-0 z-40 w-80 max-w-[92vw] bg-[#171A23]/98 backdrop-blur-md border-l border-white/12 shadow-2xl flex flex-col"
        >
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Backpack className="w-4 h-4 text-[#A8C7FA] shrink-0" />
              <span className="text-xs font-bold text-white truncate">Mochila de scripts</span>
            </div>
            <button
              type="button"
              onClick={() => setShowBackpack(false)}
              aria-label="Cerrar mochila"
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-3 border-b border-white/8 space-y-2 shrink-0">
            <button
              type="button"
              disabled={!activeScript}
              onClick={() => {
                if (!activeScript) return;
                const nextEntries = addScriptToBackpack(activeScript, ownerLabel);
                setBackpackEntries(nextEntries);
                setBackpackNotice(`"${activeScript.name}" guardado en la mochila`);
              }}
              className="w-full h-9 px-3 rounded-xl bg-[#A8C7FA] hover:bg-[#C2D8FC] disabled:opacity-40 text-[#062E6F] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="truncate">
                Guardar &quot;{activeScript?.name ?? 'Script'}&quot;
              </span>
            </button>

            {backpackNotice && (
              <div className="px-2.5 py-1.5 rounded-lg bg-[#1A3526] text-[#B8F3CD] text-[11px] font-medium flex items-center justify-between gap-2">
                <span className="truncate">{backpackNotice}</span>
                <button
                  type="button"
                  onClick={() => setBackpackNotice(null)}
                  className="text-[#B8F3CD]/80 hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {backpackEntries.length === 0 ? (
              <p className="text-xs text-[#9CA4BA] text-center py-8 px-3 leading-relaxed">
                Tu mochila está vacía. Guarda aquí un script completo o haz clic derecho en un grupo de bloques para reutilizarlo en cualquier objeto o proyecto.
              </p>
            ) : (
              backpackEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-2xl bg-[#1E222E] border border-white/8 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{entry.name}</p>
                      <p className="text-[10px] text-[#9CA4BA] truncate">
                        {entry.sourceLabel ? `${entry.sourceLabel} · ` : ''}
                        {entry.script.events.length}{' '}
                        {entry.script.events.length === 1 ? 'grupo' : 'grupos'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBackpackEntries(removeScriptFromBackpack(entry.id))}
                      title="Eliminar de la mochila"
                      aria-label={`Eliminar ${entry.name} de la mochila`}
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#FF4D4D]/25 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const cloned = cloneObjectScript(entry.script, entry.name);
                        commitScripts([...draftScripts, cloned]);
                        activeScriptIdRef.current = cloned.id;
                        setActiveScriptId(cloned.id);
                        setBackpackNotice(`"${entry.name}" añadido como pestaña`);
                      }}
                      className="h-7 px-2 rounded-lg bg-[#244075] hover:bg-[#2D4F91] text-[#D6E3FF] text-[11px] font-semibold cursor-pointer truncate"
                    >
                      + Nuevo script
                    </button>
                    <button
                      type="button"
                      disabled={!activeScript}
                      onClick={() => {
                        if (!activeScript) return;
                        const offsetStep = activeScript.events.length * 24;
                        const pastedEvents = entry.script.events.map((ev, idx) => {
                          const cloned = cloneEventStack(ev);
                          return {
                            ...cloned,
                            x: (cloned.x ?? 40) + 32 + (offsetStep % 140),
                            y: (cloned.y ?? 40) + 32 + idx * 24,
                          };
                        });
                        updateActiveScript((s) => ({
                          ...s,
                          events: [...s.events, ...pastedEvents],
                        }));
                        setBackpackNotice(`Bloques pegados en "${activeScript.name}"`);
                      }}
                      className="h-7 px-2 rounded-lg bg-[#262B3A] hover:bg-[#303749] disabled:opacity-40 text-[#DAE2F9] text-[11px] font-semibold cursor-pointer truncate"
                    >
                      Pegar aquí
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Custom Scratch Popover Dropdown */}
      {openDropdown && (
        <>
          <div
            className="fixed inset-0 z-[94]"
            onPointerDown={(e) => {
              e.stopPropagation();
              setOpenDropdown(null);
            }}
          />
          <div
            style={{ left: openDropdown.left, top: openDropdown.top }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[95] min-w-[168px] max-w-[230px] max-h-[220px] overflow-y-auto rounded-2xl bg-[#1E222E] border border-white/15 shadow-2xl p-1.5 text-xs font-semibold text-white"
          >
            {openDropdown.options.map((opt) => {
              const selected = opt.value === openDropdown.value;
              return (
                <button
                  key={`${opt.value}-${opt.label}`}
                  type="button"
                  onClick={() => {
                    openDropdown.onSelect(opt.value);
                    setOpenDropdown(null);
                  }}
                  style={
                    selected
                      ? { backgroundColor: `${openDropdown.accentColor}30` }
                      : undefined
                  }
                  className={`w-full px-3 py-1.5 rounded-xl text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                    selected ? 'text-white font-bold' : 'text-[#CBD5E1] hover:bg-white/10'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {selected && (
                    <Check
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: openDropdown.accentColor }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Floating Scratch Drag Ghost */}
      {dragState && (
        <div
          style={{
            left: dragState.clientX - dragState.payload.grabOffsetX,
            top: dragState.clientY - dragState.payload.grabOffsetY,
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
          }}
          className="fixed z-[9999] pointer-events-none filter drop-shadow-[0_12px_20px_rgba(0,0,0,0.55)] opacity-95"
        >
          {dragState.payload.kind === 'palette-hat' && (
            <div className="relative inline-flex items-center min-h-[42px] px-3.5 pt-[10px] pb-[7px] rounded-tl-[26px] rounded-tr-[10px] rounded-b-[4px] bg-[#FFBF00] border border-[#CC9900] text-white text-[12px] font-bold">
              <span>{dragState.payload.label}</span>
              <PuzzleTab fill="#FFBF00" border="#CC9900" leftClass="left-[14px]" />
            </div>
          )}

          {dragState.payload.kind === 'palette-block' &&
            renderScratchBlock('ghost', dragState.payload.block, true)}

          {(dragState.payload.kind === 'palette-expr' ||
            dragState.payload.kind === 'canvas-expr') &&
            renderExpr('ghost', 'ghost', 'expr', dragState.payload.expr, false, true)}

          {dragState.payload.kind === 'canvas-hat' && (
            <div className="inline-flex flex-col items-start">
              {!dragState.payload.stack.detached && renderHatBlock(dragState.payload.stack, true)}
              <div className="flex flex-col items-start -mt-[1px]">
                {dragState.payload.stack.blocks.map((blk) =>
                  renderScratchBlock('ghost', blk, true)
                )}
              </div>
            </div>
          )}

          {dragState.payload.kind === 'canvas-substack' && (
            <div className="inline-flex flex-col items-start">
              {dragState.payload.blocks.map((blk) => renderScratchBlock('ghost', blk, true))}
            </div>
          )}
        </div>
      )}

      <UnsavedChangesModal
        isOpen={showUnsavedPrompt}
        targetLabel={`los scripts de "${ownerLabel}"`}
        saveLabel="Guardar y salir"
        discardLabel="Salir sin guardar"
        onSaveAndExit={() => {
          handleSaveScripts();
          setShowUnsavedPrompt(false);
          onClose();
        }}
        onDiscard={() => {
          setShowUnsavedPrompt(false);
          onClose();
        }}
        onCancel={() => setShowUnsavedPrompt(false)}
      />
    </div>
  );
}
