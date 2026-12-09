import type {
  CoordinatesValue,
  GameVariable,
  GameVariableGroup,
  GameVariableTable,
  VariableTableColumn,
  VariableTableRow,
  VariableValue,
  VariableValueType,
} from '../types/project';
import { normalizeHex } from './color';

export const DEFAULT_VARIABLE_GROUP_ID = 'group-general';

export const VARIABLE_TYPE_OPTIONS: {
  id: VariableValueType;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'number', label: 'Number', shortLabel: 'Num' },
  { id: 'text', label: 'Text', shortLabel: 'Txt' },
  { id: 'color', label: 'Color', shortLabel: 'Col' },
  { id: 'texture', label: 'Texture', shortLabel: 'Tex' },
  { id: 'coordinates', label: 'Coordinates', shortLabel: 'XY' },
];

export function getDefaultVariableValue(type: VariableValueType): VariableValue {
  switch (type) {
    case 'number':
      return 0;
    case 'text':
      return '';
    case 'color':
      return '#FFFFFF';
    case 'texture':
      return '';
    case 'coordinates':
      return { x: 0, y: 0 };
  }
}

export function normalizeVariableValue(
  type: VariableValueType,
  raw: unknown
): VariableValue {
  switch (type) {
    case 'number': {
      const n = typeof raw === 'number' ? raw : Number(raw);
      return Number.isFinite(n) ? n : 0;
    }
    case 'text':
      return typeof raw === 'string' ? raw : raw == null ? '' : String(raw);
    case 'color': {
      if (typeof raw === 'string') {
        return normalizeHex(raw) ?? '#FFFFFF';
      }
      return '#FFFFFF';
    }
    case 'texture':
      return typeof raw === 'string' ? raw : '';
    case 'coordinates': {
      if (raw && typeof raw === 'object') {
        const obj = raw as Partial<CoordinatesValue>;
        const x = typeof obj.x === 'number' && Number.isFinite(obj.x) ? obj.x : Number(obj.x) || 0;
        const y = typeof obj.y === 'number' && Number.isFinite(obj.y) ? obj.y : Number(obj.y) || 0;
        return { x, y };
      }
      return { x: 0, y: 0 };
    }
  }
}

function isValidVariableType(t: unknown): t is VariableValueType {
  return (
    t === 'number' ||
    t === 'text' ||
    t === 'color' ||
    t === 'texture' ||
    t === 'coordinates'
  );
}

export function normalizeVariableGroups(raw: unknown): GameVariableGroup[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const result: GameVariableGroup[] = [];
  raw.forEach((g, idx) => {
    if (!g || typeof g !== 'object') return;
    const obj = g as Partial<GameVariableGroup>;
    const id = String(obj.id || `group-${idx + 1}-${Date.now()}`).trim();
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    const name = String(obj.name || `Set ${idx + 1}`).trim() || `Set ${idx + 1}`;
    result.push({ id, name });
  });
  return result;
}

export function normalizeVariables(raw: unknown): GameVariable[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v) => v && typeof v === 'object')
    .map((v, idx) => {
      const obj = v as Partial<GameVariable>;
      const type: VariableValueType = isValidVariableType(obj.type) ? obj.type : 'number';
      return {
        id: String(obj.id || `var-${idx}-${Date.now()}`),
        name: String(obj.name || `variable_${idx + 1}`).trim() || `variable_${idx + 1}`,
        type,
        value: normalizeVariableValue(type, obj.value),
        savePermanently: Boolean(obj.savePermanently),
        groupId:
          typeof obj.groupId === 'string' && obj.groupId.trim()
            ? obj.groupId.trim()
            : undefined,
      };
    });
}

export function normalizeVariableTables(raw: unknown): GameVariableTable[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t) => t && typeof t === 'object')
    .map((t, tIdx) => {
      const obj = t as Partial<GameVariableTable>;
      const columns: VariableTableColumn[] = Array.isArray(obj.columns)
        ? obj.columns
            .filter((c) => c && typeof c === 'object')
            .map((c, cIdx) => {
              const col = c as Partial<VariableTableColumn>;
              const type: VariableValueType = isValidVariableType(col.type) ? col.type : 'text';
              return {
                id: String(col.id || `col-${cIdx}-${Date.now()}`),
                name: String(col.name || `Column ${cIdx + 1}`).trim() || `Column ${cIdx + 1}`,
                type,
              };
            })
        : [];

      const rows: VariableTableRow[] = Array.isArray(obj.rows)
        ? obj.rows
            .filter((r) => r && typeof r === 'object')
            .map((r, rIdx) => {
              const row = r as Partial<VariableTableRow>;
              const cells: Record<string, VariableValue> = {};
              const rawCells =
                row.cells && typeof row.cells === 'object' ? row.cells : {};
              for (const col of columns) {
                cells[col.id] = normalizeVariableValue(
                  col.type,
                  (rawCells as Record<string, unknown>)[col.id]
                );
              }
              return {
                id: String(row.id || `row-${rIdx}-${Date.now()}`),
                cells,
              };
            })
        : [];

      return {
        id: String(obj.id || `tbl-${tIdx}-${Date.now()}`),
        name: String(obj.name || `Table ${tIdx + 1}`).trim() || `Table ${tIdx + 1}`,
        savePermanently: Boolean(obj.savePermanently),
        groupId:
          typeof obj.groupId === 'string' && obj.groupId.trim()
            ? obj.groupId.trim()
            : undefined,
        columns,
        rows,
      };
    });
}

/**
 * Ensures every variable belongs to a valid variable set, creating a fallback set when needed.
 */
export function reconcileVariableSets(
  rawGroups: unknown,
  rawVariables: unknown
): { groups: GameVariableGroup[]; variables: GameVariable[] } {
  const groups = normalizeVariableGroups(rawGroups);
  const variables = normalizeVariables(rawVariables);
  const groupIds = new Set(groups.map((g) => g.id));

  const hasOrphans = variables.some((v) => !v.groupId || !groupIds.has(v.groupId));
  let fallbackGroupId = groups[0]?.id;

  if (hasOrphans && !fallbackGroupId) {
    fallbackGroupId = DEFAULT_VARIABLE_GROUP_ID;
    groups.unshift({ id: fallbackGroupId, name: 'General' });
    groupIds.add(fallbackGroupId);
  }

  const normalizedVars = variables.map((v) => ({
    ...v,
    groupId: v.groupId && groupIds.has(v.groupId) ? v.groupId : fallbackGroupId,
  }));

  return { groups, variables: normalizedVars };
}

/**
 * Generates a Builda.privateKV-compatible key matching ^[A-Za-z0-9_:-]{1,64}$
 */
export function toBuildaCloudKey(prefix: 'var' | 'tbl', idOrName: string): string {
  const safe = idOrName
    .trim()
    .replace(/[^A-Za-z0-9_:-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const full = `forja_${prefix}_${safe || 'item'}`;
  return full.slice(0, 64);
}
