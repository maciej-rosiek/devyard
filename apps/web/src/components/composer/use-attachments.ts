import { useState } from 'react';
import { uploadAttachments } from '../../api/client.ts';
import { teamParams, useTeamRef } from '../../api/queries.ts';

const GENERIC_PASTE_NAME = /^image\.(png|jpe?g|gif|webp)$/i;

export interface StagedFile {
  key: string;
  name: string;
  size: number;
  mediaType: string;
  preview: string | null;
  state: 'uploading' | 'ready' | 'failed';
  id: string | null;
  error: string;
}

export interface Attachments {
  files: StagedFile[];
  ids: string[];
  uploading: boolean;
  add(files: File[]): void;
  remove(key: string): void;
  clear(): void;
}

function stamp(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
}

export function namedPaste(file: File, index: number): File {
  if (!GENERIC_PASTE_NAME.test(file.name) && file.name !== '') return file;
  const extension = file.type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'png';
  const suffix = index === 0 ? '' : `-${index + 1}`;
  return new File([file], `screenshot-${stamp(new Date())}${suffix}.${extension}`, { type: file.type, lastModified: file.lastModified });
}

export function useAttachments(itemKey: string | null): Attachments {
  const team = useTeamRef();
  const [files, setFiles] = useState<StagedFile[]>([]);

  const change = (key: string, update: Partial<StagedFile>) =>
    setFiles((current) => current.map((file) => (file.key === key ? { ...file, ...update } : file)));

  const add = (picked: File[]) => {
    const entries = picked.map((file) => {
      const staged: StagedFile = {
        key: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: file.name,
        size: file.size,
        mediaType: file.type,
        preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
        state: 'uploading',
        id: null,
        error: '',
      };
      return { file, staged };
    });
    setFiles((current) => [...current, ...entries.map((entry) => entry.staged)]);
    entries.forEach(({ file, staged }) => {
      uploadAttachments({ params: teamParams(team) }, [file], itemKey).then(
        ([view]) => change(staged.key, view ? { state: 'ready', id: view.id, name: view.name } : { state: 'failed', error: 'No answer' }),
        (error: unknown) => change(staged.key, { state: 'failed', error: error instanceof Error ? error.message : String(error) }),
      );
    });
  };

  const remove = (key: string) =>
    setFiles((current) => {
      const removed = current.find((file) => file.key === key);
      if (removed?.preview) URL.revokeObjectURL(removed.preview);
      return current.filter((file) => file.key !== key);
    });

  const clear = () =>
    setFiles((current) => {
      current.forEach((file) => {
        if (file.preview) URL.revokeObjectURL(file.preview);
      });
      return [];
    });

  return {
    files,
    ids: files.flatMap((file) => (file.state === 'ready' && file.id !== null ? [file.id] : [])),
    uploading: files.some((file) => file.state === 'uploading'),
    add,
    remove,
    clear,
  };
}
