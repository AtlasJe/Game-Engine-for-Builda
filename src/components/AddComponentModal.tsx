import { useState } from 'react';
import { Hand, LayoutGrid, Plus, Sparkles, X } from 'lucide-react';
import type {
  BuiltinComponentType,
  ComponentCategory,
  CustomComponentDefinition,
  ObjectComponentInstance,
  ObjectType,
} from '../types/asset';
import {
  BUILTIN_COMPONENT_CATALOG,
  COMPONENT_CATEGORY_META,
  createComponentInstance,
} from '../utils/components';

interface AddComponentModalProps {
  isOpen: boolean;
  objectType?: ObjectType;
  existingComponents: ObjectComponentInstance[];
  customDefinitions?: CustomComponentDefinition[];
  onAddComponent: (instance: ObjectComponentInstance) => void;
  onSaveCustomDefinition?: (def: CustomComponentDefinition) => void;
  onClose: () => void;
}

const CATEGORY_ICON: Record<ComponentCategory, typeof LayoutGrid> = {
  general: LayoutGrid,
  visual: Sparkles,
  interact: Hand,
};

export function AddComponentModal({
  isOpen,
  objectType,
  existingComponents,
  onAddComponent,
  onClose,
}: AddComponentModalProps) {
  const [category, setCategory] = useState<ComponentCategory>('general');

  if (!isOpen) return null;

  const existingTypes = new Set(existingComponents.map((c) => c.type));
  const items = BUILTIN_COMPONENT_CATALOG.filter(
    (c) =>
      c.category === category &&
      !(
        objectType === 'decoration' &&
        (c.type === 'prevent-pass' || c.type === 'physics')
      )
  );

  const handleSelectBuiltin = (type: BuiltinComponentType) => {
    if (existingTypes.has(type)) return;
    onAddComponent(createComponentInstance(type));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-component-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[#171A23] ring-1 ring-white/10 rounded-[28px] overflow-hidden shadow-2xl flex flex-col max-h-[84vh]">
        <div className="relative flex items-center justify-center px-5 py-4 border-b border-white/8 shrink-0">
          <h2 id="add-component-title" className="font-display text-sm font-semibold text-white">
            Agregar componente
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar selector de componentes"
            className="m3-motion m3-press absolute right-3.5 w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0 overflow-hidden">
          <div className="w-32 sm:w-36 bg-[#13161E] border-r border-white/8 p-2 space-y-1 shrink-0 overflow-y-auto">
            {COMPONENT_CATEGORY_META.map((cat) => {
              const Icon = CATEGORY_ICON[cat.id];
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`m3-motion w-full px-3 py-2.5 rounded-2xl flex items-center gap-2 text-left text-xs font-medium cursor-pointer ${
                    active
                      ? 'bg-[#244075] text-[#D6E3FF]'
                      : 'text-[#9CA4BA] hover:text-white hover:bg-[#1E222E]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 p-3 overflow-y-auto space-y-2">
            {items.map((item) => {
              const alreadyAdded = existingTypes.has(item.type);
              return (
                <button
                  key={item.type}
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => handleSelectBuiltin(item.type)}
                  className={`m3-motion w-full px-4 py-3 rounded-2xl text-left flex items-center justify-between gap-3 ${
                    alreadyAdded
                      ? 'bg-[#11131A] text-[#6B7280] ring-1 ring-white/5 cursor-not-allowed opacity-60'
                      : 'bg-[#1E222E] hover:bg-[#262B3A] ring-1 ring-white/8 text-[#E4E6F0] cursor-pointer'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{item.label}</div>
                    <div className="text-[11px] text-[#9CA4BA] mt-0.5 leading-snug">
                      {item.description}
                    </div>
                  </div>
                  {alreadyAdded ? (
                    <span className="text-[10px] font-medium text-[#86EFAC] shrink-0">
                      Agregado
                    </span>
                  ) : (
                    <Plus className="w-4 h-4 text-[#A8C7FA] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
