import { useResizablePanel } from '../../components/layout/resizable.tsx';

export function useChangesListPanel() {
  return useResizablePanel({ id: 'changes-list', label: 'file list', initial: 288, min: 200, max: 720, edge: 'right' });
}
