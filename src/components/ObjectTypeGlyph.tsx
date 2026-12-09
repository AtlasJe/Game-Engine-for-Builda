import { Box, Flower2, Package, User } from 'lucide-react';
import type { ObjectAssetType } from '../types/asset';

export function ObjectTypeGlyph({
  type,
  className = 'w-5 h-5 text-black',
}: {
  type?: ObjectAssetType;
  className?: string;
}) {
  if (type === 'character') return <User className={className} aria-hidden="true" />;
  if (type === 'prop') return <Package className={className} aria-hidden="true" />;
  if (type === 'decoration') return <Flower2 className={className} aria-hidden="true" />;
  return <Box className={className} aria-hidden="true" />;
}
