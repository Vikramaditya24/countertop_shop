import type { PieceId } from '../../domain/types';

export type Selection = { kind: 'edge'; piece: PieceId; id: string } | { kind: 'cutout'; id: string } | null;
