import { useParams } from 'react-router-dom';

export function useStoreId(): number {
  const { id } = useParams();
  const n = Number(id);
  return Number.isFinite(n) ? n : 0;
}
